import test from 'node:test';
import assert from 'node:assert/strict';
import { BeatScorer } from '../src/beat-score.js';

const beat = (time, sound = 'kick') => ({ time, sound });
const onset = (time, sound = 'kick', confidence = .9) => ({ time, sound, confidence });

test('silence stays pending until the deadline, then scores a miss exactly once', () => {
  const game = new BeatScorer([beat(1), beat(2)]);
  assert.deepEqual(game.results, [null, null]);
  assert.deepEqual(game.advance(1.17), []);
  const miss = { index: 0, grade: 'miss', points: 0, delta: null, heard: null };
  assert.deepEqual(game.advance(1.171), [miss]);
  assert.deepEqual(game.results, [miss, null]);
  assert.deepEqual(game.advance(1.9), []);
  assert.equal(game.finish().length, 1);
  assert.deepEqual(game.finish(), []);
  assert.equal(game.hit(onset(2)), null);
  assert.equal(game.extras, 0);
  assert.equal(game.hits, 0);
  assert.equal(game.score, 0);
  assert.equal(game.accuracy, 0);
  assert.match(game.tip(), /microphone/);
});

test('timing windows include both edges and retain early and late offsets', () => {
  const game = new BeatScorer([1, 2, 3, 4].map(t => beat(t)));
  const results = [.83, 1.945, 3.055, 4.17].map(t => game.hit(onset(t)));
  assert.deepEqual(results.map(r => r.grade), ['good', 'perfect', 'perfect', 'good']);
  assert.deepEqual(results.map(r => Math.round(1000 * r.delta)), [-170, -55, 55, 170]);
  assert.equal(game.hits, 4);
  assert.equal(game.perfect, 2);
  assert.equal(game.streak, 4);
  assert.equal(game.score, 340);
  assert.equal(game.accuracy, 85);
});

test('open and closed hats share a sound family, as do both snares', () => {
  const game = new BeatScorer([beat(1, 'hat'), beat(2, 'open'), beat(3, 'snare'), beat(4, 'k')]);
  const sounds = ['hat', 'hat', 'snare', 'snare'];
  sounds.forEach((sound, i) => {
    assert.deepEqual(game.hit(onset(i + 1, sound)), {
      index: i, grade: 'perfect', points: 100, delta: 0, heard: sound,
    });
  });
  assert.equal(game.accuracy, 100);
  assert.equal(game.bestStreak, 4);
});

test('wrong and uncertain sounds never earn points, even exactly on time', () => {
  const game = new BeatScorer([beat(1), beat(2, 'snare'), beat(3), beat(4)]);
  game.hit(onset(1));
  const wrong = game.hit(onset(2, 'hat'));
  assert.equal(wrong.grade, 'wrong');
  assert.equal(wrong.heard, 'hat');
  assert.equal(game.streak, 0);
  assert.equal(game.hit(onset(2.03, 'snare')), null);
  assert.equal(game.hit(onset(3, 'unknown')).grade, 'wrong');
  assert.equal(game.hit(onset(4, 'kick', .2)).heard, 'unknown');
  assert.equal(game.score, 100);
  assert.equal(game.accuracy, 20);
  assert.equal(game.bestStreak, 1);
  assert.equal(game.hits, 1);
  assert.equal(game.extras, 1);
});

test('in a fast pair the nearest target wins and repeated hits cannot spill forward', () => {
  const game = new BeatScorer([beat(1), beat(1.2, 'hat')]);
  assert.equal(game.hit(onset(1.1)).index, 0);
  assert.equal(game.hit(onset(1.1, 'hat')), null);
  assert.equal(game.streak, 0);
  assert.equal(game.hit(onset(1.12, 'hat')).index, 1);
  assert.equal(game.hits, 2);
  assert.equal(game.extras, 1);

  const skipped = new BeatScorer([beat(1), beat(1.2, 'hat')]);
  assert.equal(skipped.hit(onset(1.11, 'hat')).index, 1);
  assert.equal(skipped.results[0].grade, 'miss');
  assert.equal(skipped.results[1].grade, 'good');
  assert.equal(skipped.extras, 0);
});

test('out-of-window hits count as extras and cannot revive expired beats', () => {
  const game = new BeatScorer([beat(1), beat(2), beat(3)]);
  assert.equal(game.hit(onset(.829)), null);
  assert.equal(game.hit(onset(1.171)), null);
  assert.equal(game.results[0].grade, 'miss');
  game.advance(2.2);
  assert.equal(game.hit(onset(2)), null);
  assert.equal(game.results[1].grade, 'miss');
  assert.equal(game.hit(onset(3)).grade, 'perfect');
  assert.equal(game.extras, 3);
  assert.equal(game.accuracy, 17);
});

test('extras lower accuracy even when the song has hundreds of perfect hits', () => {
  const targets = Array.from({ length: 240 }, (_, i) => beat(i * .25));
  const game = new BeatScorer(targets);
  for (const target of targets) game.hit(onset(target.time));
  game.hit(onset(60));
  assert.equal(game.hits, 240);
  assert.equal(game.bestStreak, 240);
  assert.equal(game.extras, 1);
  assert.equal(game.accuracy, 99);
});

test('tips distinguish sound errors from consistently early or late timing', () => {
  const tip = (time, sound) => {
    const game = new BeatScorer([beat(1, 'snare')]);
    game.hit(onset(time, sound));
    game.finish();
    return game.tip();
  };
  assert.match(tip(1, 'kick'), /PF/);
  assert.match(tip(.92, 'snare'), /early/);
  assert.match(tip(1.08, 'snare'), /late/);
});
