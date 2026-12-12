// Verify that the mode targets stay under the user's finger as the tools change.
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');

async function check(browser) {
  const page = await browser.newPage({ isMobile: true, hasTouch: true });
  page.setDefaultTimeout(4000);
  await page.goto(process.env.APP_URL || pathToFileURL('dist/PitchPop.html').href);
  await page.evaluate(() => document.fonts.ready);
  const layout = () => page.evaluate(() => {
    const rect = selector => {
      const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
      return [x, y, width, height];
    };
    return ['.modes', '#sing-mode', '#beat-mode', 'header'].map(rect);
  });
  for (const [width, height] of [
    [320, 568], [360, 640], [390, 733], [430, 932], [570, 840], [768, 1024],
    [568, 320], [844, 390], [1051, 681], [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    const before = await layout();
    assert(before[0][2] > 0 && before[0][1] > 0);
    await page.tap('#beat-mode');
    await page.waitForSelector('#beat-mode[aria-pressed="true"]');
    assert.deepEqual(await layout(), before, 'Shift on Beatbox at width ' + width);
    assert.equal(await page.isVisible('header nav'), false);
    await page.locator('#beatbox').evaluate(el => { el.scrollTop = el.scrollHeight; });
    await page.tap('#beat-mode');
    assert.deepEqual(await layout(), before, 'Shift on repeat tap at width ' + width);
    await page.tap('#sing-mode');
    await page.waitForSelector('#sing-mode[aria-pressed="true"]');
    assert.deepEqual(await layout(), before, 'Shift on Sing at width ' + width);
    assert.equal(await page.isVisible('#beat-tools'), false);
  }
  await page.goBack();
  await page.waitForSelector('#beat-mode[aria-pressed="true"]');
  await page.goForward();
  await page.waitForSelector('#sing-mode[aria-pressed="true"]');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.tap('#beat-mode');
  assert.equal(await page.locator('.modes').evaluate(el =>
    getComputedStyle(el, '::before').transitionDuration), '0s');
  console.log('Mode positions, repeat taps, browser navigation and reduced motion passed.');
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  try { await check(browser); }
  finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
