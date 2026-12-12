// Optional browser checks. Run with Playwright installed and the local server running.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const url = process.env.APP_URL || 'http://127.0.0.1:5173/';
const output = process.env.PREVIEW_DIR;
const errors = [];

function wave(frequencies) {
  const rate = 16000, samples = rate * frequencies.length / 2;
  const bytes = Buffer.alloc(44 + samples * 2);
  bytes.write('RIFF');
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(rate, 24);
  bytes.writeUInt32LE(rate * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36);
  bytes.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) {
    const hz = frequencies[Math.floor(i * 2 / rate)];
    bytes.writeInt16LE(Math.round(Math.sin(2 * Math.PI * hz * i / rate) * 13000), 44 + i * 2);
  }
  return bytes;
}

// Feed the browser a real MediaStream carrying the tune, with gentle vibrato.
// This exercises the audio analyser and scorer without using a physical mic.
async function mockMic() {
  const { songs } = await import('/src/songs.js');
  window.micContexts = [];
  navigator.mediaDevices.getUserMedia = async () => {
    const ac = new AudioContext();
    await ac.resume();
    const output = ac.createMediaStreamDestination();
    const tone = ac.createOscillator();
    const vibrato = ac.createOscillator();
    const amount = ac.createGain();
    amount.gain.value = 18;
    vibrato.frequency.value = 4;
    vibrato.connect(amount).connect(tone.detune);
    const gain = ac.createGain();
    tone.connect(gain).connect(output);
    const start = ac.currentTime;
    gain.gain.value = 0;
    for (const note of songs[0].notes) {
      tone.frequency.setValueAtTime(440 * 2 ** ((note.midi - 69) / 12), start + note.start);
      gain.gain.setValueAtTime(.15, start + note.start);
      gain.gain.setValueAtTime(0, start + note.end + .035);
    }
    tone.start();
    vibrato.start();
    window.micContexts.push({ ac, stream: output.stream });
    return output.stream;
  };
}

async function inspect(page) {
  page.setDefaultTimeout(6500);
  page.on('pageerror', err => errors.push(err.message));
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.textContent('#title'), 'Neon Skies');
}

async function shot(page, id) {
  if (!output) return;
  await page.waitForTimeout(260);
  await page.screenshot({ path: output + '/' + id + '.png' });
}

async function checkMenus(browser) {
  const p = await browser.newPage({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await inspect(p);
  await shot(p, 'home');
  await p.click('nav [data-open="library"]');
  await shot(p, 'library');
  await p.click('#tracks button:nth-child(2)');
  assert.equal(await p.textContent('#title'), 'Sunday Honey');
  await p.click('nav [data-open="settings"]');
  await p.click('#assist');
  assert.equal(await p.isChecked('#assist'), false);
  await p.click('#settings [data-close]');
  await p.click('#mute');
  assert.equal(await p.inputValue('#volume'), '0');
  await p.click('#mute');
  assert.equal(await p.inputValue('#volume'), '80');
  await p.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Test denial', 'NotAllowedError'); };
  });
  await p.click('#sing');
  await p.waitForSelector('#mic-error[open]');
  await p.click('#listen-instead');
  await p.waitForFunction(() => document.querySelector('#elapsed').textContent === '0:01');
  await p.click('#sing');
  assert.equal(await p.getAttribute('#app', 'data-phase'), 'paused');
  await p.click('#sing');
  await p.waitForSelector('#app[data-phase=playing]');
  await p.click('#stop');
  assert.equal(await p.textContent('#elapsed'), '0:00');

  await p.click('nav [data-open="upload"]');
  await shot(p, 'upload');
  const setAudio = frequencies => p.setInputFiles('#audio-file', {
    name: 'My recording.wav', mimeType: 'audio/wav', buffer: wave(frequencies),
  });
  await setAudio([0, 0]);
  await p.click('#import-form [type=submit]');
  await p.waitForFunction(() => document.querySelector('#upload-error').textContent.includes('No clear notes'));
  await setAudio([220, 330, 440, 330]);
  await p.setInputFiles('#lrc', { name: 'Test.lrc', mimeType: 'text/plain', buffer: Buffer.from('[00:00.00]Test one\n[00:01.00]Two three') });
  await p.waitForFunction(() => document.querySelector('#lyrics-input').value.startsWith('['));
  await p.click('#import-form [type=submit]');
  await p.waitForSelector('#upload', { state: 'hidden' });
  assert.equal(await p.textContent('#words'), 'Test one');
  assert.equal(await p.textContent('#title'), 'My recording');
  assert.match(await p.textContent('#toast'), /4 notes/);
  await p.click('#listen');
  await p.waitForFunction(() => document.querySelector('#words').textContent === 'Two three');
  await p.waitForSelector('#app[data-phase=ready]');
  console.log('Menus, Listen mode, mic denial, pause, silent file, upload and timed lyrics passed');
  await p.close();
}

async function checkSong(browser) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await inspect(p);
  await shot(p, 'desktop');
  await p.evaluate(mockMic);
  await p.click('#sing');
  await p.waitForFunction(() => Number(document.querySelector('#streak').textContent) >= 2);
  await shot(p, 'desktop-singing');
  await p.setViewportSize({ width: 402, height: 874 });
  await p.waitForFunction(() => Number(document.querySelector('#streak').textContent) >= 6, null, {timeout:10000});
  await shot(p, 'singing');
  assert.notEqual(await p.textContent('#score'), '0');
  assert.notEqual(await p.textContent('#multiplier'), '1×');
  await p.waitForSelector('#results[open]', { timeout: 41000 });
  console.log('Full song', await p.textContent('#result-score'), await p.textContent('#breakdown'));
  const accuracy = parseInt(await p.textContent('#breakdown b'));
  assert(accuracy > 68, 'Expected at least 69% with a synthetic singer');
  assert(await p.evaluate(() => window.micContexts.every(({stream}) => stream.getAudioTracks()[0].readyState === 'ended')));
  await shot(p, 'results');
  await p.click('#again');
  await p.waitForSelector('#app[data-phase=playing]');
  await p.click('#sing');
  await p.waitForSelector('#app[data-phase=paused]');
  assert(await p.evaluate(() => window.micContexts.every(({stream}) => stream.getAudioTracks()[0].readyState === 'ended')));
  await p.click('#stop');
  await p.close();
  console.log('Sustained pitch, streaks, scoring, results, replay and mic release passed');
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  try {
    await Promise.all([checkMenus(browser), checkSong(browser)]);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e, errors); process.exitCode = 1; });
