// Browser integration checks for the hosted game and the standalone build.
// Feed a real Web Audio MediaStream to the capture pipeline without opening a mic.
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');

const url = process.env.APP_URL || pathToFileURL('dist/PitchPop.html').href;
const errors = [];

async function installMic() {
  const map = document.querySelector('script[type="importmap"]');
  const { beatSample } = await import(map ? JSON.parse(map.textContent).imports['pitchpop/beat-audio.js'] : '/src/beat-audio.js');
  const inputs = [];
  window.micReleased = () => inputs.every(s => s.getTracks().every(t => t.readyState === 'ended'));
  window.testMode = 'deny';
  navigator.mediaDevices.getUserMedia = async () => {
    if (window.testMode === 'deny') throw new DOMException('Denied for test', 'NotAllowedError');
    const ctx = new AudioContext();
    await ctx.resume();
    const streamNode = ctx.createMediaStreamDestination();
    inputs.push(streamNode.stream);
    const bpm = parseInt(document.querySelector('#bpm').textContent);
    const pulse = 60 / bpm;
    const notes = [...document.querySelectorAll('.beat-tile span')].map(s => s.textContent);
    const sounds = { B:'kick', K:'k', T:'hat', PF:'snare', Tss:'open' };
    const freestyle = window.testMode === 'free';
    const pattern = freestyle ? ['B', 'T', 'PF'] : notes;
    const step = freestyle ? .21 : window.testMode === 'fast' ? pulse / 2 : pulse;
    const start = ctx.currentTime + .075 + (freestyle ? .15 : 4 * pulse);
    pattern.forEach((name, i) => {
      if (!sounds[name] || window.testMode === 'silence') return;
      const data = beatSample(window.testMode === 'wrong' ? 'kick' : sounds[name], ctx.sampleRate);
      const node = ctx.createBufferSource();
      node.buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
      node.buffer.copyToChannel(data, 0);
      node.connect(streamNode);
      node.start(start + step * i);
    });
    window.testContexts ??= [];
    window.testContexts.push(ctx);
    return streamNode.stream;
  };
}

async function run(browser) {
  const p = await browser.newPage({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  p.setDefaultTimeout(6000);
  p.on('pageerror', e => errors.push(e.message.slice(0, 200)));
  const click = selector => p.click(selector);
  const testMode = mode => p.evaluate(m => { window.testMode = m; }, mode);
  const shot = async file => {
    if (!process.env.PREVIEW_DIR) return;
    await p.waitForTimeout(270);
    await p.screenshot({ path: process.env.PREVIEW_DIR + '/' + file + '.png' });
  };
  const results = async () => {
    await p.waitForSelector('#beat-results[open]', { timeout:15000 });
    assert(await p.evaluate(() => window.micReleased()));
    console.log(await p.innerText('#take-stats'));
  };
  await p.goto(url);
  await p.evaluate(() => document.fonts.ready);
  await p.evaluate(installMic);
  assert.equal(await p.evaluate(() => [...document.querySelectorAll('[id]')].length === new Set([...document.querySelectorAll('[id]')].map(e => e.id)).size), true);
  await click('#beat-mode');
  await p.waitForSelector('#beatbox:not([hidden])');
  await shot('beat-home');
  await click('#walkthrough');
  await shot('beat-tutorial');
  await click('#step-sample');
  await click('#next-step');
  await click('#back-step');
  await click('#next-step');
  await click('#next-step');
  await click('#next-step');
  await click('#demo');
  await p.waitForSelector('.beat-tile.active');
  await click('#demo');
  await click('#record');
  await p.waitForSelector('#beat-error[open]');
  await testMode('match');
  await click('#beat-retry');
  await p.waitForSelector('.beat-tile[data-grade=perfect], .beat-tile[data-grade=good]');
  await shot('beat-record');
  await results();
  assert(parseInt(await p.textContent('#take-stats b')) >= 560);
  await shot('beat-results');
  await click('#take-grid button');
  assert.match(await p.textContent('#beat-advice'), /Hit 1/);
  await click('#take-play');
  await p.waitForSelector('#take-play[aria-label="Stop replay"]');
  await click('#take-play');
  const [download] = await Promise.all([p.waitForEvent('download'), click('#save-take')]);
  assert.match(download.suggestedFilename(), /\.wav$/);
  const audio = require('node:fs').readFileSync(await download.path());
  assert.equal(audio.subarray(0,4).toString(), 'RIFF');
  assert.equal(audio.length, audio.readUInt32LE(4) + 8);
  assert(audio.length > 100000);
  assert(audio.subarray(44).some(n => n > 0));
  await click('#continue-beat');
  assert.equal(await p.textContent('#technique'), 'Kick drum');
  await click('#lessons-button');
  assert.equal(await p.locator('#lesson-rows button').count(), 15);
  await click('#lesson-rows button:nth-of-type(14)');
  await click('#slower');
  assert.equal(await p.textContent('#bpm'), '143 BPM');
  await click('#challenge-button');
  await click('#difficulties button:last-child');
  await shot('beat-challenge');
  assert.equal(await p.locator('.beat-tile').count(), 24);
  await testMode('fast');
  await click('#record');
  await results();
  assert(parseInt(await p.textContent('#take-stats b')) >= 1440);
  assert.equal(await p.textContent('#level-name'), 'Level 2');
  await click('#beat-results [data-close]');
  await click('#my-takes');
  await testMode('free');
  await click('#freestyle');
  await p.waitForFunction(() => document.querySelector('#free-snare')?.textContent === '1');
  await click('#record');
  await results();
  assert.deepEqual(await p.locator('#take-stats b').allTextContents(), ['1','1','1']);
  await click('#continue-beat');
  assert.equal(await p.locator('.take-row').count(), 3);
  await click('.take-row button[aria-label="Remove recording"]');
  assert.equal(await p.locator('.take-row').count(), 2);
  await click('.take-row button:first-child');
  await click('#continue-beat');
  await click('#takes [data-close]');
  await click('#record');
  await p.waitForFunction(() => document.querySelector('#beat-cue').textContent.includes('Get ready'));
  await click('#sing-mode');
  await p.waitForSelector('main:not([hidden])');
  assert(await p.evaluate(() => window.micReleased()));
  await click('#listen');
  await p.waitForFunction(() => document.querySelector('#elapsed').textContent === '0:01');
  await click('#beat-mode');
  await p.waitForSelector('#app.beating[data-phase=paused]');
  await p.reload();
  await p.waitForSelector('#level-name');
  assert.equal(await p.textContent('#level-name'), 'Level 2');
  await click('#my-takes');
  assert.equal(await p.locator('.take-row').count(), 0);
  await click('#takes [data-close]');
  await p.evaluate(installMic);
  await click('#lessons-button');
  await click('#lesson-rows button:nth-of-type(3)');
  for (const mode of ['wrong', 'silence']) {
    await testMode(mode);
    await click('#record');
    await results();
    assert.equal(await p.textContent('#take-stats b'), '0');
    assert.equal(await p.locator('#take-grid [data-grade=' + (mode === 'wrong' ? 'wrong' : 'miss') + ']').count(), 8);
    assert.equal(await p.textContent('#reward'), '');
    await click('#beat-results [data-close]');
  }
  assert.deepEqual(errors, []);
  console.log('Beatbox walkthrough, real capture graph, challenge, level, replay, WAV, freestyle, cleanup and mode switch passed.');
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  try { await run(browser); }
  finally { await browser.close(); }
})().catch(e => {
  console.error(e.message.slice(0, 1000), e.stack.split('\n').filter(l => l.includes('at run')), errors);
  process.exitCode = 1;
});
