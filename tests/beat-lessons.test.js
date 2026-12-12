import { test } from 'node:test';
import assert from 'node:assert/strict';
import { award, challenge, difficulties, lessons, section, sequence, voices } from '../src/beat-lessons.js';
import { beatSample } from '../src/beat-audio.js';
import { BeatDetector } from '../src/beat-detect.js';
import { BeatScorer } from '../src/beat-score.js';

test('the lesson path has three sections and every practice cue names a playable voice', () => {
  assert.equal(lessons.length, 15);
  assert.equal(new Set(lessons.map(l => l.title)).size, lessons.length);
  assert.deepEqual(lessons.map((_, i) => section(i)), [
    ...Array(6).fill('Foundations'), ...Array(5).fill('Grooves'), ...Array(4).fill('Advanced'),
  ]);
  for (const lesson of lessons) {
    assert.ok(lesson.intro && lesson.steps.length);
    assert.match(lesson.pattern, /^[BTKPS-]+$/);
    assert.ok(lesson.bpm > 0 && [1, 2, 4].includes(lesson.division));
    for (const [symbol, title, instruction] of lesson.steps) {
      assert.ok(voices[symbol]?.sound && title && instruction, lesson.title);
      assert.ok(lesson.pattern.includes(symbol), lesson.title);
    }
  }
});

test('rests occupy slots without shifting targets or scoring as missed beats', () => {
  const exercise = { pattern: '-B--T-P-', division: 2, bpm: 80 };
  const run = sequence(exercise, 120, 2);
  assert.equal(run.pulse, .5);
  assert.equal(run.start, 1);
  assert.equal(run.step, .25);
  assert.equal(run.slots.length, 8);
  assert.deepEqual(run.targets.map(t => [t.slot, t.time, t.sound]), [
    [1, 1.25, 'kick'], [4, 2, 'hat'], [6, 2.5, 'snare'],
  ]);
  assert.ok(run.duration >= 3);
  const game = new BeatScorer(run.targets);
  game.finish();
  assert.equal(game.results.length, 3);
  assert.equal(sequence(exercise, 60, 0).targets[0].time, .5);
});

const draws = [0, .2, .4, .6, .8, 1 - Number.EPSILON];
function exampleChallenge(i) {
  let n = 0;
  return challenge(i, () => draws[n++]);
}

test('every challenge uses six four-slot chunks at the selected difficulty', () => {
  assert.deepEqual(difficulties.map(d => d.name), ['Easy', 'Normal', 'Expert']);
  difficulties.forEach(({ bpm, division, chunks }, i) => {
    const game = exampleChallenge(i);
    assert.equal(game.bpm, bpm);
    assert.equal(game.division, division);
    for (const round of [game, challenge(i, () => 0), challenge(i, () => .99999)]) {
      const phrases = round.pattern.match(/.{4}/g);
      assert.equal(phrases.length, 6);
      assert.deepEqual(new Set(phrases), new Set(chunks));
      assert(phrases.every((p, index) => p !== phrases[index - 1]));
    }
    const run = sequence(game, game.bpm);
    assert.equal(run.slots.length, 24);
    assert.equal(run.targets.length, 24);
    assert.equal(run.step, 60 / bpm / division);
  });
});

// Render the demo at reduced volume and stream its samples through the actual
// detector. Count-in clicks must be ignored, including on sparse patterns.
function scoreDemo(exercise) {
  const rate = 48000;
  const run = sequence(exercise, exercise.bpm);
  assert.equal(run.start, run.pulse * 4);
  assert.ok(run.duration - run.targets.at(-1).time >= .419);
  const samples = new Float32Array(Math.ceil(rate * run.duration));
  function add(sound, time) {
    const start = Math.round(time * rate);
    const pcm = beatSample(sound, rate);
    for (let j = 0; j < pcm.length; j++) samples[start + j] += .25 * pcm[j];
  }
  for (let i = 0; i < 4; i++) add('click', i * run.pulse);
  for (const target of run.targets) add(target.sound, target.time);

  const detector = new BeatDetector(rate);
  const scorer = new BeatScorer(run.targets);
  for (let i = 0; i < samples.length; i += 512) {
    const block = samples.subarray(i, i + 512);
    for (const event of detector.push(block)) scorer.hit(event);
    scorer.advance((i + block.length) / rate - .12);
  }
  for (const event of detector.flush()) scorer.hit(event);
  scorer.finish();
  assert.equal(scorer.extras, 0);
  assert.equal(scorer.perfect, exercise.pattern.replaceAll('-', '').length);
  assert.equal(scorer.bestStreak, scorer.perfect);
  assert.equal(scorer.accuracy, 100);
  assert.ok(scorer.results.every(r => Math.abs(r.delta) < .01));
}

for (const lesson of lessons) {
  test('demo scores cleanly — ' + lesson.title, () => scoreDemo(lesson));
}
for (const [i, difficulty] of difficulties.entries()) {
  test('challenge scores cleanly — ' + difficulty.name, () => scoreDemo(exampleChallenge(i)));
}

test('awards preserve progress, round XP, grant one first-hit bonus and cross levels', () => {
  const start = { xp: 56, best: { earlier: 76 } };
  const silent = award(start, 'kick', { hits: 0, accuracy: 0 });
  assert.equal(silent.xp, 0);
  assert.equal(silent.levelUp, false);
  const first = award(silent.next, 'kick', { hits: 3, accuracy: 67 });
  assert.deepEqual(first, {
    xp: 44, levelUp: true, next: { xp: 100, best: { earlier: 76, kick: 67 } },
  });
  const retry = award(first.next, 'kick', { hits: 1, accuracy: 40 });
  assert.equal(retry.xp, 20);
  assert.equal(retry.next.best.kick, 67);
  assert.equal(retry.levelUp, false);
  const better = award(retry.next, 'kick', { hits: 4, accuracy: 100 });
  assert.equal(better.xp, 50);
  assert.equal(better.next.best.kick, 100);
  assert.equal(retry.next.best.kick, 67);
  assert.deepEqual(start, { xp: 56, best: { earlier: 76 } });
});
