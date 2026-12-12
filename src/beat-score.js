const WINDOW = .17;
const PERFECT = .055;
const EPS = 1e-8; // Inclusive timing edges despite fractional beat times.
const family = { kick: 'kick', hat: 'hat', open: 'hat', snare: 'snare', k: 'snare' };
const cues = {
  kick: 'Pop your lips on a short, low “B” for the kick.',
  hat: 'Keep the closed hi-hat short with a crisp “T”.',
  open: 'Let the “Tss” hiss a little longer for the open hi-hat.',
  snare: 'Press your lips together and release a sharp “PF” for the snare.',
  k: 'Try a sharp outward “K” for the snare.',
};

/**
 * Supply targets in time order and hit events in onset order, in seconds.
 * Advance only up to the time for which mic analysis has completed.
 * All windows end at the earlier of +170 ms or the next midpoint. A tie
 * belongs to the earlier target, even if that target has already scored.
 */
export class BeatScorer {
  score = 0;
  streak = 0;
  bestStreak = 0;
  hits = 0;
  extras = 0;
  perfect = 0;

  #next = 0;
  #deadlines;
  #finished = false;

  constructor(targets) {
    this.targets = targets;
    this.results = Array(targets.length).fill(null);
    this.#deadlines = targets.map(({ time }, i) =>
      Math.min(time + WINDOW, (time + (targets[i + 1]?.time ?? Infinity)) / 2));
  }

  /** Percentage across judged beats. Each extra counts as a zero-point attempt. */
  get accuracy() {
    const attempts = this.#next + this.extras;
    if (!attempts) return 0;
    if (this.perfect === attempts) return 100;
    return Math.min(99, Math.round(this.score / attempts));
  }

  #record(grade, delta, heard) {
    const index = this.#next++;
    const points = grade === 'perfect' ? 100 : grade === 'good' ? 70 : 0;
    if (points) {
      this.score += points;
      this.hits++;
      if (grade === 'perfect') this.perfect++;
      this.streak++;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
    } else {
      this.streak = 0;
    }
    const result = { index, grade, points, delta, heard };
    this.results[index] = result;
    return result;
  }

  /** Returns only newly expired beats. No sound is ever inferred from timing. */
  advance(seconds) {
    const misses = [];
    while (this.#next < this.targets.length && seconds > this.#deadlines[this.#next] + EPS) {
      misses.push(this.#record('miss', null, null));
    }
    return misses;
  }

  /** Delta is negative for an early hit, positive for a late hit. */
  hit({ time, sound, confidence }) {
    if (this.#finished || !Number.isFinite(time)) return null;
    this.advance(time);
    const i = this.#next;
    const target = this.targets[i];
    if (!target || time < target.time - WINDOW - EPS ||
        (i > 0 && time <= this.#deadlines[i - 1] + EPS)) {
      this.extras++;
      this.streak = 0;
      return null;
    }
    const delta = time - target.time;
    const heard = confidence >= .5 ? sound : 'unknown';
    if (heard !== family[target.sound]) return this.#record('wrong', delta, heard);
    return this.#record(Math.abs(delta) <= PERFECT + EPS ? 'perfect' : 'good', delta, heard);
  }

  finish() {
    this.#finished = true;
    return this.advance(Infinity);
  }

  /** Pick one cue to practice on the next attempt. */
  tip() {
    if (!this.#next) return 'Listen for the beat, then match each sound as it reaches the line.';
    const wrong = this.results.filter(r => r?.grade === 'wrong');
    if (this.extras > this.hits / 4) return 'Leave space between sounds. Aim for one clear hit per cue.';
    if (wrong.length) return cues[this.targets[wrong[0].index].sound];
    if (!this.hits) return 'No beats detected. Check your microphone, then try a short “B” lip pop.';
    if (this.hits < this.#next) return 'Try the pattern more slowly and keep a steady pulse through the rests.';
    const good = this.results.filter(r => r?.grade === 'good');
    const late = good.filter(r => r.delta > 0).length;
    if (late > good.length / 2) return 'Your hits tended to land late. Start each sound a little sooner.';
    if (late < good.length / 2) return 'Your hits tended to land early. Wait a little longer for the beat.';
    if (good.length || this.extras) return 'Keep your hits evenly spaced and close to the beat.';
    return 'Every beat was on target! Try a faster tempo.';
  }
}
