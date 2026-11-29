const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { after, before, test } = require('node:test');
const { chromium } = require('playwright');

const entry = new URL(process.argv[2] || pathToFileURL(path.resolve(__dirname, '../index.html')));
entry.searchParams.set('sample', 'su-yang');
entry.searchParams.set('reader', '1');
let browser;
before(async () => { browser = await chromium.launch({ executablePath: process.env.CHROME_PATH }); });
after(async () => { await browser?.close(); });

const phase = (page, name) => page.locator('.ks-pet .ks-fox[data-break-phase="' + name + '"]');
const heart = page => phase(page, 'nuzzle').locator('.ks-break-heart');
const highlight = (page, name) => page.evaluate(key =>
  Array.from(CSS.highlights.get(key) || [], range => range.toString()).join(''), name);

async function takeBreak(page) {
  await page.locator('.ks-pet-button').click();
  await page.getByRole('button', { name: '歇一会儿', exact: true }).click();
}
async function rubHead(page, host = '.ks-pet-button') {
  const box = await page.locator(host + ' .ks-pet-sprite').boundingBox();
  for (const x of [.38, .68, .38, .68]) {
    await page.mouse.move(box.x + box.width * x, box.y + box.height * .32, { steps: 3 });
  }
}

test('both awake pets show affection and play the dressed nuzzle through its return pose', async () => {
  const page = await browser.newPage({reducedMotion:'no-preference'});
  try {
    await page.addInitScript(() =>
      localStorage.setItem('kanshan.pet.skin', JSON.stringify({hat:'bucket',top:'cardigan',accessories:[]})));
    await page.goto(entry.href);
    await page.locator('.ks-pet-button .ks-fox[data-book-open]').waitFor();
    for (const host of ['.ks-pet-button', '#open-reader']) {
      if (host === '#open-reader') {
        await page.locator('.ks-exit').click();
        await rubHead(page, host);
      } else {
        await page.locator(host).click();
        await page.locator('.ks-pet-panel').getByRole('button', {name:'摸摸头',exact:true}).click();
      }
      const pet = page.locator(host);
      const feedback = pet.locator('.ks-nuzzle-heart');
      await feedback.waitFor({timeout:3000});
      await page.waitForFunction(selector => {
        const sprite = document.querySelector(selector + ' .ks-fox');
        const heart = getComputedStyle(sprite.querySelector('.ks-nuzzle-heart'));
        const eye = getComputedStyle(sprite.querySelector('.ks-fox-expression'));
        return Number(heart.opacity) > .4 && eye.transform !== 'none' && new DOMMatrix(eye.transform).d < .9;
      }, host, {timeout:2000});
      // A pose flag alone can be set even when the pet stays idle or stops
      // before the return motion. Check the actual artwork and clothing tiles.
      await page.waitForFunction(selector => {
        const sprite = document.querySelector(selector + ' .ks-fox[data-clip="sway"]');
        if (!sprite || Number(sprite.dataset.frame) < 48) return false;
        const body = sprite.querySelector('.ks-fox-image');
        return ['bucket','cardigan'].every(id => {
          const item = sprite.querySelector('[data-skin-item="' + id + '"]');
          return item?.getAttribute('href').endsWith('-sway.webp') &&
            ['x','y'].every(attr => body.getAttribute(attr) === item.getAttribute(attr));
        });
      }, host, {timeout:5000});
      await pet.locator('.ks-fox[data-clip="idle"]').waitFor();
      await feedback.waitFor({state:'hidden'});
      if (host === '.ks-pet-button') await pet.locator('.ks-fox[data-book-open]').waitFor();
    }
  } finally { await page.close(); }
});

test('rest toolbar and pet menu both respond without consuming the bookmark or restarting reminders', async () => {
  const page = await browser.newPage();
  try {
    await page.clock.install();
    await page.goto(entry.href);
    await page.locator('.ks-follow').click();
    await page.locator('.ks-sentence-next').click();
    const original = await highlight(page, 'ks-follow-sentence');
    assert.ok(original.trim());
    await page.locator('.ks-pet-button').click();
    await page.locator('.ks-pet-reminders').click();
    await page.locator('.ks-pet-break').click();
    await page.locator('.ks-rest-nuzzle').click();
    await heart(page).waitFor();
    await phase(page, 'nap').waitFor();
    await page.locator('.ks-pet-button').click();
    await page.locator('.ks-pet-panel').getByRole('button', { name: '摸摸头', exact: true }).click();
    await heart(page).waitFor();
    await phase(page, 'nap').waitFor();
    await page.clock.fastForward(600000);
    assert.ok(await page.locator('.ks-pet-bubble').isHidden());
    await page.locator('.ks-pet-continue').click();
    assert.equal(await highlight(page, 'ks-bookmark-return'), original);
  } finally { await page.close(); }
});

test('stroking the sleeping pet responds and a game or returning to the book interrupts the response', async () => {
  const page = await browser.newPage();
  try {
    await page.goto(entry.href);
    await takeBreak(page);
    await phase(page, 'nap').waitFor();
    await rubHead(page);
    await heart(page).waitFor();
    await page.locator('.ks-pet-play-ball').click();
    await phase(page, 'ball').waitFor();
    assert.ok(await page.locator('.ks-rest-nuzzle').isDisabled());
    assert.ok(await heart(page).isHidden());
    await phase(page, 'nap').waitFor();
    await page.locator('.ks-rest-nuzzle').click();
    await heart(page).waitFor();
    await page.locator('.ks-pet-continue').click();
    await page.locator('.ks-pet .ks-fox:not([data-break-phase])[data-book-open]').waitFor();
    assert.ok(await page.locator('.ks-rest-actions').isHidden());
    assert.ok(await heart(page).isHidden());
  } finally { await page.close(); }
});

for (const setting of ['system reduced motion', 'pet quiet mode']) {
  test(setting + ' shows static affection while reading and during a break', async () => {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      reducedMotion: setting === 'system reduced motion' ? 'reduce' : 'no-preference',
    });
    try {
      await page.goto(entry.href);
      if (setting === 'pet quiet mode') {
        await page.locator('.ks-pet-button').click();
        await page.locator('.ks-pet-quiet').click();
      }
      if (await page.locator('.ks-pet-panel').isHidden()) await page.locator('.ks-pet-button').click();
      await page.locator('.ks-pet-panel').getByRole('button', {name:'摸摸头',exact:true}).click();
      const readingHeart = page.locator('.ks-pet-button .ks-nuzzle-heart');
      await readingHeart.waitFor({timeout:2000});
      assert.ok(await page.locator('.ks-pet-button .ks-fox-book').isVisible());
      assert.equal(await readingHeart.evaluate(el => getComputedStyle(el).animationName), 'none');
      await readingHeart.waitFor({state:'hidden'});
      await takeBreak(page);
      await phase(page, 'nap').waitFor();
      await rubHead(page);
      await heart(page).waitFor();
      const scene = phase(page, 'nuzzle').locator('.ks-break-scene');
      assert.equal(await scene.evaluate(el => getComputedStyle(el).animationName), 'none');
      await phase(page, 'nap').waitFor();
      assert.ok(await page.locator('.ks-pet-continue').isVisible());
      await page.locator('.ks-pet-continue').click();
      await page.locator('.ks-exit').click();
      await rubHead(page, '#open-reader');
      const articleHeart = page.locator('#open-reader .ks-nuzzle-heart');
      await articleHeart.waitFor({timeout:2000});
      assert.equal(await articleHeart.evaluate(el => getComputedStyle(el).animationName), 'none');
    } finally { await page.close(); }
  });
}
