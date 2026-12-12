import { icon } from './icons.js';
import { songs } from './songs.js';
import { AudioEngine } from './audio.js';
import { Scorer, noteName } from './scoring.js';
import { Stage } from './stage.js';
import { setupImport } from './import.js';
import { setupBeatbox } from './beatbox.js';

const $ = id => document.getElementById(id);
const audio = new AudioEngine();
const stage = new Stage();
const format = n => n.toLocaleString('en-US');
const covers = {
  'neon-skies': './assets/neon-skies.webp',
  'afterglow': './assets/afterglow.webp',
  'sunday-honey': './assets/sunday-honey.webp',
  'upload': './assets/stage.webp',
};
const artwork = song => covers[song.id];
const clock = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const text = (el, str) => { if (el.textContent !== str) el.textContent = str; };

let song, upload, scorer, frame, phase, mode, toastTimer, lastVolume = 80;
const meter = [6, 12, 19, 12, 24, 15, 9, 15, 6].map(h => {
  const bar = document.createElement('i');
  bar.style.setProperty('--h', h + 'px');
  $('meter').append(bar);
  return bar;
});

function notify(message) {
  clearTimeout(toastTimer);
  text($('toast'), message);
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4200);
}

function feedback(message = '', tone = '') {
  const el = $('feedback');
  text(el, message);
  if (el.dataset.tone !== tone) el.dataset.tone = tone;
}

function renderStats() {
  text($('score'), format(scorer.score));
  text($('streak'), String(scorer.streak));
  text($('multiplier').firstElementChild, scorer.multiplier + '×');
  const charge = scorer.multiplier === 4 ? 100 : (scorer.streak % 5) * 20;
  $('multiplier').style.setProperty('--charge', charge + '%');
}

function updateProgress(t) {
  const progress = 100 * t / song.duration;
  text($('elapsed'), clock(t));
  $('progress').firstElementChild.style.width = progress + '%';
  $('progress').setAttribute('aria-valuenow', Math.round(progress));
}

function setPhase(next) {
  phase = next;
  $('app').dataset.phase = phase;
  const ready = phase === 'ready';
  const singing = phase === 'playing' && mode === 'sing';
  const [name, label] = {
    ready: ['mic', 'Start singing'], playing: ['pause', 'Pause'],
    paused: ['play', 'Resume'], starting: ['close', 'Cancel'],
  }[phase];
  icon($('sing').querySelector('i'), name);
  text($('sing').querySelector('span'), label);
  $('listen').hidden = !ready;
  $('restart').hidden = $('stop').hidden = ready || phase === 'starting';
  const state = phase === 'starting' ? (mode === 'sing' ? 'Allow mic' : 'Loading…')
    : singing ? 'Mic on' : phase === 'playing' ? 'Listening' : 'Mic off';
  text($('mic-state'), state);
  icon($('mic-state').previousElementSibling, mode === 'listen' ? 'headphones' : 'mic');
  text($('pitch-label'), mode === 'listen' ? 'Guide pitch' : 'Your pitch');
  $('mic-state').parentNode.classList.toggle('active', singing);
  if (!singing) for (const bar of meter) bar.style.transform = '';
}

function reset(nextSong = song) {
  cancelAnimationFrame(frame);
  audio.stop();
  song = nextSong;
  mode = 'ready';
  scorer = new Scorer(song.notes, { octaveAssist: $('assist').checked });
  $('cover').src = artwork(song);
  text($('title'), song.title);
  text($('artist'), song.artist);
  text($('duration'), clock(Math.round(song.duration)));
  $('toast').hidden = true;
  setPhase('ready');
  renderStats();
  updateProgress(0);
  feedback();
  stage.reset(song);
  stage.draw(0, mode);
}

function showLibrary() {
  const tracks = $('tracks');
  tracks.replaceChildren();
  const library = upload ? [upload, ...songs] : songs;
  for (const track of library) {
    const button = document.createElement('button');
    button.className = 'song';
    button.innerHTML = '<img alt=""><span class="track"><strong></strong><span></span></span><time></time>';
    button.querySelector('img').src = artwork(track);
    text(button.querySelector('strong'), track.title);
    text(button.querySelector('.track span'), track.artist + ' · ' + track.genre);
    text(button.querySelector('time'), clock(Math.round(track.duration)));
    if (track === song) {
      button.classList.add('selected');
      button.setAttribute('aria-current', 'true');
      const check = document.createElement('i');
      icon(check, 'check');
      button.append(check);
    }
    button.onclick = () => {
      $('library').close();
      if (song !== track) reset(track);
    };
    tracks.append(button);
  }
}

function showDialog(id) {
  pause();
  document.querySelector('dialog[open]')?.close();
  if (id === 'library') showLibrary();
  $(id).showModal();
}
document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => showDialog(b.dataset.open));
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
document.querySelectorAll('dialog').forEach(dialog => {
  dialog.onclick = e => {
    if (e.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) dialog.close();
  };
});

function practiceTip(results) {
  if (!results.score) return 'No notes matched. Check the mic input and try humming the first note.';
  if (results.accuracy >= 90) return 'You nailed it! Try turning down the melody guide.';
  // Suggest a specific phrase to practice, including where it appears if
  // the same lyric occurs more than once.
  let index = 0, focus, lowest = 100;
  for (const line of song.lines) {
    let earned = 0, count = 0;
    while (index < song.notes.length && song.notes[index].start < line.end) {
      if (song.notes[index].start >= line.start) {
        earned += results.results[index].accuracy;
        count++;
      }
      index++;
    }
    if (count && earned / count < lowest) {
      lowest = earned / count;
      focus = line;
    }
  }
  if (!focus) return 'Try humming along with the guide before adding the words.';
  const phrase = focus.words.map(w => w.text).join(' ').slice(0, 60);
  return 'Practice “' + phrase + '” at ' + clock(focus.start) + '. Hum the melody first, then sing along.';
}

function finish() {
  const results = mode === 'sing' ? scorer : null;
  const tip = results && practiceTip(results);
  reset();
  if (!results) {
    notify('Ready to sing? Match your voice to the pink notes.');
    return;
  }
  let best = 0;
  if (!song.buffer) {
    const key = 'pitchpop.best.' + song.id;
    try {
      best = Number(localStorage.getItem(key)) || 0;
      if (results.score > best) localStorage.setItem(key, results.score);
    } catch { /* Playing also works with storage disabled. */ }
  }
  $('result-cover').src = artwork(song);
  text($('result-song'), song.title);
  text($('result-score'), format(results.score));
  text($('result-best'), song.buffer ? 'Points' : results.score > best ? 'New personal best!' : 'Best score · ' + format(best));
  const metrics = [results.accuracy + '%', results.hits + '/' + song.notes.length, results.bestStreak];
  $('breakdown').querySelectorAll('b').forEach((el, i) => text(el, String(metrics[i])));
  text($('result-tip'), tip);
  showDialog('results');
}

function performanceHint(t, response) {
  const until = song.notes[0].start - t;
  if (until > 0) {
    const count = until <= 3 ? ' · ' + Math.ceil(until) : '';
    return feedback('Start on ' + noteName(song.notes[0].midi) + count, 'cue');
  }
  if (mode === 'listen') return feedback();
  if (response.feedback === 'higher') return feedback('↑ Sing higher', 'adjust');
  if (response.feedback === 'lower') return feedback('↓ Sing lower', 'adjust');
  const burst = stage.burst;
  if (burst && t - burst.t < .55) {
    return feedback((burst.perfect ? 'Perfect!  +' : 'Nice!  +') + burst.points);
  }
  if (response.feedback === 'perfect') feedback('Perfect!');
  else if (response.feedback === 'good') feedback('Good!');
  else if (response.index !== -1) feedback('Sing ' + noteName(song.notes[response.index].midi), 'cue');
  else feedback();
}

function tick() {
  const t = audio.time;
  const live = mode === 'sing';
  let response;
  if (live) {
    const detected = audio.pitch();
    const before = scorer.results.length;
    response = scorer.update(t, detected?.midi ?? null);
    const hit = scorer.results.length > before ? scorer.results.at(-1) : null;
    stage.sample(t, detected?.midi ?? null, response, hit, scorer.octaveAssist);
    renderStats();
    const level = Math.min(1.1, (detected?.rms ?? 0) * 18);
    meter.forEach((bar, i) => {
      const scale = .25 + level * (.85 + .25 * Math.sin(t * 20 + i));
      bar.style.transform = 'scaleY(' + scale.toFixed(2) + ')';
    });
  }
  updateProgress(t);
  stage.draw(t, mode, response, scorer);
  performanceHint(t, response);
  if (t >= song.duration) finish();
  else frame = requestAnimationFrame(tick);
}

function micIssue(reason) {
  const message = {
    SecurityError: 'Open PitchPop over HTTPS or on localhost to use the microphone.',
    NotFoundError: 'Connect a microphone, then try again.',
    NotReadableError: 'Check your input device and close other apps that may be using your mic.',
    NotAllowedError: window.PitchPopAndroid ? androidMicHelp
      : 'Allow microphone access in the site settings, then try again. You can also listen without a mic.',
    NotSupportedError: 'Try a browser with microphone support, such as a recent version of Safari or Chrome.',
  }[reason] ?? 'Check the microphone selected in your browser and try again.';
  text($('mic-message'), message);
  showDialog('mic-error');
}

async function start(kind, resume = false) {
  if (!resume) reset();
  const offset = resume ? audio.time : 0;
  mode = kind;
  setPhase('starting');
  feedback(kind === 'sing' ? 'Waiting for mic…' : 'Loading…', 'cue');
  try {
    await audio.start(song, offset, kind === 'sing');
  } catch (err) {
    if (err.name === 'AbortError' && phase !== 'starting') return;
    if (resume) { setPhase('paused'); feedback('Paused', 'cue'); }
    else reset();
    if (kind === 'sing') micIssue(err.name);
    else notify('Playback failed. Check your audio output or try another browser.');
    return;
  }
  setPhase('playing');
  tick();
}

function pause() {
  if (phase === 'starting') { reset(); return; }
  if (phase !== 'playing') return;
  cancelAnimationFrame(frame);
  audio.stop();
  setPhase('paused');
  feedback('Paused', 'cue');
}

function toggle() {
  if (phase === 'playing') pause();
  else if (phase === 'starting') reset();
  else if (phase === 'paused') start(mode, true);
  else start('sing');
}

audio.onMicLost = () => { pause(); micIssue('NotFoundError'); };
$('sing').onclick = toggle;
$('listen').onclick = () => start('listen');
$('stop').onclick = () => reset();
$('restart').onclick = () => start(mode);
$('retry').onclick = () => { $('mic-error').close(); toggle(); };
$('listen-instead').onclick = () => { $('mic-error').close(); start('listen'); };
$('again').onclick = () => { $('results').close(); start('sing'); };
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
window.addEventListener('pagehide', pause);
document.addEventListener('keydown', e => {
  if (!$('beatbox').hidden) return;
  if (document.querySelector('dialog[open]') || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.code === 'Space' && !e.target.closest('button,input')) {
    e.preventDefault();
    toggle();
  } else if (e.key === 'Escape') pause();
});

function mix(source) {
  if (source === $('master')) $('volume').value = source.value;
  const volume = Number($('volume').value);
  if (volume) lastVolume = volume;
  $('master').value = volume;
  $('volume').style.setProperty('--level', volume + '%');
  icon($('mute').firstElementChild, volume ? 'volume' : 'muted');
  $('mute').ariaLabel = $('mute').title = volume ? 'Mute audio' : 'Unmute audio';
  audio.mix(volume / 100, $('backing').value / 100, $('guide').value / 100);
}
for (const id of ['volume', 'master', 'backing', 'guide']) $(id).oninput = e => mix(e.target);
$('mute').onclick = () => {
  $('volume').value = Number($('volume').value) ? 0 : lastVolume;
  mix();
};
$('assist').onchange = e => { scorer.octaveAssist = e.target.checked; };
$('labels').onchange = e => {
  stage.showLabels = e.target.checked;
  stage.draw(...stage.last);
};

setupImport(audio, track => {
  upload = track;
  reset(upload);
  notify(track.genre + ' detected. Tap Listen to check the melody.');
});

mix();
reset(songs[0]);
const beats = setupBeatbox(() => audio.context(), notify);

const androidMicHelp = 'Allow microphone access for PitchPop in Android Settings under Apps → PitchPop → Permissions, then try again.';
if (window.PitchPopAndroid) {
  $('beat-error').querySelector('p').textContent = androidMicHelp;
  window.pitchPopStop = () => { pause(); beats.stop(); };
  window.pitchPopBack = () => {
    const dialog = document.querySelector('dialog[open]');
    if (dialog) dialog.close();
    else if (phase === 'playing' || phase === 'starting' || $('app').classList.contains('beat-active')) {
      window.pitchPopStop();
    } else if (!$('beatbox').hidden) switchMode('#sing');
    else return false;
    return true;
  };
}

function selectMode() {
  const beat = location.hash === '#beatbox';
  if (beat) pause();
  else beats.stop();
  document.querySelector('dialog[open]')?.close();
  $('app').classList.toggle('beating', beat);
  $('beatbox').hidden = $('beat-tools').hidden = !beat;
  for (const el of document.querySelectorAll('#app > main, #app > footer')) el.hidden = beat;
  $('beat-mode').setAttribute('aria-pressed', beat);
  $('sing-mode').setAttribute('aria-pressed', !beat);
  $('toast').hidden = true;
  document.title = beat ? 'PitchPop · Beatbox' : 'PitchPop · Sing along';
}
// A fragment navigation to an existing element can scroll it into view.
// Switch in place, preserving shareable URLs and browser Back.
function switchMode(hash) {
  const active = $('beatbox').hidden ? '#sing' : '#beatbox';
  if (hash === active) return;
  history.pushState(null, '', hash);
  selectMode();
}
$('beat-mode').onclick = () => switchMode('#beatbox');
$('sing-mode').onclick = () => switchMode('#sing');
window.addEventListener('hashchange', selectMode);
selectMode();
document.fonts.ready.then(() => stage.draw(...stage.last));
