const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {after, before, test} = require('node:test');
const {chromium} = require('playwright');

const entry = new URL(process.argv[2] || pathToFileURL(path.resolve(__dirname, '../index.html')));
entry.searchParams.set('sample', 'su-yang');
entry.searchParams.set('reader', '1');
let browser;
before(async () => {
  browser = await chromium.launch({executablePath: process.env.CHROME_PATH || undefined});
});
after(async () => { await browser?.close(); });

async function takeBreak(page) {
  await page.goto(entry.href);
  await page.locator('.ks-pet-button').click();
  await page.locator('.ks-pet-break').click();
  await page.locator('.ks-fox[data-break-phase="nap"]').waitFor();
  await page.evaluate(() => {
    window.returned = 0;
    window.ballFrames = [];
    document.addEventListener('ks:ball-returned', () => window.returned++);
    const actor = document.querySelector('.ks-break-actor');
    new MutationObserver(() => {
      if (actor.dataset.clip === 'ball') window.ballFrames.push(Number(actor.dataset.frame));
    }).observe(actor, {attributes:true, attributeFilter:['data-frame']});
  });
}

test('a pass finishes once, ignores a second click, and can be interrupted by resuming', async () => {
  const page = await browser.newPage();
  try {
    await takeBreak(page);
    const ball = page.getByRole('button', {name:'接个球',exact:true});
    await ball.click();
    await page.waitForFunction(() => window.ballFrames.some(n => n >= 15));
    assert.equal(await ball.getAttribute('aria-busy'), 'true');
    await ball.click();
    await page.waitForFunction(() => window.returned === 1);
    const seen = await page.evaluate(() => window.ballFrames);
    assert.deepEqual(seen, [...seen].sort((a, b) => a - b), 'no restart after the extra click');
    assert.ok(seen.some(n => n >= 20 && n < 33), 'first dribble');
    assert.ok(seen.some(n => n >= 33 && n < 46), 'second dribble');
    assert.ok(seen.some(n => n >= 54), 'outgoing pass');
    await page.locator('.ks-fox[data-break-phase="nap"]').waitFor();
    assert.equal(await ball.getAttribute('aria-busy'), 'false');

    await ball.click();
    await page.locator('.ks-break-actor[data-clip="ball"]').waitFor();
    await page.getByRole('button',{name:'接着读',exact:true}).click();
    await page.locator('.ks-pet .ks-fox:not([data-break-phase])[data-book-open]').waitFor();
    await page.waitForTimeout(4050);
    assert.equal(await page.evaluate(() => window.returned), 1, 'an interrupted pass emits no late return');
    assert.ok(await ball.isHidden());
  } finally { await page.close(); }
});

test('reduced motion uses one held-ball frame and keeps the selected outfit', async () => {
  const page = await browser.newPage({reducedMotion:'reduce'});
  try {
    await page.addInitScript(() => localStorage.setItem('kanshan.pet.outfit','vest'));
    await takeBreak(page);
    await page.getByRole('button',{name:'接个球',exact:true}).click();
    await page.waitForFunction(() => window.ballFrames.length > 0);
    const actor = page.locator('.ks-break-actor');
    assert.match(await actor.getAttribute('href'), /break-ball-vest\.webp$/);
    await page.waitForFunction(() => window.returned === 1);
    assert.deepEqual(await page.evaluate(() => [...new Set(window.ballFrames)]), [11]);
    await page.locator('.ks-fox[data-break-phase="nap"]').waitFor();
    assert.match(await actor.getAttribute('href'), /break-nap-vest\.webp$/);
  } finally { await page.close(); }
});
