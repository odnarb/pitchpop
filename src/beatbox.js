import { BeatAudio } from './beat-audio.js';
import { BeatDetector } from './beat-detect.js';
import { BeatScorer } from './beat-score.js';
import { award, challenge, difficulties, lessons, section, sequence, voices } from './beat-lessons.js';
import { recordingLibrary } from './takes.js';
import { icon } from './icons.js';

const $ = id => document.getElementById(id);
const two = n => String(n).padStart(2, '0');
const storeKey = 'pitchpop.beatbox.v1';
const names = { kick:'Kick', hat:'Hat', snare:'Snare', unknown:'Unclear' };
const level = xp => 1 + Math.floor(xp / 100);

function loadProgress() {
  try {
    const p = JSON.parse(localStorage.getItem(storeKey));
    if (Number.isSafeInteger(p?.xp) && p.xp >= 0 && p.best && typeof p.best === 'object') return p;
  } catch { /* Session-only progress is fine. */ }
  return { xp: 0, best: {} };
}

function label(button, name, title) {
  icon(button.querySelector('i'), name);
  button.querySelector('span').textContent = title;
}

export function setupBeatbox(getContext, notify) {
  const audio = new BeatAudio(getContext);
  const takes = recordingLibrary(audio, notify);
  const panel = $('beatbox'), app = $('app'), cue = $('beat-cue');
  const meter = $('rec-meter').getContext('2d');
  let lesson = 0, step = 0, difficulty = 0, game = false, current = lessons[0];
  let progress = loadProgress(), bpm = current.bpm, run = null, raf, tiles = [];
  const key = () => game ? 'challenge-' + difficulty : 'lesson-' + lesson;
  const title = () => game ? current.title + ' · ' + difficulties[difficulty].name : current.title;
  const visible = () => !panel.hidden;
  const score = $('live-score').querySelectorAll('b');

  function updateLevel() {
    $('level-name').textContent = 'Level ' + level(progress.xp);
    $('xp').textContent = (progress.xp % 100) + ' / 100 XP';
    $('level').querySelector('b i').style.width = (progress.xp % 100) + '%';
  }

  function setSpeed(n) {
    const min = current.division === 4 ? 46 : 60;
    const max = current.division === 4 ? 80 : current.division === 2 ? 160 : 180;
    bpm = Math.max(min, Math.min(max, n));
    $('bpm').textContent = bpm + ' BPM';
    $('slower').disabled = bpm === min;
    $('faster').disabled = bpm === max;
  }

  function sample(symbol) {
    if (run || !voices[symbol].sound) return;
    audio.start().then(() => audio.hit(voices[symbol].sound, 0)).catch(err => {
      if (err.name !== 'AbortError') notify('This browser could not play the example.');
    });
  }

  function board() {
    const grid = $('pattern');
    grid.replaceChildren();
    tiles = [...current.pattern].map((s, i) => {
      const item = document.createElement('button');
      const v = voices[s];
      const number = Math.floor(i / current.division) % 4 + 1;
      const sub = current.division === 2 ? ['','&'] : ['','e','&','a'];
      const count = sub[i % current.division] || number;
      item.className = 'beat-tile';
      item.dataset.color = v.color;
      item.innerHTML = '<span></span><small></small>';
      item.firstElementChild.textContent = v.label;
      item.lastElementChild.textContent = count;
      item.title = v.name;
      item.ariaLabel = 'Slot ' + (i + 1) + ' · ' + v.name;
      item.disabled = !v.sound;
      item.onclick = () => sample(s);
      grid.append(item);
      return item;
    });
    $('sound-key').replaceChildren();
    for (const symbol of new Set(current.pattern)) {
      const v = voices[symbol];
      const el = document.createElement('button');
      el.innerHTML = '<b></b>' + v.name.replace(/^(K|PF) /, '');
      el.querySelector('b').textContent = v.label;
      el.dataset.color = v.color;
      el.disabled = !v.sound;
      el.onclick = () => sample(symbol);
      $('sound-key').append(el);
    }
  }

  function ready() {
    $('rec-light').hidden = true;
    panel.classList.remove('running', 'freestyling');
    panel.classList.toggle('challenge', game);
    panel.classList.toggle('long-pattern', current.pattern.length > 8);
    app.classList.remove('beat-active');
    $('challenge-button').classList.toggle('selected', game);
    $('challenge-button').setAttribute('aria-pressed', game);
    $('challenge-button').lastChild.textContent = game ? 'Back to training' : 'Beat challenge';
    const best = progress.best[key()] || 0;
    $('lesson-caption').textContent = (game ? '24 hits · ' + difficulties[difficulty].name
      : 'Lesson ' + two(lesson + 1) + ' / ' + lessons.length + '  ·  ' + section(lesson)) + (best ? '  ·  Best ' + best + '%' : '');
    $('technique').textContent = current.title;
    $('lesson-intro').textContent = game
      ? 'Match each sound as it lights up. Score 75% to beat the round.' : current.intro;
    $('walkthrough').hidden = game;
    $('difficulties').hidden = !game;
    [...$('difficulties').children].forEach((b, i) => b.setAttribute('aria-pressed', i === difficulty));
    cue.textContent = game ? 'Match the beat' : 'Practice pattern';
    cue.dataset.tone = '';
    $('live-score').hidden = true;
    $('record').hidden = $('demo').hidden = false;
    label($('record'), 'record', game ? 'Start challenge' : 'Record take');
    label($('demo'), 'play', 'Hear demo');
    label($('next-lesson'), game ? 'shuffle' : 'right', game ? 'Shuffle' : lesson === lessons.length - 1 ? 'Play challenge' : 'Next lesson');
    updateLevel();
    setSpeed(bpm);
    board();
  }

  function stop() {
    cancelAnimationFrame(raf);
    takes.stop();
    audio.stop();
    if (run) {
      run = null;
      ready();
    }
  }

  function select(index) {
    stop();
    if (index !== null) lesson = index;
    game = index === null;
    current = game ? challenge(difficulty) : lessons[lesson];
    bpm = current.bpm;
    ready();
  }

  function openLessons() {
    stop();
    const rows = $('lesson-rows');
    rows.replaceChildren();
    const cleared = lessons.filter((_, i) => progress.best['lesson-' + i] >= 75).length;
    $('progress-summary').textContent = 'Level ' + level(progress.xp) + ' · ' + progress.xp + ' XP · ' + cleared + ' of ' + lessons.length + ' at 75% or higher';
    lessons.forEach((l, i) => {
      if (!i || section(i) !== section(i - 1)) {
        const heading = document.createElement('h3');
        heading.textContent = section(i);
        rows.append(heading);
      }
      const el = document.createElement('button');
      const best = progress.best['lesson-' + i];
      el.classList.toggle('current', !game && lesson === i);
      el.innerHTML = '<small>' + two(i + 1) + '</small><strong></strong><span></span><i></i>';
      el.querySelector('strong').textContent = l.title;
      el.querySelector('span').textContent = best ? best + '%' : l.bpm + ' BPM';
      icon(el.querySelector('i'), best >= 75 ? 'check' : 'right');
      el.onclick = () => { $('lesson-list').close(); select(i); };
      rows.append(el);
    });
    $('lesson-list').showModal();
  }

  function explain(index) {
    audio.stop();
    step = index;
    const [symbol, heading, tip] = current.steps[index];
    const v = voices[symbol];
    $('step-caption').textContent = current.title + ' · ' + (index + 1) + ' / ' + current.steps.length;
    $('guide-title').textContent = heading;
    $('guide-tip').textContent = tip;
    $('step-progress').style.setProperty('--done', (index + 1) / current.steps.length * 100 + '%');
    const play = $('step-sample');
    play.dataset.color = v.color;
    play.querySelector('span').textContent = v.label;
    play.ariaLabel = 'Play ' + v.name;
    play.onclick = () => sample(symbol);
    $('back-step').disabled = !index;
    $('next-step').querySelector('span').textContent = step === current.steps.length - 1 ? 'Try the pattern' : 'Next step';
    if (!$('beat-guide').open) $('beat-guide').showModal();
  }

  function endTake(session) {
    const { free, detector, scorer, chart, rate, data, length, counts, delay } = session;
    for (const e of detector.flush()) judge(session, e);
    // Drop the count-in but keep a small pre-roll for the first attack.
    const begin = free ? 0 : Math.floor(Math.max(0, chart.start - .22 + delay) * rate);
    const samples = data.slice(begin, length);
    const name = title();
    stop();
    if (!samples.length) return notify('No audio arrived. Check the mic and try again.');
    if (free) {
      const known = counts.kick + counts.hat + counts.snare;
      takes.add({
        title: 'Freestyle', heading: 'Freestyle take', samples, rate,
        stats: [['Kicks', counts.kick], ['Hi-hats', counts.hat], ['Snares', counts.snare]],
        tip: known ? 'Heard ' + known + ' drum hits. Listen back for a steady pulse and clear gaps.' :
          'No clear kick, hat or snare detected. Try one short sound at a time.',
        action: 'All takes', next: takes.open, retry: () => start('free'),
      });
      return;
    }
    scorer.finish();
    const awardInfo = award(progress, key(), scorer);
    progress = awardInfo.next;
    try { localStorage.setItem(storeKey, JSON.stringify(progress)); } catch { /* Private browser session. */ }
    ready();
    const won = scorer.accuracy >= 75;
    const reward = awardInfo.xp ? '+' + awardInfo.xp + ' XP' + (awardInfo.levelUp ? ' · Level up! Level ' + level(progress.xp) : '') : '';
    takes.add({
      title: name, bpm, heading: won ? game ? 'Challenge cleared!' : 'Pattern nailed!' : 'Take complete',
      samples, rate, scorer, targets: chart.targets, reward,
      stats: [['Score', scorer.score], ['Accuracy', scorer.accuracy + '%'], ['Hits', scorer.hits + '/' + chart.targets.length], ['Streak', scorer.bestStreak]],
      tip: scorer.tip(), action: game ? 'New challenge' : lesson === lessons.length - 1 ? 'Play challenge' : 'Next lesson',
      next: nextPattern, retry: () => start('record'),
    });
  }

  function showHit(text, tone) {
    cue.dataset.tone = tone;
    cue.textContent = text;
  }

  function mark(session, result) {
    const target = session.chart.targets[result.index];
    const tile = tiles[target.slot];
    tile.dataset.grade = result.grade;
    tile.lastElementChild.textContent = result.points ? '+' + result.points : result.grade === 'miss' ? '–' : '×';
    if (result.grade === 'miss') showHit('Miss · ' + voices[target.symbol].name, 'miss');
    if (result.grade === 'wrong') showHit(names[result.heard] + ' · Try ' + voices[target.symbol].label, 'miss');
    if (result.grade === 'perfect') showHit('Perfect! +100', 'hit');
    if (result.grade === 'good') showHit((result.delta < 0 ? 'Early' : 'Late') + ' · +70', 'hit');
    score[0].textContent = session.scorer.score;
    score[1].textContent = session.scorer.streak;
  }

  function judge(session, event) {
    if (session.free) {
      session.counts[event.sound]++;
      showHit(names[event.sound] + ' detected', 'hit');
      const tile = $('free-' + event.sound);
      if (tile) tile.textContent = session.counts[event.sound];
      return;
    }
    const time = event.time - session.delay;
    if (time < session.chart.start - .19 || time > session.chart.duration) return;
    for (const missed of session.scorer.advance(time)) mark(session, missed);
    const result = session.scorer.hit({ ...event, time });
    if (result) mark(session, result);
    else {
      score[1].textContent = 0;
      showHit('Extra hit', 'miss');
    }
  }

  function capture(session, samples) {
    if (session !== run || !session.detector) return;
    const block = samples.subarray(0, session.data.length - session.length);
    if (block.length) {
      session.data.set(block, session.length);
      session.length += block.length;
      // Plot the actual mic level over the last half-second, including
      // unclassified sounds, so a silent input is visible during a round.
      for (const value of block) session.peak = Math.max(session.peak, Math.abs(value));
      if (session.length >= session.nextBar) {
        meter.globalCompositeOperation = 'copy';
        meter.drawImage(meter.canvas, -8, 0);
        meter.globalCompositeOperation = 'source-over';
        meter.clearRect(124, 0, 8, 54);
        const height = Math.max(2, Math.min(26, Math.sqrt(session.peak) * 42));
        meter.fillStyle = session.peak >= .99 ? '#ff9a52' : '#66ffe3';
        meter.fillRect(124, 27 - height, 5, height * 2);
        session.peak = 0;
        session.nextBar = session.length + session.rate * .03;
      }
      for (const e of session.detector.push(block)) judge(session, e);
      if (!session.free) {
        // Wait for the detector's analysis window before expiring a target.
        const heardThrough = session.length / session.rate - .13 - session.delay;
        for (const miss of session.scorer.advance(heardThrough)) mark(session, miss);
      }
    }
  }

  function animate() {
    const t = audio.time;
    const { free, chart, mic, delay } = run;
    const progress = free ? t / 30 : t < chart.start ? t / chart.start : (t - chart.start) / (chart.duration - chart.start);
    panel.querySelector('.pulse i').style.transform = 'scaleX(' + Math.min(1, progress) + ')';
    if (free) {
      $('record').querySelector('span').textContent = 'Stop · ' + Math.ceil(30 - t) + 's';
    } else if (t < chart.start) {
      const count = Math.ceil((chart.start - t) / chart.pulse);
      cue.textContent = 'Get ready · ' + count;
    } else {
      const slot = Math.floor((t - chart.start) / chart.step);
      if (slot !== run.slot) {
        tiles[run.slot]?.classList.remove('active');
        tiles[slot]?.classList.add('active');
        if (run.slot === -1 && !cue.dataset.tone) cue.textContent = mic ? 'Your turn!' : 'Listen along';
        run.slot = slot;
      }
    }
    if (t >= (free ? 30 : chart.duration + delay + (mic ? .08 : 0))) {
      if (mic) endTake(run);
      else stop();
      return;
    }
    raf = requestAnimationFrame(animate);
  }

  function issue(kind) {
    stop();
    if (kind === 'demo') return notify('Check your audio device and try again.');
    $('beat-retry').onclick = () => { $('beat-error').close(); start(kind); };
    if (!$('beat-error').open) $('beat-error').showModal();
  }

  async function start(kind) {
    stop();
    const mic = kind !== 'demo', free = kind === 'free';
    const chart = sequence(current, bpm, mic ? 4 : 0);
    const delay = mic && !free ? Number($('beat-delay').value) / 1000 : 0;
    const session = run = { mic, free, chart, delay, slot: -1, length: 0, counts: { kick: 0, hat: 0, snare: 0, unknown: 0 } };
    panel.classList.add('running');
    app.classList.add('beat-active');
    panel.classList.toggle('freestyling', free);
    $('demo').hidden = mic;
    $('record').hidden = !mic;
    label(mic ? $('record') : $('demo'), 'stop', mic ? 'Cancel' : 'Stop demo');
    cue.textContent = mic ? 'Waiting for mic…' : 'Loading…';
    if (free) {
      $('pattern').innerHTML = '<div class="free-count"><span><b id="free-kick">0</b>Kicks</span><span><b id="free-hat">0</b>Hi-hats</span><span><b id="free-snare">0</b>Snares</span></div>';
      $('technique').textContent = 'Freestyle';
      $('lesson-caption').textContent = 'Open mic · 30 seconds';
      $('lesson-intro').textContent = 'Make your own beat. Stop at any point to hear it back.';
    }
    try {
      await audio.start({ mic, onData: pcm => capture(session, pcm), onLost: () => issue(kind) });
      if (run !== session) return;
      if (mic) {
        session.rate = audio.sampleRate;
        session.peak = session.nextBar = 0;
        meter.clearRect(0, 0, 132, 54);
        $('rec-light').hidden = false;
        session.data = new Float32Array(Math.ceil((free ? 30 : chart.duration + delay + .08) * session.rate));
        session.detector = new BeatDetector(session.rate);
        session.scorer = new BeatScorer(chart.targets);
      }
      if (!free) {
        const pulses = mic ? 4 + ($('click-track').checked ? Math.ceil(chart.slots.length / current.division) : 0) : 0;
        for (let i = 0; i < pulses; i++) audio.hit('click', i * chart.pulse, i < 4 ? .75 : .36);
        if (!mic) for (const target of chart.targets) audio.hit(target.sound, target.time);
        $('live-score').hidden = !mic;
        score[0].textContent = score[1].textContent = 0;
      } else cue.textContent = 'Recording…';
      animate();
    } catch (err) {
      if (run === session) issue(kind);
    }
  }

  function nextPattern() {
    select(game || lesson === lessons.length - 1 ? null : lesson + 1);
  }

  $('level').onclick = $('lessons-button').onclick = openLessons;
  $('challenge-button').onclick = () => select(game ? lesson : null);
  $('next-lesson').onclick = nextPattern;
  $('walkthrough').onclick = () => explain(0);
  $('back-step').onclick = () => explain(step - 1);
  $('next-step').onclick = () => {
    if (step < current.steps.length - 1) explain(step + 1);
    else { $('beat-guide').close(); $('demo').focus(); }
  };
  $('beat-guide').addEventListener('close', () => { if (!run) audio.stop(); });
  $('beat-settings').onclick = () => { stop(); $('beat-options').showModal(); };
  $('my-takes').onclick = () => { stop(); takes.open(); };
  $('freestyle').onclick = () => { $('takes').close(); start('free'); };
  $('slower').onclick = () => setSpeed(bpm - 5);
  $('faster').onclick = () => setSpeed(bpm + 5);
  $('beat-volume').oninput = () => audio.setVolume($('beat-volume').value / 100);
  $('beat-delay').oninput = () => { $('delay-text').textContent = $('beat-delay').value + ' ms'; };
  $('demo').onclick = () => run ? stop() : start('demo');
  $('record').onclick = () => {
    if (!run) start('record');
    else if (run.free && run.detector && run.length) endTake(run);
    else stop();
  };
  for (const [i, item] of difficulties.entries()) {
    const button = document.createElement('button');
    button.textContent = item.name;
    button.onclick = () => { difficulty = i; select(null); };
    $('difficulties').append(button);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  window.addEventListener('pagehide', stop);
  document.addEventListener('keydown', e => {
    if (!visible() || e.repeat || document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') stop();
    if (e.code === 'Space' && !e.target.closest('button,input')) {
      e.preventDefault();
      $('record').click();
    }
  });
  $('beat-volume').oninput();
  ready();
  return { stop };
}
