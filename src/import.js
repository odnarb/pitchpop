import { alignLyrics, analyzeAudio } from './analysis.js';

const $ = id => document.getElementById(id);

export function setupImport(audio, onSelect) {
  const form = $('import-form');
  const submit = form.querySelector('button[type=submit]');
  const drop = $('choose-file');
  const lyrics = $('lyrics-input');
  const status = $('analysis-state');
  const progress = status.querySelector('progress');
  let file, job;

  function error(message) { $('upload-error').textContent = message; }
  function busy(state) {
    drop.disabled = lyrics.disabled = $('add-lrc').disabled = state;
    submit.disabled = state || !file;
    status.hidden = !state;
  }

  function choose(next) {
    if (job || !next) return;
    file = null;
    error('');
    if (next.size > 64 * 1024 * 1024) error('Choose a smaller recording (up to 64 MB).');
    else if (next.size === 0) error('This file is empty.');
    else file = next;
    $('filename').textContent = file?.name ?? 'Choose audio or drop it here';
    busy(false);
  }

  drop.onclick = () => $('audio-file').click();
  $('audio-file').onchange = e => choose(e.target.files[0]);
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => {
    e.preventDefault();
    drop.classList.remove('over');
    choose(e.dataTransfer.files[0]);
  };
  $('add-lrc').onclick = () => $('lrc').click();
  $('lrc').onchange = async e => {
    const textFile = e.target.files[0];
    if (!textFile) return;
    if (textFile.size > 120000) return error('Choose a smaller lyrics file.');
    try {
      const text = await textFile.text();
      if (text.length > lyrics.maxLength) return error('Lyrics must be under 30,000 characters.');
      lyrics.value = text;
      error('');
    } catch {
      error('Could not read this file. Try pasting the lyrics instead.');
    }
  };

  $('upload').addEventListener('close', () => {
    job?.abort();
    job = file = null;
    form.reset();
    error('');
    $('filename').textContent = 'Choose audio or drop it here';
    busy(false);
  });

  form.onsubmit = async event => {
    event.preventDefault();
    if (!file || job) return;
    job = new AbortController();
    const { signal } = job;
    const title = file.name.replace(/\.[^.]+$/, '') || 'My song';
    busy(true);
    error('');
    progress.value = 0;
    status.querySelector('small').textContent = 'Opening audio…';
    try {
      const context = audio.context();
      const bytes = await file.arrayBuffer();
      signal.throwIfAborted();
      const buffer = await context.decodeAudioData(bytes);
      signal.throwIfAborted();
      if (buffer.duration > 360) return error('Choose a song or clip up to six minutes long.');
      const raw = await analyzeAudio(buffer, fraction => {
        progress.value = fraction;
        status.querySelector('small').textContent = 'Finding notes… ' + Math.round(fraction * 100) + '%';
      }, signal);
      signal.throwIfAborted();
      if (!raw.length) return error('No clear notes found. Try a vocal recording or a solo instrument.');
      const lines = alignLyrics(lyrics.value, raw, buffer.duration);
      // The original audio and LRC timestamps share a short count-in.
      const leadIn = 2;
      const shift = item => ({ ...item, start: item.start + leadIn, end: item.end + leadIn });
      const song = {
        id: 'upload', title, artist: 'My upload', genre: raw.length + (raw.length === 1 ? ' note' : ' notes'),
        notes: raw.map(shift), buffer, leadIn, duration: buffer.duration + leadIn,
        lines: lines.map(line => ({ ...shift(line), words: line.words.map(shift) })),
      };
      $('upload').close();
      onSelect(song);
    } catch (err) {
      if (!signal.aborted) error('This recording could not be decoded. Try an MP3 or WAV file.');
    } finally {
      if (!signal.aborted) {
        busy(false);
        job = null;
      }
    }
  };
}
