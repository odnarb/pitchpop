import test from 'node:test';
import assert from 'node:assert/strict';
import { detectPitch } from '../src/pitch.js';
import { analyzeAudio, alignLyrics } from '../src/analysis.js';

function synthetic(seconds, sampleRate, signal, channels = 1) {
  const length = Math.round(seconds * sampleRate);
  const samples = Array.from({ length: channels }, (_, channel) =>
    Float32Array.from({ length }, (_, i) => signal(i / sampleRate, channel)));
  return { length, sampleRate, numberOfChannels: channels, getChannelData: i => samples[i] };
}

test('live pitch preserves tuning and identifies fundamentals beneath stronger harmonics', () => {
  for (const rate of [8000, 44100, 48000, 96000]) {
    for (const midi of [36, 45, 57.25, 60.4, 69, 77, 84]) {
      const hz = 440 * 2 ** ((midi - 69) / 12);
      const voice = synthetic(0.05, rate, t => {
        const phase = 2 * Math.PI * hz * t;
        return 0.3 * Math.sin(phase) + 0.5 * Math.sin(2 * phase) + 0.1 * Math.sin(3 * phase);
      });
      const pitch = detectPitch(voice.getChannelData(0), rate);
      assert.ok(pitch && Math.abs(pitch.midi - midi) < 0.15, JSON.stringify({ pitch, midi, rate }));
      assert.ok(Math.abs(pitch.hz / hz - 1) < 0.01);
      assert.ok(pitch.rms > 0 && pitch.confidence >= 0.74 && pitch.confidence <= 1);
    }
  }
});

test('silence, DC and unpitched noise produce no target', async () => {
  let seed = 42;
  const noise = synthetic(1, 48000, () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 2 ** 32 - 0.5;
  });
  for (const sample of [new Float32Array(2048), new Float32Array(2048).fill(0.25), noise.getChannelData(0)]) {
    assert.equal(detectPitch(sample, 48000), null);
  }
  assert.deepEqual(await analyzeAudio(noise), []);
  assert.deepEqual(await analyzeAudio(synthetic(1, 48000, () => 0)), []);
});

test('upload follows a centered lead over quieter accompaniment and keeps rests', async () => {
  const audio = synthetic(2.5, 44100, (t, channel) => {
    const key = [60, 64, null, 67, 69][Math.floor(t * 2)];
    if (key === null) return 0;
    const phase = 2 * Math.PI * t;
    const lead = phase * 440 * 2 ** ((key - 69) / 12);
    return 0.3 * Math.sin(lead) + 0.2 * Math.sin(2 * lead)
      + 0.18 * Math.sin(phase * 82.41) + 0.08 * Math.sin(phase * (channel ? 220 : 330));
  }, 2);
  const progress = [];
  const notes = await analyzeAudio(audio, p => progress.push(p));
  assert.equal(progress[0], 0);
  assert.equal(progress.at(-1), 1);
  assert.deepEqual(progress, [...progress].sort((a, b) => a - b));
  assert.deepEqual(notes.map(n => n.midi), [60, 64, 67, 69]);
  for (const [i, { start, end }] of notes.entries()) {
    assert.ok(Math.abs(start - [0, 0.5, 1.5, 2][i]) < 0.05);
    assert.ok(Math.abs(end - start - 0.5) < 0.05);
  }
});

test('mono uploads keep vibrato on a single note and allow cancellation', async () => {
  const audio = synthetic(1, 48000, t => 0.4 * Math.sin(2 * Math.PI * 440 * t + 2 * Math.sin(2 * Math.PI * 6 * t)));
  const controller = new AbortController();
  await assert.rejects(analyzeAudio(audio, () => controller.abort(), controller.signal), { name: 'AbortError' });
  assert.deepEqual((await analyzeAudio(audio)).map(n => n.midi), [69]);
});

const notes = [60, 64, 67, 69].map((midi, i) => ({ midi, start: i + 1, end: i + 1.8 }));

test('plain lyrics align to note onsets and keep line breaks', () => {
  const lines = alignLyrics('First line\nSecond line', notes, 6);
  assert.equal(lines.length, 2);
  assert.deepEqual(lines.map(line => [line.start, line.end]), [[1, 3], [3, 4.8]]);
  assert.deepEqual(lines.flatMap(line => line.words.map(w => w.start)), [1, 2, 3, 4]);
  const subdivided = alignLyrics('First line goes here', notes.slice(0, 1), 6);
  assert.deepEqual(subdivided[0].words.map(w => w.start), [1, 1.2, 1.4, 1.6]);
  const fallback = alignLyrics('', notes, 6);
  assert.deepEqual(fallback[0].words.map(w => w.text), ['C4', 'E4', 'G4', 'A4']);
});

test('LRC respects repeated timestamps, metadata, offsets and a timed rest', () => {
  const lrc = '[ar:Artist]\n[offset:+100]\n[00:01.20][00:03.10]Sing along\n[00:02.60]\n[00:08.00]Out of bounds';
  const lines = alignLyrics(lrc, notes, 6);
  assert.equal(lines.length, 2);
  assert.ok(Math.abs(lines[0].start - 1.1) < 1e-6);
  assert.equal(lines[0].end, 2.5);
  assert.deepEqual(lines.map(line => line.words[1].start), [2, 4]);
  assert.deepEqual(lines[1].words.map(w => w.text), ['Sing', 'along']);
});
