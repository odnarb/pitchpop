import { noteName } from './scoring.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const whiteKeys = [0, 2, 4, 5, 7, 9, 11];
const byId = id => document.getElementById(id);

// A diatonic staff with accidentals between lines.
function position(midi) {
  const octave = Math.floor(midi / 12);
  const chroma = midi - octave * 12;
  const key = whiteKeys.findLastIndex(k => k <= chroma);
  return octave * 7 + key + (chroma - whiteKeys[key]) / ((whiteKeys[key + 1] ?? 12) - whiteKeys[key]);
}

function spark(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x + r * .08, y - r * .08, x + r * .85, y);
  ctx.quadraticCurveTo(x + r * .08, y + r * .08, x, y + r);
  ctx.quadraticCurveTo(x - r * .08, y + r * .08, x - r * .85, y);
  ctx.quadraticCurveTo(x - r * .08, y - r * .08, x, y - r);
  ctx.fill();
}

function disk(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function notePill(ctx, x, y, w, h, color, highlight) {
  if (w <= 0) return;
  const top = y - h / 2;
  const grad = ctx.createLinearGradient(0, top, 0, top + h);
  grad.addColorStop(0, highlight);
  grad.addColorStop(.33, color);
  grad.addColorStop(1, color);
  ctx.fillStyle = grad;
  ctx.shadowColor = color;
  ctx.shadowBlur = h * .8;
  ctx.beginPath();
  ctx.roundRect(x, top, w, h, h / 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = highlight;
  ctx.lineWidth = 1;
  ctx.stroke();
}

export class Stage {
  canvas = byId('lane');
  ctx = this.canvas.getContext('2d');
  trace = [];
  showLabels = true;

  constructor() {
    new ResizeObserver(() => {
      const { clientWidth: w, clientHeight: h } = this.canvas;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.w = w;
      this.h = h;
      if (this.last) this.draw(...this.last);
    }).observe(this.canvas);
  }

  reset(song) {
    this.song = song;
    this.line = null;
    this.trace = [];
    this.burst = null;
    this.center = null;
    // Preview the opening phrase at rest, with a short illustrative pitch trace.
    const cue = song.notes[Math.min(1, song.notes.length - 1)];
    this.preview = Math.min(cue.start + .51, (cue.start + cue.end) / 2 + .13);
    this.preview = Math.min(this.preview, cue.end - .01);
    const pitch = song.notes.map(n => position(n.midi));
    this.min = Math.floor(Math.min(...pitch));
    this.max = Math.ceil(Math.max(...pitch));
  }

  lyrics(t, ready) {
    const lines = this.song.lines;
    const index = Math.max(0, lines.findLastIndex(line => line.start - .12 <= t));
    const line = lines[index];
    if (this.line !== line) {
      this.line = line;
      const wordBox = byId('words');
      wordBox.replaceChildren();
      this.spans = line.words.map(({ text }, i) => {
        const span = document.createElement('span');
        span.textContent = text;
        if (i) wordBox.append(' ');
        wordBox.append(span);
        return span;
      });
      const len = wordBox.textContent.length;
      wordBox.style.fontSize = len > 28 ? '.7em' : len > 21 ? '.84em' : '';
      byId('next').textContent = lines[index + 1]?.words.map(w => w.text).join(' ') ?? '';
    }
    line.words.forEach((word, i) => {
      const pct = ready ? (word.start <= t ? 100 : 0) : clamp((t - word.start) / (word.end - word.start) * 100, 0, 100);
      const span = this.spans[i];
      if (span.pct === pct) return;
      span.style.setProperty('--fill', pct + '%');
      span.classList.toggle('lit', pct === 100);
      span.pct = pct;
    });
  }

  sample(t, pitch, response, result, octaveAssist) {
    const note = this.song.notes[response.index];
    let midi = response.delta === null ? pitch : note.midi + response.delta;
    if (!note && pitch != null && octaveAssist) {
      // Keep the trail in the singer's displayed octave across short rests.
      const reference = this.trace.at(-1)?.midi ?? this.song.notes.find(n => n.start > t)?.midi;
      if (reference != null) midi -= 12 * Math.round((pitch - reference) / 12);
    }
    this.trace.push({ t, midi });
    while (this.trace.length && this.trace[0].t < t - 6) this.trace.shift();
    if (result && result.grade !== 'miss') {
      this.burst = { t, points: result.points, perfect: result.grade === 'perfect' };
    }
  }

  draw(seconds, mode, response, scorer) {
    this.last = [seconds, mode, response, scorer];
    const ready = mode === 'ready', listening = mode === 'listen';
    const t = ready ? this.preview : seconds;
    this.lyrics(t, ready);
    const { w, h, ctx, song } = this;
    if (!w || !h) return;
    const compact = w <= 680;
    const x0 = compact ? Math.max(96, w * .27) : w * .282;
    const left = this.showLabels ? (compact ? 42 : clamp(w * .052, 54, 108)) : 0;
    const speed = compact ? w / 4.8 : w / 9.15;
    const xOf = s => x0 + speed * (s - t);
    const start = t - x0 / speed, end = t + (w - x0) / speed;
    const notes = song.notes;
    const first = notes.findIndex(n => n.end >= start);
    const shown = [];
    for (let i = first; i >= 0 && i < notes.length && notes[i].start <= end; i++) shown.push(i);
    const near = shown.find(i => notes[i].end >= t) ?? shown.at(-1) ?? notes.length - 1;
    const current = notes[near];
    const active = current.start <= t && current.end >= t;
    // Keep the scale stable for simple scores. For very wide uploads follow
    // the local register instead of squeezing a whole piano into one view.
    const span = clamp(this.max - this.min, 5, 12);
    const middle = (this.max + this.min) / 2;
    const target = this.max - this.min > 12 ? Math.round(position(current.midi)) : middle;
    this.center = this.center == null || ready ? target : this.center + (target - this.center) * .11;
    const step = (h * .76) / span;
    const yOf = m => h / 2 - (position(m) - this.center) * step;
    const yKey = k => h / 2 - (k - this.center) * step;
    const height = clamp(step * .44, 9, compact ? 16 : 21);
    const pointerRadius = compact ? 8 : 10;
    const lastPitch = this.trace.at(-1)?.midi;
    const pitch = lastPitch ?? current.midi;
    const y0 = clamp(yOf(pitch), 10, h - 10);
    const match = ['perfect', 'good'].includes(response?.feedback);
    const illuminated = ready || listening || match;

    ctx.clearRect(0, 0, w, h);
    const wash = ctx.createLinearGradient(0, 0, 0, h);
    wash.addColorStop(0, 'rgba(10,7,35,0)');
    wash.addColorStop(.17, 'rgba(10,7,35,.32)');
    wash.addColorStop(.83, 'rgba(10,7,35,.37)');
    wash.addColorStop(1, 'rgba(10,7,35,0)');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, w, h);

    ctx.font = '600 ' + (compact ? 12 : 15) + 'px Outfit, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 1;
    const spacing = Math.max(1, Math.ceil(19 / step));
    for (let key = Math.ceil(this.center - span / 2); key <= this.center + span / 2; key++) {
      const y = Math.round(yKey(key)) + .5;
      const focus = Math.round(position(current.midi)) === key && active;
      const m = Math.floor(key / 7) * 12 + whiteKeys[key % 7];
      ctx.strokeStyle = focus ? '#edcbff60' : '#e7dcff36';
      ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(w, y); ctx.stroke();
      if (this.showLabels && key % spacing === 0) {
        ctx.fillStyle = focus ? '#ffffff' : '#d5cce7';
        ctx.fillText(noteName(m), left - (compact ? 9 : 17), y);
      }
    }
    if (song.bpm) {
      const beat = 60 / song.bpm;
      ctx.setLineDash([3, 6]);
      for (let i = Math.ceil(start / beat); i * beat < end; i++) {
        const x = xOf(i * beat);
        if (x <= left) continue;
        ctx.strokeStyle = i % 4 ? '#f6ebff1b' : '#f6ebff45';
        ctx.beginPath(); ctx.moveTo(x, h * .07); ctx.lineTo(x, h * .93); ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    ctx.save();
    ctx.beginPath(); ctx.rect(left, 0, w - left, h); ctx.clip();
    for (const i of shown) {
      const n = notes[i], x = xOf(n.start);
      const width = Math.max(3, xOf(n.end) - x);
      const y = yOf(n.midi);
      if (x + width < left || y < 0 || y > h) continue;
      const done = n.end <= t;
      const hit = ready || listening || (scorer?.results[i] && scorer.results[i].grade !== 'miss');
      if (!done) {
        notePill(ctx, x, y, width, height, '#ff50ad', '#ffb9e4');
      } else {
        ctx.globalAlpha = hit ? .52 : .33;
        notePill(ctx, x, y, width, height, hit ? '#2ee4ce' : '#998ab6', hit ? '#aaffa8' : '#cbbcdf');
        ctx.globalAlpha = 1;
      }
      if (!done && n.start <= t && illuminated) {
        notePill(ctx, x, y, x0 - x, height, '#43f2d8', '#dcfff8');
      }
    }
    // The playhead beam stays fixed while the chart moves.
    const beam = ctx.createLinearGradient(0, 0, 0, h);
    beam.addColorStop(0, '#9bfff500');
    beam.addColorStop(.13, '#b7fff4df');
    beam.addColorStop(.5, '#faffff');
    beam.addColorStop(.87, '#b7fff4df');
    beam.addColorStop(1, '#9bfff500');
    ctx.shadowColor = '#59ffed'; ctx.shadowBlur = 14;
    ctx.fillStyle = beam;
    ctx.fillRect(x0 - 1.5, 0, 3, h);
    ctx.shadowBlur = 0;

    const path = new Path2D();
    if (ready || listening) {
      // Trace the last few guide notes in Listen mode.
      let index = 0, prev = null;
      for (let x = left; x < x0 + 2; x += 2) {
        const s = t + (x - x0) / speed;
        while (index < shown.length - 1 && notes[shown[index + 1]].start <= s) index++;
        const n = notes[shown[index] ?? near];
        if (!ready && (s < n.start || s > n.end)) { prev = null; continue; }
        const dest = yOf(n.midi);
        const eased = prev == null ? dest : prev + (dest - prev) * .28;
        const wobble = Math.sin(x / 13) * 3.5 + Math.sin(x / 6) * 1.6;
        if (prev == null) path.moveTo(x, eased + wobble);
        else path.lineTo(x, eased + wobble);
        prev = eased;
      }
    } else {
      let prev = null;
      for (const sample of this.trace) {
        const x = xOf(sample.t);
        if (x < left - 10 || sample.midi == null) { prev = null; continue; }
        const y = clamp(yOf(sample.midi), 8, h - 8);
        if (prev == null || Math.abs(y - prev) > h * .56) path.moveTo(x, y);
        else path.lineTo(x, y);
        prev = y;
      }
    }
    const trail = ctx.createLinearGradient(left, 0, x0, 0);
    trail.addColorStop(0, '#40e9d300'); trail.addColorStop(.29, '#4affdc'); trail.addColorStop(1, '#bdfff3');
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.shadowColor = '#3cffdc'; ctx.shadowBlur = 13;
    ctx.strokeStyle = trail; ctx.lineWidth = 4; ctx.stroke(path);
    ctx.shadowBlur = 0;

    if (!ready && !listening && lastPitch == null) {
      // A hollow target indicates where to begin. Never imply a detected
      // pitch while the singer is silent.
      ctx.strokeStyle = '#fffb'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x0, y0, pointerRadius + 5, 0, 2 * Math.PI); ctx.stroke();
      ctx.restore();
      return;
    }
    const halo = ctx.createRadialGradient(x0, y0, 0, x0, y0, 48);
    halo.addColorStop(0, '#e0fffacf'); halo.addColorStop(.36, '#3cffd96b'); halo.addColorStop(1, '#42ffda00');
    ctx.fillStyle = halo; disk(ctx, x0, y0, 48);
    ctx.strokeStyle = '#93fff4'; ctx.lineWidth = 2;
    ctx.fillStyle = '#5affd452'; disk(ctx, x0, y0, pointerRadius + 7); ctx.stroke();
    ctx.fillStyle = '#fff'; disk(ctx, x0, y0, pointerRadius);
    if (illuminated) {
      ctx.fillStyle = '#f6fffc';
      for (const [dx,dy,r] of [[-27,-19,5], [21,22,3], [18,-24,3], [-20,27,3], [-39,9,3]]) {
        spark(ctx, x0 + dx, y0 + dy, r);
      }
    }
    if (this.burst && !reduced.matches && t - this.burst.t < .62) {
      const p = (t - this.burst.t) / .62;
      ctx.globalAlpha = 1 - p;
      ctx.fillStyle = '#aeffec';
      for (let i = 0; i < 11; i++) {
        const r = (34 + i % 3 * 12) * Math.sqrt(p);
        spark(ctx, x0 + Math.cos(i * 2.4) * r, y0 + Math.sin(i * 2.4) * r, 4);
      }
    }
    ctx.restore();
  }
}
