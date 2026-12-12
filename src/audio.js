import { detectPitch } from './pitch.js';
import { playSong } from './songs.js';

// Uploaded notes already include the lead-in. Advance only the recording's
// offset when resuming, so its first sample always lines up with song.leadIn.
function playUpload(ctx, song, when, offset, backing, guide) {
  const recording = ctx.createBufferSource();
  recording.buffer = song.buffer;
  recording.connect(backing);
  const leadIn = song.leadIn ?? 2;
  recording.start(when + Math.max(0, leadIn - offset), Math.max(0, offset - leadIn));

  // One oscillator and a short scheduling window keep long files inexpensive.
  const tone = ctx.createOscillator();
  const level = ctx.createGain();
  level.gain.value = 0;
  tone.connect(level);
  level.connect(guide);
  tone.start(when);
  tone.stop(when + Math.max(0, song.duration - offset));

  let timer, index = 0;
  function enqueue() {
    const now = ctx.currentTime;
    while (index < song.notes.length) {
      const note = song.notes[index];
      const start = Math.max(when, now, when + note.start - offset);
      if (start > now + 2) break;
      index++;
      const end = when + note.end - offset;
      if (end <= start) continue;
      const edge = Math.min(.018, (end - start) / 3);
      tone.frequency.setValueAtTime(440 * 2 ** ((note.midi - 69) / 12), start);
      level.gain.setValueAtTime(0, start);
      level.gain.linearRampToValueAtTime(.19, start + edge);
      level.gain.setValueAtTime(.19, end - edge);
      level.gain.linearRampToValueAtTime(0, end);
    }
    if (index < song.notes.length) timer = setTimeout(enqueue, 400);
  }
  enqueue();
  return {
    stop() {
      clearTimeout(timer);
      const end = ctx.currentTime + .02;
      recording.stop(end);
      tone.stop(end);
    },
  };
}

const cancelled = () => new DOMException('Playback cancelled.', 'AbortError');
const releaseMic = stream => stream?.getTracks().forEach(track => track.stop());

export class AudioEngine {
  #ctx;
  #run;
  #position = 0;
  #backing = .8 * .85;
  #guide = .8;
  onMicLost;

  context() {
    if (!this.#ctx || this.#ctx.state === 'closed') {
      const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Context) throw new DOMException('Web Audio is unavailable.', 'NotSupportedError');
      this.#ctx = new Context({ latencyHint: 'interactive' });
    }
    return this.#ctx;
  }

  mix(volume, backing, guide) {
    this.#backing = volume * backing;
    this.#guide = volume * guide;
    const run = this.#run;
    if (!run?.player) return;
    const now = this.#ctx.currentTime;
    run.backing.gain.setTargetAtTime(this.#backing * run.headroom, now, .008);
    run.guide.gain.setTargetAtTime(this.#guide, now, .008);
  }

  async #capture(run) {
    if (globalThis.isSecureContext === false) {
      throw new DOMException('The microphone requires HTTPS or localhost.', 'SecurityError');
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new DOMException('This browser has no microphone support.', 'NotSupportedError');
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: false, autoGainControl: false },
    });
    // The browser permission prompt itself cannot be cancelled. A late grant
    // must release its tracks immediately without affecting a newer session.
    if (this.#run !== run) {
      releaseMic(stream);
      return;
    }
    run.stream = stream;
    run.track = stream.getAudioTracks()[0];
    if (!run.track || run.track.readyState === 'ended') {
      throw new DOMException('No live microphone found.', 'NotFoundError');
    }
    run.lost = () => {
      if (this.#run !== run) return;
      this.stop();
      this.onMicLost?.();
    };
    run.track.addEventListener('ended', run.lost);
    const ctx = this.#ctx;
    run.input = ctx.createMediaStreamSource(stream);
    run.analyser = ctx.createAnalyser();
    run.analyser.fftSize = 2 ** Math.ceil(Math.log2(ctx.sampleRate * .04));
    run.samples = new Float32Array(run.analyser.fftSize);
    // The analyser is a sink. Mic input never connects to the speakers.
    run.input.connect(run.analyser);
  }

  async start(song, offset = 0, useMic = false) {
    this.stop();
    const ctx = this.context();
    this.#position = offset;
    const run = this.#run = { duration: song.duration };
    try {
      // Resume directly in the tap handler. On iOS, switching the audio route
      // to the microphone can interrupt a context that was already running.
      const ready = Promise.all([ctx.resume(), useMic && this.#capture(run)]);
      const abort = new Promise((_, reject) => { run.cancel = () => reject(cancelled()); });
      await Promise.race([ready, abort]);
      if (ctx.state === 'interrupted' || ctx.state === 'suspended') {
        await Promise.race([ctx.resume(), abort]);
      }
      run.cancel = null;
      if (this.#run !== run) throw cancelled();

      run.backing = ctx.createGain();
      run.guide = ctx.createGain();
      run.headroom = song.buffer ? .8 : 1;
      run.backing.gain.value = this.#backing * run.headroom;
      run.guide.gain.value = this.#guide;
      run.backing.connect(ctx.destination);
      run.guide.connect(ctx.destination);
      run.when = ctx.currentTime + .075;
      // Keep targets aligned with audible playback when the browser reports
      // output buffering. Freeze this estimate for a run to avoid time jumps.
      run.latency = Math.min(.5, Math.max(0, ctx.outputLatency || 0));
      const play = song.buffer ? playUpload : playSong;
      run.player = play(ctx, song, run.when, offset, run.backing, run.guide);
    } catch (error) {
      if (this.#run === run) this.stop();
      throw error;
    }
  }

  get time() {
    const run = this.#run;
    if (!run?.player) return this.#position;
    return Math.min(run.duration, this.#position + Math.max(0, this.#ctx.currentTime - run.when - run.latency));
  }

  pitch() {
    const run = this.#run;
    if (!run?.player || !run.analyser || this.#ctx.state !== 'running') return null;
    run.analyser.getFloatTimeDomainData(run.samples);
    return detectPitch(run.samples, this.#ctx.sampleRate);
  }

  stop() {
    const run = this.#run;
    if (!run) return;
    this.#position = this.time;
    this.#run = null;
    run.cancel?.();
    if (run.lost) run.track.removeEventListener('ended', run.lost);
    releaseMic(run.stream);
    run.input?.disconnect();
    for (const output of [run.backing, run.guide]) {
      if (!output) continue;
      output.gain.setTargetAtTime(0, this.#ctx.currentTime, .004);
      setTimeout(() => output.disconnect(), 40);
    }
    run.player?.stop();
  }
}
