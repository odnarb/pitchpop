import test from 'node:test';
import assert from 'node:assert/strict';
import { noteName, Scorer } from '../src/scoring.js';

const c4 = { start: 0, end: 1, midi: 60 };

function sing(scorer, start, end, pitch, fps = 60) {
  for (let frame = 0; frame < (end - start) * fps; frame++) {
    scorer.update(start + frame / fps, pitch);
  }
}

test('note names round to the nearest pitch and can omit the octave', () => {
  assert.equal(noteName(60), 'C4');
  assert.equal(noteName(60.7), 'C♯4');
  assert.equal(noteName(69, false), 'A');
  assert.equal(noteName(71.8), 'C5');
  assert.equal(noteName(null), '—');
});

test('feedback shows the direction to move, and treats silence as idle', () => {
  const game = new Scorer([c4]);
  assert.deepEqual(game.update(-1, 60), { index: -1, feedback: 'idle', delta: null });
  assert.deepEqual(game.update(0, 58.5), { index: 0, feedback: 'higher', delta: -1.5 });
  assert.equal(game.update(0.1, 61.1).feedback, 'lower');
  assert.equal(game.update(0.2, 59.1).feedback, 'good');
  assert.equal(game.update(0.3, 60.9).feedback, 'good');
  assert.equal(game.update(0.4, 60.4).feedback, 'perfect');
  assert.deepEqual(game.update(0.5, null), { index: 0, feedback: 'idle', delta: null });
  assert.equal(game.update(0.6, NaN).feedback, 'idle');
  assert.equal(game.update(1, 60).index, -1);
});

test('octave assist folds a lower voice onto the target, and can be disabled', () => {
  const game = new Scorer([c4]);
  assert.equal(game.update(0, 48).delta, 0);
  assert.equal(game.update(0.1, 72.25).delta, 0.25);
  assert.equal(game.update(0.2, 34).feedback, 'higher');
  game.octaveAssist = false;
  assert.equal(game.update(0.3, 48).feedback, 'higher');
  const strict = new Scorer([c4], { octaveAssist: false });
  sing(strict, 0, 1, 72);
  strict.update(1, null);
  assert.equal(strict.score, 0);
});

test('points grow during a hold, and normalize across frame rates and note lengths', () => {
  for (const fps of [10, 30, 60, 120]) {
    const game = new Scorer([c4, { start: 1, end: 1.5, midi: 62 }]);
    sing(game, 0, 0.5, 60, fps);
    assert.ok(game.score > 0 && game.score < 100);
    sing(game, 0.5, 1, 60, fps);
    sing(game, 1, 1.5, 62, fps);
    game.update(1.5, null);
    assert.equal(game.score, 200);
    assert.equal(game.hits, 2);
    assert.equal(game.accuracy, 100);
    assert.deepEqual(game.results[1], { index: 1, grade: 'perfect', points: 100, accuracy: 100, multiplier: 1 });
  }
});

test('silence, isolated detections, repeated frames and long gaps cannot earn points', () => {
  const game = new Scorer([c4, { ...c4, start: 2, end: 3 }]);
  game.update(0, 60);
  game.update(0.01, null);
  game.update(0.02, 60);
  game.update(0.95, 60);
  game.update(0.95, 60);
  assert.equal(game.update(1, 60).index, -1);
  game.update(3.1, null);
  game.update(3.2, null);
  assert.equal(game.results.length, 2);
  assert.equal(game.hits, 0);
  assert.equal(game.accuracy, 0);
  assert.equal(game.score, 0);
});

test('a release halfway through gets partial credit, a close pitch earns a good grade', () => {
  const game = new Scorer([c4, { ...c4, start: 1, end: 2 }]);
  sing(game, 0, 0.5, 60);
  sing(game, 0.5, 1, null);
  sing(game, 1, 2, 60.65);
  game.update(2, null);
  const [partial, close] = game.results;
  assert.equal(partial.grade, 'good');
  assert.ok(partial.points >= 50 && partial.points <= 56);
  assert.equal(close.grade, 'good');
  assert.ok(close.points > partial.points);
  assert.equal(game.accuracy, Math.round(game.score / 2));
});

test('the multiplier grows each five hits up to 4× and a miss resets it', () => {
  const notes = Array.from({ length: 23 }, (_, start) => ({ start, end: start + 1, midi: 60 }));
  const game = new Scorer(notes);
  sing(game, 0, 22, 60);
  game.update(22, null);
  assert.equal(game.streak, 22);
  assert.equal(game.multiplier, 4);
  assert.equal(game.score, 500 + 1000 + 1500 + 2800);
  game.update(23, null);
  assert.equal(game.streak, 0);
  assert.equal(game.multiplier, 1);
  assert.equal(game.bestStreak, 22);
  assert.equal(game.accuracy, 96);
  assert.equal(game.results[22].grade, 'miss');
});
