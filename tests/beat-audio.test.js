import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { BeatAudio, beatSample } from '../src/beat-audio.js';

test('reference sounds stay short, repeatable and below clipping', () => {
  for (const rate of [16000, 44100, 48000, 96000]) {
    for (const name of ['kick', 'hat', 'open', 'k', 'snare', 'click']) {
      const pcm = beatSample(name, rate);
      assert.ok(pcm.length > .05 * rate && pcm.length < .3 * rate);
      assert.deepEqual(beatSample(name, rate), pcm);
      assert.ok(pcm.every(value => Math.abs(value) < 1));
      assert.ok(pcm.some(value => Math.abs(value) > .1));
      assert.ok(pcm[0] === 0 && pcm.at(-1) === 0);
    }
  }
  assert.throws(() => beatSample('unknown', 44100), RangeError);
});

class AudioNode {
  gain = { setTargetAtTime(value) { this.value = value; } };
  connect(target) { this.destination = target; }
  disconnect() { this.destination = null; }
  start(at) { this.started = at; }
  stop(at) { this.stopped = at; }
}

function fixture() {
  const ctx = {
    state: 'running', sampleRate: 48000, currentTime: 0, outputLatency: .01, destination: {},
    async resume() {},
    createGain: () => new AudioNode(),
    createBuffer(channels, count, sampleRate) {
      assert.equal(channels, 1);
      const pcm = new Float32Array(count);
      return { sampleRate, getChannelData: () => pcm };
    },
    createBufferSource() { return this.source = new AudioNode(); },
    createMediaStreamSource() { return this.input = new AudioNode(); },
    createScriptProcessor() { return this.script = new AudioNode(); },
  };
  const track = Object.assign(new EventTarget(), {
    readyState: 'live', stop() { this.readyState = 'ended'; },
  });
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  return { ctx, track, stream, audio: new BeatAudio(() => ctx) };
}

function replaceGlobal(t, key, value) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { value, configurable: true });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else delete globalThis[key];
  });
}

test('demo clock and scheduled sounds align, replay preserves the recorded rate', async () => {
  const { audio, ctx } = fixture();
  audio.setVolume(.7);
  await audio.start({ mic: false });
  audio.hit('kick', .5, .8);
  const kick = ctx.source;
  assert.equal(kick.started, .54);
  assert.equal(kick.destination.gain.value, .8);
  assert.equal(kick.destination.destination.gain.value, .7);
  ctx.currentTime = .55;
  assert.equal(audio.time, .5);
  const take = Float32Array.of(-.2, .3, .4);
  audio.play(take, 44100);
  assert.equal(ctx.source.started, .55);
  assert.equal(ctx.source.buffer.sampleRate, 44100);
  assert.deepEqual(ctx.source.buffer.getChannelData(0), take);
  audio.stop();
  ctx.currentTime = 2;
  assert.equal(audio.time, .5);
  assert.ok(kick.stopped < .6 && ctx.source.stopped < .6);
});

test('cancelling a pending grant releases late tracks without stopping a new demo', async t => {
  const { audio, stream, track, ctx } = fixture();
  let grant;
  const getUserMedia = () => new Promise(resolve => { grant = resolve; });
  replaceGlobal(t, 'navigator', { mediaDevices: { getUserMedia } });
  const pending = audio.start({ mic: true });
  audio.stop();
  await assert.rejects(pending, { name: 'AbortError' });
  await audio.start();
  grant(stream);
  await Promise.resolve();
  assert.equal(track.readyState, 'ended');
  ctx.currentTime = 1;
  assert.equal(audio.time, .95);
  audio.stop();
});

test('fallback timestamps consecutive PCM even with UI jitter, and releases on device loss', async t => {
  const { audio, stream, track, ctx } = fixture();
  replaceGlobal(t, 'navigator', { mediaDevices: { getUserMedia: async () => stream } });
  const chunks = [];
  let lost = 0;
  await audio.start({ mic: true, onData: x => chunks.push(x), onLost: () => lost++ });
  assert.equal(ctx.input.destination.destination.gain.value, 0);
  const pcm = Float32Array.from({ length: 1024 }, (_, i) => i / 1024);
  const event = { inputBuffer: { getChannelData: () => pcm } };
  ctx.currentTime = 3072 / 48000;
  ctx.script.onaudioprocess(event);
  ctx.currentTime = .12;
  ctx.script.onaudioprocess(event);
  assert.deepEqual(chunks[0], pcm.slice(352)); // beat zero is at frame 2400
  assert.deepEqual(chunks[1], pcm);
  track.dispatchEvent(new Event('ended'));
  assert.equal(lost, 1);
  assert.equal(ctx.script.onaudioprocess, null);
  assert.equal(track.readyState, 'ended');
});

for (const protocol of ['https:', 'file:']) {
  test(protocol + ' worklet transfers aligned PCM without monitoring the mic', t => exerciseWorklet(t, protocol));
}

async function exerciseWorklet(t, protocol) {
  const { audio, stream, ctx } = fixture();
  replaceGlobal(t, 'navigator', { mediaDevices: { getUserMedia: async () => stream } });
  replaceGlobal(t, 'location', { protocol });
  let Processor, processor;
  const scope = {
    AudioWorkletProcessor: class { port = {}; },
    registerProcessor(name, type) { Processor = type; },
    sampleRate: ctx.sampleRate, currentFrame: 0, Float32Array,
  };
  ctx.audioWorklet = { async addModule(url) {
    assert.equal(new URL(url).protocol, protocol === 'file:' ? 'data:' : 'blob:');
    runInNewContext(await (await fetch(url)).text(), scope);
  } };
  replaceGlobal(t, 'AudioWorkletNode', class extends AudioNode {
    constructor() {
      super();
      processor = new Processor();
      this.port = { postMessage: () => processor.port.onmessage(), close() {} };
      processor.port.postMessage = data => this.port.onmessage({ data });
    }
  });
  const chunks = [];
  await audio.start({ mic: true, onData: pcm => chunks.push(...pcm) });
  for (; scope.currentFrame < 4096; scope.currentFrame += 128) {
    const block = Float32Array.from({ length: 128 }, (_, i) => (i + scope.currentFrame) / 4096);
    const output = new Float32Array(128);
    processor.process([[block]], [[output]]);
    assert.ok(output.every(x => x === 0));
  }
  assert.equal(chunks.length, 4096 - 2400);
  assert.equal(chunks[0], 2400 / 4096);
  assert.equal(chunks.at(-1), 4095 / 4096);
  audio.stop();
  assert.equal(processor.process([], []), false);
}
