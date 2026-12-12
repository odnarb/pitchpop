const PITCH_CLASSES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const MAX_SAMPLE_GAP = 0.125; // Don't award sustained pitch across dropped frames.

/** Name the nearest equal-tempered note. MIDI 60 is middle C (C4). */
export function noteName(midi, includeOctave = true) {
  if (!Number.isFinite(midi)) return '—';
  const key = Math.round(midi);
  return PITCH_CLASSES[((key % 12) + 12) % 12] + (includeOctave ? Math.floor(key / 12) - 1 : '');
}

function feedbackFor(delta) {
  if (delta === null) return 'idle';
  // Round off floating-point noise at the two inclusive boundaries.
  const cents = Math.round(Math.abs(delta) * 10000) / 100;
  if (cents <= 40) return 'perfect';
  if (cents <= 90) return 'good';
  return delta < 0 ? 'higher' : 'lower';
}

/**
 * One run through a sorted, monophonic list of {start, end, midi} notes.
 * Call update with increasing playback seconds and a fractional MIDI pitch
 * (null for silence). Call it once at song end to close the last note.
 * Use a fresh scorer when restarting. Each note is active on [start, end).
 */
export class Scorer {
  streak = 0;
  bestStreak = 0;
  hits = 0;
  results = [];

  #lastTime = -Infinity;
  #lastWeight = 0;
  #sustaining = false;
  #weightedSeconds = 0;
  #earned = 0;
  #accuracySum = 0;

  constructor(notes, { octaveAssist = true } = {}) {
    this.notes = notes;
    this.octaveAssist = octaveAssist;
  }

  get multiplier() {
    return Math.min(4, 1 + Math.floor(this.streak / 5));
  }

  // Up to 100 base points per note, allowing 10% for attacks and releases.
  // Partial holds still earn points, even if they don't continue a streak.
  get #basePoints() {
    const note = this.notes[this.results.length];
    if (!note || note.end <= note.start) return 0;
    return Math.min(100, Math.round(100 * this.#weightedSeconds / ((note.end - note.start) * 0.9)));
  }

  /** Includes the points currently accumulating on a sustained note. */
  get score() {
    return this.#earned + this.#basePoints * this.multiplier;
  }

  /** Mean pitch score across completed notes, independent of multiplier. */
  get accuracy() {
    return this.results.length ? Math.round(this.#accuracySum / this.results.length) : 0;
  }

  #finish(note) {
    // Only extend a confirmed hold through the fraction of a frame at the end.
    const tail = note.end - this.#lastTime;
    if (this.#sustaining && tail <= MAX_SAMPLE_GAP) {
      this.#weightedSeconds += tail * this.#lastWeight;
    }
    const accuracy = this.#basePoints;
    const grade = accuracy >= 85 ? 'perfect' : accuracy >= 50 ? 'good' : 'miss';
    const multiplier = this.multiplier;
    const points = accuracy * multiplier;
    this.results.push({ index: this.results.length, grade, points, accuracy, multiplier });
    this.#earned += points;
    this.#accuracySum += accuracy;
    if (grade === 'miss') {
      this.streak = 0;
    } else {
      this.hits++;
      this.streak++;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
    }
    this.#weightedSeconds = 0;
    this.#lastWeight = 0;
    this.#sustaining = false;
  }

  /** delta is singer minus target in semitones, folded to the nearest octave if enabled. */
  update(seconds, singerMidi) {
    while (this.notes[this.results.length]?.end <= seconds) {
      this.#finish(this.notes[this.results.length]);
    }
    const index = this.results.length;
    const note = this.notes[index];
    if (!note || seconds < note.start) return { index: -1, feedback: 'idle', delta: null };

    let delta = null;
    if (Number.isFinite(singerMidi)) {
      delta = singerMidi - note.midi;
      if (this.octaveAssist) delta -= 12 * Math.round(delta / 12);
    }
    const feedback = feedbackFor(delta);
    const weight = feedback === 'perfect' ? 1 : feedback === 'good' ? 0.7 : 0;
    const elapsed = seconds - this.#lastTime;
    if (elapsed > 0) {
      // Require two consecutive in-tune samples. Integrate over real playback
      // time so a fast display doesn't have an advantage over a slower one.
      this.#sustaining = elapsed <= MAX_SAMPLE_GAP && weight > 0 && this.#lastWeight > 0;
      if (this.#sustaining) this.#weightedSeconds += elapsed * (this.#lastWeight + weight) / 2;
      this.#lastTime = seconds;
      this.#lastWeight = weight;
    }
    return { index, feedback, delta };
  }
}
