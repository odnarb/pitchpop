import { detectPitch } from './pitch.js';
import { noteName } from './scoring.js';

// Mixed recordings have more competing peaks than a solo voice on the mic.
const fileThresholds = { minConfidence: 0.58, minRms: 0.0006, peakRatio: 0.8 };

/**
 * Estimate a single melody from a decoded file. Centered voices benefit from
 * averaging the stereo channels, but a loud accompaniment can win the pitch
 * estimate. A vocal stem or an unaccompanied recording works best.
 */
export async function analyzeAudio(audioBuffer, onProgress = () => {}, signal) {
  const { sampleRate, length, numberOfChannels } = audioBuffer;
  const left = audioBuffer.getChannelData(0);
  const right = numberOfChannels > 1 ? audioBuffer.getChannelData(1) : left;
  const stride = Math.max(1, Math.round(sampleRate / 9000));
  const rate = sampleRate / stride;
  const hop = Math.round(rate * 0.02);
  const frame = new Float32Array(hop * 2);
  const pitches = [];

  // Keep just one overlapping window of mono samples. Roll off low bass
  // and bright transients before estimating the dominant periodic signal.
  const bass = 1 - Math.exp(-2 * Math.PI * 165 / rate);
  const treble = 1 - Math.exp(-2 * Math.PI * 1900 / rate);
  let low = 0, lowerMid = 0, mid = 0;
  let nextYield = performance.now() + 10;
  signal?.throwIfAborted();
  onProgress(0);
  for (let offset = 0; offset < length; offset += hop * stride) {
    frame.copyWithin(0, hop);
    for (let i = offset === 0 ? 0 : hop; i < frame.length; i++) {
      const start = offset + i * stride;
      let sum = 0;
      for (let j = start; j < start + stride && j < length; j++) sum += left[j] + right[j];
      const sample = sum / (2 * stride);
      low += bass * (sample - low);
      lowerMid += bass * (sample - low - lowerMid);
      mid += treble * (sample - low - lowerMid - mid);
      frame[i] = mid;
    }
    pitches.push(detectPitch(frame, rate, fileThresholds));
    if (performance.now() >= nextYield) {
      onProgress(offset / length);
      await new Promise(resolve => setTimeout(resolve, 0));
      nextYield = performance.now() + 10;
    }
    signal?.throwIfAborted();
  }
  const notes = segment(pitches, hop / rate, length / sampleRate);
  onProgress(1);
  return notes;
}

function segment(pitches, step, duration) {
  // Use a percentile to keep a single loud click from raising the noise floor.
  const levels = pitches.filter(Boolean).map(p => p.rms).sort((a, b) => a - b);
  const gate = (levels[Math.floor(levels.length * 0.9)] ?? 0) * 0.035;
  const values = pitches.map(p => p && p.rms >= gate ? p.midi : null);
  const runs = [];
  for (let i = 0; i < values.length; i++) {
    let pitch = values[i];
    const left = values[i - 1], right = values[i + 1];
    if (left != null && right != null) {
      // Median filter to reject one-frame jumps and bridge tiny dropouts.
      if (pitch != null) pitch = Math.max(Math.min(left, right), Math.min(pitch, Math.max(left, right)));
      else if (Math.abs(left - right) < 0.5) pitch = (left + right) / 2;
    }
    if (pitch == null) continue;
    const start = i * step, end = Math.min((i + 1) * step, duration);
    const prev = runs.at(-1);
    // Hysteresis keeps modest vibrato inside a single sustained target.
    if (prev && start - prev.end < 0.05 && Math.abs(pitch - prev.midi) < 0.7) {
      prev.end = end;
    } else {
      runs.push({ start, end, midi: Math.round(pitch) });
    }
  }
  const notes = [];
  for (const run of runs) {
    if (run.end - run.start < 0.075) continue;
    const prev = notes.at(-1);
    if (prev?.midi === run.midi && run.start - prev.end < 0.085) prev.end = run.end;
    else notes.push(run);
  }
  return notes;
}

function phrases(words) {
  const lines = [];
  let width = 0;
  for (const word of words) {
    let line = lines.at(-1);
    if (!line || line.words.length === 6 || width + word.text.length > 30 || word.start - line.end > 0.75) {
      line = { start: word.start, end: word.end, words: [] };
      lines.push(line);
      width = 0;
    }
    line.words.push(word);
    line.end = word.end;
    width += word.text.length + 1;
  }
  return lines;
}

// Prefer real note onsets to evenly spaced words. If there are more words
// than notes, subdivide each held note without placing words in long rests.
function timeWords(tokens, notes, start, end) {
  const times = tokens.map((_, i) => {
    if (!i) return start;
    if (!notes.length) return start + (end - start) * i / tokens.length;
    const position = i * notes.length / tokens.length;
    const index = Math.floor(position);
    const note = notes[index];
    if (notes.length >= tokens.length) return note.start;
    const onset = Math.max(note.start, start);
    return onset + (position - index) * (Math.min(end, note.end) - onset);
  });
  return tokens.map((text, i) => ({ text, start: times[i], end: times[i + 1] ?? end }));
}

const stamp = /\[(\d+):(\d{1,2}(?:[.:]\d+)?)\]/g;

/** Return display lines with word timings. LRC line times take precedence.
 * Plain text spacing is approximate. Without words, display the target notes.
 */
export function alignLyrics(text, notes, duration) {
  const fallback = () => phrases(notes.map(({ start, end, midi }) => ({ text: noteName(midi), start, end })));
  if (!text?.trim()) return fallback();
  const offset = Number(text.match(/\[offset:\s*([+-]?\d+)\]/i)?.[1] ?? 0) / 1000;
  const timed = [], plain = [];
  for (const row of text.split(/\r?\n/)) {
    const tokens = row.replace(stamp, '').replace(/\[[^\]]*\]|<\d+:\d+(?:\.\d+)?>/g, '').trim().match(/\S+/g) ?? [];
    if (tokens.length) plain.push(tokens);
    for (const [, minutes, seconds] of row.matchAll(stamp)) {
      const start = Number(minutes) * 60 + Number(seconds.replace(':', '.')) - offset;
      if (start < duration) timed.push({ start: Math.max(0, start), tokens });
    }
  }
  if (timed.length) {
    timed.sort((a, b) => a.start - b.start);
    let cursor = 0;
    const lines = [];
    for (let i = 0; i < timed.length; i++) {
      const { start, tokens } = timed[i];
      const end = timed[i + 1]?.start ?? duration;
      if (!tokens.length || end <= start) continue;
      while (cursor < notes.length && notes[cursor].end <= start) cursor++;
      let to = cursor;
      while (to < notes.length && notes[to].start < end) to++;
      lines.push(...phrases(timeWords(tokens, notes.slice(cursor, to), start, end)));
    }
    return lines.length ? lines : fallback();
  }
  if (!plain.length) return fallback();
  const words = timeWords(plain.flat(), notes, notes[0]?.start ?? 0, notes.at(-1)?.end ?? duration);
  let from = 0;
  return plain.flatMap(row => {
    const line = phrases(words.slice(from, from + row.length));
    from += row.length;
    return line;
  });
}
