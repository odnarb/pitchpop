import test from 'node:test';
import assert from 'node:assert/strict';
import { BeatDetector } from '../src/beat-detect.js';
import { beatSample } from '../src/beat-audio.js';

function detect(pcm, rate, sizes = [128]) {
  const detector = new BeatDetector(rate);
  const results = [];
  for (let i = 0, block = 0; i < pcm.length; block++) {
    const end = Math.min(pcm.length, i + sizes[block % sizes.length]);
    results.push(...detector.push(pcm.subarray(i, end)));
    i = end;
  }
  results.push(...detector.flush());
  assert.deepEqual(detector.flush(), []);
  return results;
}

function noiseSource() {
  let seed = 267;
  return () => {
    seed = seed * 16807 % 2147483647;
    return seed / 1073741824 - 1;
  };
}

test('recognizes low, bright and broadband attacks independent of the app samples', () => {
  for (const rate of [16000, 44100, 48000, 96000]) {
    for (const sound of ['kick', 'hat', 'snare']) {
      const random = noiseSource();
      let last = 0;
      const pcm = Float32Array.from({ length: rate * 0.3 }, (_, i) => {
        const t = i / rate - 0.131;
        if (t < 0) return 0;
        const x = random(), high = x - last;
        last = x;
        const burst = sound === 'kick' ? Math.sin(2 * Math.PI * 150 * t) : sound === 'hat' ? high : x;
        return 0.18 * Math.exp(-30 * t) * burst;
      });
      const events = detect(pcm, rate);
      assert.equal(events.length, 1);
      const [hit] = events;
      assert.equal(hit.sound, sound);
      assert.ok(Math.abs(hit.time - 0.131) < 0.009);
      assert.ok(hit.confidence >= 0.55 && hit.confidence <= 1);
      assert.deepEqual(detect(pcm, rate, [pcm.length]), events);
      assert.deepEqual(detect(pcm, rate, [1, 7, 315, 80, 256, 3]), events);
    }
  }
});

test('rapid reference loop has one event per attack, including Tss and outward K', () => {
  for (const rate of [8000, 16000, 44100, 48000, 96000]) {
    const sequence = ['kick', 'hat', 'snare', 'hat', 'open', 'k', 'kick'];
    const pcm = new Float32Array(rate);
    const timing = sequence.map((_, i) => i * 0.125 + 0.015);
    sequence.forEach((sound, i) => {
      const start = Math.round(rate * timing[i]);
      beatSample(sound, rate).forEach((v, j) => { pcm[start + j] += 0.12 * v; });
    });
    const events = detect(pcm, rate);
    assert.deepEqual(events.map(e => e.sound), ['kick', 'hat', 'snare', 'hat', 'hat', 'snare', 'kick']);
    events.forEach((event, i) => assert.ok(Math.abs(event.time - timing[i]) < 0.01));
  }
});

test('live hits arrive within 110 ms and retain their original onset time', () => {
  const rate = 48000;
  const detector = new BeatDetector(rate);
  const pcm = new Float32Array(rate * 0.2);
  pcm.set(beatSample('hat', rate), 3210);
  const events = [];
  for (let i = 0; i < pcm.length; i += 128) {
    for (const hit of detector.push(pcm.subarray(i, i + 128))) {
      assert.ok(Math.abs(hit.time - 3210 / rate) < 0.005);
      assert.ok((i + 128) / rate - hit.time < 0.11);
      events.push(hit);
    }
  }
  assert.equal(events.length, 1);
  assert.deepEqual(detector.flush(), []);
});

test('flush resolves an interrupted hit once, even with a partial final block', () => {
  const rate = 44100;
  const detector = new BeatDetector(rate);
  assert.deepEqual(detector.push(beatSample('snare', rate).subarray(0, 2863)), []);
  assert.deepEqual(detector.flush().map(e => e.sound), ['snare']);
  assert.deepEqual(detector.flush(), []);
});

test('ignores silence, bias, sustained tones, steady hiss, isolated clicks and quiet taps', () => {
  const rate = 48000;
  const random = noiseSource();
  for (const signal of [
    () => 0,
    () => 0.15,
    t => 0.5 * Math.sin(2 * Math.PI * 90 * t),
    t => 0.4 * Math.sin(2 * Math.PI * 440 * t),
    () => 0.05 * random(),
    (_, i) => i === 512 ? 1 : 0,
    t => 0.006 * Math.exp(-70 * (t % 0.1)) * random(),
  ]) {
    const pcm = Float32Array.from({ length: rate / 2 }, (_, i) => signal(i / rate, i));
    assert.deepEqual(detect(pcm, rate), []);
  }
  assert.deepEqual(detect(beatSample('click', rate), rate), []);
});

test('ambiguous simultaneous bass and treble produce low confidence', () => {
  const rate = 16000;
  const random = noiseSource();
  let last = 0;
  const pcm = Float32Array.from({ length: rate * 0.2 }, (_, i) => {
    const t = i / rate, noise = random();
    const value = Math.sin(2 * Math.PI * 130 * t) + noise - last;
    last = noise;
    return 0.25 * Math.exp(-30 * t) * value;
  });
  const events = detect(pcm, rate);
  assert.equal(events.length, 1);
  assert.equal(events[0].sound, 'unknown');
  assert.ok(events[0].confidence >= 0 && events[0].confidence < 0.5);
});
