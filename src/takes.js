import { icon } from './icons.js';
import { voices } from './beat-lessons.js';

const $ = id => document.getElementById(id);
const labels = { kick: 'kick', hat: 'hi-hat', snare: 'snare', unknown: 'unclear sound' };
const duration = take => take.samples.length / take.rate;

// Export the exact mono recording as 16-bit PCM at the input sample rate.
export function waveFile(samples, rate) {
  const bytes = new ArrayBuffer(samples.length * 2 + 44);
  const view = new DataView(bytes);
  const write = (at, value) => {
    for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i));
  };
  write(0, 'RIFF');
  view.setUint32(4, bytes.byteLength - 8, true);
  write(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, Math.round(sample * 32767), true);
  }
  return new Blob([bytes], { type: 'audio/wav' });
}

function save(take) {
  const file = waveFile(take.samples, take.rate);
  const name = 'PitchPop-' + take.title.replace(/[^a-z0-9]+/gi, '-') + '-' + take.id + '.wav';
  if (window.PitchPopAndroid?.saveWav) {
    const reader = new FileReader();
    reader.onload = () => window.PitchPopAndroid.saveWav(name, reader.result.split(',')[1]);
    reader.readAsDataURL(file);
    return;
  }
  const a = document.createElement('a');
  const url = URL.createObjectURL(file);
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function peaks(samples) {
  const data = new Float32Array(88);
  for (let i = 0; i < samples.length; i++) {
    const bin = Math.floor(i * data.length / samples.length);
    data[bin] = Math.max(data[bin], Math.abs(samples[i]));
  }
  return data;
}

function waveform(take, progress) {
  const canvas = $('beat-wave');
  const ctx = canvas.getContext('2d');
  const data = take.peaks;
  const bar = canvas.width / data.length;
  const gain = 36 / Math.max(.06, ...data);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  data.forEach((peak, i) => {
    const h = 2 + peak * gain;
    ctx.fillStyle = i / data.length < progress ? '#6affe2' : '#ff73b4';
    ctx.fillRect(i * bar, 40 - h, bar * .63, h * 2);
  });
}

function grid({ scorer, targets, tip }) {
  const box = $('take-grid');
  box.replaceChildren();
  $('take-hint').hidden = !scorer;
  $('beat-advice').textContent = tip;
  if (!scorer) return;
  scorer.results.forEach((r, i) => {
    const expected = voices[targets[i].symbol];
    const button = document.createElement('button');
    const offset = Math.round(Math.abs(r.delta) * 1000);
    const timing = offset ? offset + ' ms ' + (r.delta < 0 ? 'early' : 'late') : 'on time';
    const note = r.grade === 'miss' ? 'No hit in the timing window.'
      : 'Heard ' + labels[r.heard] + ', ' + timing + '.';
    const message = 'Hit ' + (i + 1) + ' · ' + expected.name + ' (' + expected.label + '). ' + note;
    button.dataset.grade = r.grade;
    button.title = message;
    button.ariaLabel = message;
    button.textContent = expected.label;
    button.onclick = () => {
      $('beat-advice').textContent = message;
      box.querySelector('.picked')?.classList.remove('picked');
      button.classList.add('picked');
    };
    box.append(button);
  });
}

export function recordingLibrary(audio, notify) {
  let selected, serial = 0, playing = false, raf;
  const history = [];
  const play = $('take-play');
  function stop() {
    if (!playing) return;
    playing = false;
    cancelAnimationFrame(raf);
    audio.stop();
    play.ariaLabel = 'Play recording';
    icon(play.firstElementChild, 'play');
    waveform(selected, 0);
  }
  play.onclick = async () => {
    if (playing) return stop();
    playing = true;
    play.ariaLabel = 'Stop replay';
    icon(play.firstElementChild, 'stop');
    try {
      await audio.start();
      audio.play(selected.samples, selected.rate);
      const update = () => {
        if (!playing) return;
        const portion = audio.time / duration(selected);
        if (portion >= 1) return stop();
        waveform(selected, portion);
        raf = requestAnimationFrame(update);
      };
      update();
    } catch (error) {
      if (error.name === 'AbortError') return;
      stop();
      notify('Could not replay this take. Check audio playback.');
    }
  };
  $('beat-results').addEventListener('close', () => {
    stop();
    selected = null;
    $('continue-beat').onclick = $('try-beat').onclick = null;
  });
  $('save-take').onclick = () => save(selected);

  function show(take, review = false) {
    stop();
    selected = take;
    $('beat-result-title').textContent = review ? 'Take ' + take.id : take.heading;
    $('take-label').textContent = take.title + (take.bpm ? ' · ' + take.bpm + ' BPM' : '');
    $('take-duration').textContent = duration(take).toFixed(1) + 's';
    waveform(take, 0);
    const stats = $('take-stats');
    stats.replaceChildren();
    for (const [label, value] of take.stats) {
      const el = document.createElement('span');
      const n = document.createElement('b');
      n.textContent = value;
      el.append(n, label);
      stats.append(el);
    }
    grid(take);
    $('reward').textContent = take.reward || '';
    $('try-beat').hidden = review;
    $('continue-beat').textContent = review ? 'All takes' : take.action;
    $('continue-beat').onclick = () => {
      stop();
      $('beat-results').close();
      if (review) open();
      else take.next();
    };
    $('try-beat').onclick = () => {
      stop();
      $('beat-results').close();
      take.retry();
    };
    $('beat-results').showModal();
  }

  function rows() {
    const el = $('take-list');
    el.replaceChildren();
    if (!history.length) el.textContent = 'Record a pattern or try a freestyle to hear yourself here.';
    for (const take of history) {
      const row = document.createElement('div');
      row.className = 'take-row';
      row.innerHTML = '<button><i></i><span></span></button><button class="round" title="Download WAV" aria-label="Download WAV"><i></i></button><button class="round" title="Remove recording" aria-label="Remove recording"><i></i></button>';
      row.querySelectorAll('i').forEach((i, n) => icon(i, ['tape', 'download', 'trash'][n]));
      const [review, download, remove] = row.querySelectorAll('button');
      row.querySelector('span').textContent = take.id + ' · ' + take.title + ' · ' + duration(take).toFixed(1) + 's';
      review.onclick = () => { $('takes').close(); show(take, true); };
      download.onclick = () => save(take);
      remove.onclick = () => {
        history.splice(history.indexOf(take), 1);
        rows();
      };
      el.append(row);
    }
  }
  function open() {
    rows();
    $('takes').showModal();
  }

  return {
    add(take) {
      take.id = ++serial;
      take.peaks = peaks(take.samples);
      history.unshift(take);
      if (history.length > 5) history.pop();
      show(take);
    },
    open, stop,
  };
}
