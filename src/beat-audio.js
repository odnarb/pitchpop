const TAU = 2 * Math.PI;
const { sin, exp } = Math;
const lengths = { kick: .19, hat: .085, snare: .17, open: .27, k: .115, click: .075 };

// A resonant band of air noise approximates a mouth cavity. Use a different
// pair of resonances for each consonant, clamped below the Nyquist frequency.
function cavity(rate, frequency, q) {
  const angle = TAU * Math.min(.43, frequency / rate);
  const a = sin(angle) / (2 * q);
  const b = a / (1 + a);
  const c = 2 * Math.cos(angle) / (1 + a);
  const d = (1 - a) / (1 + a);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return x => {
    const y = b * (x - x2) + c * y1 - d * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}

/** Short synthetic references, from a low lip release to a sustained hiss. */
export function beatSample(sound, sampleRate) {
  if (!Object.hasOwn(lengths, sound)) throw new RangeError('Unknown beat sound');
  const pcm = new Float32Array(Math.round(lengths[sound] * sampleRate));
  const hat = sound === 'hat' || sound === 'open';
  const low = cavity(sampleRate, hat ? 4600 : sound === 'kick' ? 480 : 1320, 1.6);
  const high = cavity(sampleRate, hat ? 7900 : sound === 'k' ? 2200 : 3100, 1.4);
  let seed = 4771, peak = 0, previous = 0;
  for (let i = 0; i < pcm.length; i++) {
    const t = i / sampleRate;
    seed = seed * 16807 % 2147483647;
    const noise = seed / 1073741824 - 1;
    const air = low(noise), edge = high(noise);
    let sample;
    if (sound === 'kick') {
      // The lips slow down as pressure falls, from about 185 Hz to 67 Hz.
      const phase = TAU * (67 * t + 2.6 * (1 - exp(-45 * t)));
      sample = (sin(phase) + .14 * sin(2 * phase)) * exp(-25 * t)
        + 1.1 * air * exp(-125 * t) + .23 * edge * exp(-470 * t);
    } else if (hat) {
      const hiss = .45 * air + edge + .25 * (noise - previous);
      const tail = sound === 'hat' ? exp(-65 * t) : .68 * exp(-15 * t);
      sample = hiss * (tail + .55 * exp(-235 * t));
    } else if (sound === 'snare') {
      const pop = sin(TAU * (160 * t + .94 * (1 - exp(-90 * t))));
      sample = .48 * pop * exp(-110 * t)
        + (air + .68 * edge) * (exp(-24 * t) + .65 * exp(-250 * t));
    } else if (sound === 'k') {
      const knock = sin(TAU * 1560 * t) * exp(-325 * t);
      sample = (.25 * knock + air + .84 * edge) * exp(-43 * t);
    } else {
      sample = sin(TAU * 1110 * t) * exp(-80 * t);
    }
    previous = noise;
    pcm[i] = sample * Math.min(1, t * 2500, (pcm.length - 1 - i) * 300 / sampleRate);
    peak = Math.max(peak, Math.abs(pcm[i]));
  }
  const gain = (sound === 'click' ? .2 : sound === 'kick' ? .65 : .87) / peak;
  for (let i = 0; i < pcm.length; i++) pcm[i] *= gain;
  return pcm;
}

// Transfer about 10 ms at a time, stamped on the rendering thread so UI
// stalls don't shift beats. Both builds carry the worklet source inline.
const worklet = `
registerProcessor('pitchpop-take', class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.port.onmessage = () => { this.stopped = true; };
  }
  process(inputs, outputs) {
    if (this.stopped) return false;
    const mono = inputs[0][0] || outputs[0][0];
    if (!this.chunk) {
      const blocks = Math.max(1, Math.round(sampleRate / 100 / mono.length));
      this.chunk = new Float32Array(blocks * mono.length);
      this.frame = currentFrame;
      this.used = 0;
    }
    this.chunk.set(mono, this.used);
    this.used += mono.length;
    if (this.used === this.chunk.length) {
      this.port.postMessage({ pcm: this.chunk, frame: this.frame }, [this.chunk.buffer]);
      this.chunk = null;
    }
    return true;
  }
});`;

const installed = new WeakMap();
async function installCapture(ctx) {
  if (!ctx.audioWorklet || !globalThis.AudioWorkletNode) return false;
  let url;
  try {
    // Chromium denies blob:null worklet imports from local HTML files.
    if (globalThis.location?.protocol === 'file:') {
      await ctx.audioWorklet.addModule('data:text/javascript;charset=utf-8,' + encodeURIComponent(worklet));
    } else {
      url = URL.createObjectURL(new Blob([worklet], { type: 'text/javascript' }));
      await ctx.audioWorklet.addModule(url);
    }
    return true;
  } catch {
    // A restricted document may allow microphone capture but block Blob scripts.
    return false;
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}

function connectCapture(run, useWorklet, onData) {
  const { ctx, origin } = run;
  const rate = ctx.sampleRate;
  const firstFrame = Math.round(origin * rate);
  let received = 0;
  function append(pcm, frame) {
    if (run.stopped) return;
    const start = frame - firstFrame;
    const trim = Math.max(0, received - start);
    if (trim >= pcm.length) return;
    if (start > received) onData(new Float32Array(start - received));
    received = start + pcm.length;
    if (!run.stopped) onData(pcm.subarray(trim));
  }

  if (useWorklet) {
    try {
      run.processor = new AudioWorkletNode(ctx, 'pitchpop-take', {
        channelCount: 1, channelCountMode: 'explicit', outputChannelCount: [1],
      });
    } catch (error) {
      if (!ctx.createScriptProcessor) throw error;
    }
  }
  if (run.processor) {
    run.processor.port.onmessage = ({ data }) => append(data.pcm, data.frame);
    run.processor.onprocessorerror = run.lost;
  } else {
    if (!ctx.createScriptProcessor) throw new DOMException('PCM capture unavailable.', 'NotSupportedError');
    run.processor = ctx.createScriptProcessor(1024, 1, 1);
    // ScriptProcessor supplies no exact input timestamp. Estimate the first
    // block once, then advance in samples to avoid main-thread timer jitter.
    let frame;
    run.processor.onaudioprocess = e => {
      const pcm = e.inputBuffer.getChannelData(0).slice();
      frame ??= Math.round(ctx.currentTime * rate) - pcm.length;
      append(pcm, frame);
      frame += pcm.length;
    };
  }
  // Neither processor writes to its output. A silent connection keeps older
  // audio graphs running even while the user records without a backing track.
  run.silence = ctx.createGain();
  run.silence.gain.value = 0;
  run.input = ctx.createMediaStreamSource(run.stream);
  run.input.connect(run.processor);
  run.processor.connect(run.silence);
  run.silence.connect(ctx.destination);
}

const abortError = () => new DOMException('Beat session stopped.', 'AbortError');
const release = stream => stream?.getTracks().forEach(track => track.stop());

async function openMic(run) {
  if (globalThis.isSecureContext === false) {
    throw new DOMException('The microphone requires HTTPS or localhost.', 'SecurityError');
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new DOMException('Microphone unavailable.', 'NotSupportedError');
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: false, autoGainControl: false },
  });
  if (run.stopped) return release(stream);
  run.stream = stream;
  run.track = stream.getAudioTracks()[0];
  if (!run.track || run.track.readyState === 'ended') {
    throw new DOMException('No live microphone found.', 'NotFoundError');
  }
  run.track.addEventListener('ended', run.lost);
  if (!installed.has(run.ctx)) installed.set(run.ctx, installCapture(run.ctx));
  return installed.get(run.ctx);
}

export class BeatAudio {
  #context;
  #run;
  #volume = 1;
  #elapsed = 0;
  #sounds = new Map();

  constructor(getContext) {
    this.#context = getContext;
  }

  get sampleRate() {
    return (this.#run?.ctx ?? this.#context()).sampleRate;
  }

  get time() {
    const run = this.#run;
    return run?.output ? Math.max(0, run.ctx.currentTime - run.origin) : this.#elapsed;
  }

  setVolume(value) {
    this.#volume = Math.max(0, Math.min(1, value));
    const run = this.#run;
    if (run?.output) run.output.gain.setTargetAtTime(this.#volume, run.ctx.currentTime, .008);
  }

  async start({ mic = false, onData = () => {}, onLost = () => {} } = {}) {
    this.stop();
    this.#elapsed = 0;
    const ctx = this.#context();
    const run = this.#run = { ctx, sources: new Set() };
    run.lost = () => {
      if (run.stopped) return;
      this.stop();
      onLost();
    };
    try {
      const ready = Promise.all([ctx.resume(), mic && openMic(run)]);
      const abort = new Promise((_, reject) => { run.abort = () => reject(abortError()); });
      const [, useWorklet] = await Promise.race([ready, abort]);
      if (ctx.state === 'interrupted' || ctx.state === 'suspended') {
        await Promise.race([ctx.resume(), abort]);
      }
      run.abort = null;
      if (run.stopped) throw abortError();
      // Render a little ahead of beat zero. Both PCM index zero and the
      // displayed clock correspond to when that beat reaches the speakers.
      run.when = ctx.currentTime + .04;
      run.origin = run.when + Math.min(.5, Math.max(0, ctx.outputLatency || 0));
      run.output = ctx.createGain();
      run.output.gain.value = this.#volume;
      run.output.connect(ctx.destination);
      if (mic) connectCapture(run, useWorklet, onData);
    } catch (error) {
      if (!run.stopped) this.stop();
      throw error;
    }
  }

  #buffer(pcm, rate) {
    const buffer = this.#run.ctx.createBuffer(1, pcm.length, rate);
    buffer.getChannelData(0).set(pcm);
    return buffer;
  }

  #play(buffer, seconds, volume) {
    const { ctx, output, sources, when } = this.#run;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(gain);
    gain.connect(output);
    source.onended = () => sources.delete(source);
    source.start(Math.max(ctx.currentTime, when + seconds));
    sources.add(source);
  }

  hit(sound, atSeconds = this.time, volume = 1) {
    if (!this.#run?.output) return;
    const rate = this.sampleRate;
    let buffer = this.#sounds.get(sound);
    if (buffer?.sampleRate !== rate) {
      buffer = this.#buffer(beatSample(sound, rate), rate);
      this.#sounds.set(sound, buffer);
    }
    this.#play(buffer, atSeconds, volume);
  }

  play(samples, sampleRate) {
    if (samples.length && this.#run?.output) this.#play(this.#buffer(samples, sampleRate), 0, 1);
  }

  stop() {
    const run = this.#run;
    if (!run) return;
    this.#elapsed = this.time;
    this.#run = null;
    run.stopped = true;
    run.abort?.();
    run.track?.removeEventListener('ended', run.lost);
    release(run.stream);
    run.input?.disconnect();
    if (run.processor?.port) {
      run.processor.port.onmessage = run.processor.onprocessorerror = null;
      run.processor.port.postMessage('stop');
      run.processor.port.close();
    } else if (run.processor) {
      run.processor.onaudioprocess = null;
    }
    run.processor?.disconnect();
    run.silence?.disconnect();
    if (run.output) {
      const now = run.ctx.currentTime;
      run.output.gain.setTargetAtTime(0, now, .003);
      for (const source of run.sources) source.stop(now + .015);
      run.sources.clear();
      const output = run.output;
      setTimeout(() => output.disconnect(), 35);
    }
  }
}
