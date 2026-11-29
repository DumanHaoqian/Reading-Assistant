// node tests/reader-perch.cjs [entry URL], with Playwright and optional CHROME_PATH.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { before, after, test } = require('node:test');
const { chromium } = require('playwright');

const entry = new URL(process.argv[2] || pathToFileURL(path.resolve(__dirname, '../index.html')));
entry.searchParams.set('sample', 'su-yang');
let browser;
before(async () => { browser = await chromium.launch({ executablePath: process.env.CHROME_PATH }); });
after(async () => { await browser?.close(); });

async function open(page) {
  await page.locator('#open-reader').click();
  await page.locator('.ks-reader[open] .ks-pet-button').waitFor();
  await page.waitForFunction(() => document.querySelector('.ks-counter').textContent.length);
}

async function drag(page, x, y) {
  const box = await page.locator('.ks-pet-button').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 8 });
  await page.mouse.up();
}

async function assertClear(page) {
  const collision = await page.evaluate(() => {
    const rect = node => node.getBoundingClientRect();
    const box = selector => rect(document.querySelector(selector));
    const overlaps = (a, b) => b.width && b.height && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const pet = box('.ks-pet-button');
    const items = document.querySelectorAll('.ks-leaf .ks-body, .ks-turn, .ks-contents-toggle, .ks-tools, .ks-counter, .ks-progress-slider, .ks-font, .ks-modes');
    const covered = [...items].find(el => overlaps(pet, rect(el)));
    if (covered) return covered.className;
    for (const group of ['.ks-modes', '.ks-font']) {
      for (const element of ['.ks-counter', '.ks-progress-slider']) {
        if (overlaps(box(group), box(element))) return group + ' overlaps ' + element;
      }
    }
    if (pet.left < 0 || pet.right > innerWidth || pet.top < 0 || pet.bottom > innerHeight) return 'pet outside viewport';
    return null;
  });
  assert.equal(collision, null);
}

test('dragging to either cover catches, sits and persists; dragging away releases it', async () => {
  const page = await browser.newPage({ viewport: { width: 1512, height: 944 } });
  try {
    await page.goto(entry.href);
    await open(page);
    for (const side of ['right', 'left']) {
      // Begin from a free position so the destination uses the currently visible cover.
      const paper = await page.locator('.ks-volume').boundingBox();
      await drag(page, side === 'left' ? paper.x : paper.x + paper.width, paper.y + paper.height * .7);
      const host = page.locator('.ks-pet[data-perched="' + side + '"]');
      await host.waitFor();
      assert.equal(await host.getAttribute('data-settling'), 'true');
      assert.equal(await host.locator('.ks-perch-grasp').evaluate(el => getComputedStyle(el).animationName), 'ks-seat-grasp');
      await page.waitForFunction(() => !document.querySelector('.ks-pet').hasAttribute('data-settling'));
      assert.equal(await host.locator('.ks-perch-legs').evaluate(el => getComputedStyle(el).display), 'inline');
      await assertClear(page);
      await page.reload();
      await open(page);
      assert.equal(await host.count(), 1);
      assert.equal(await page.locator('#open-reader').getAttribute('data-perched'), null);
      await page.locator('.ks-next').click();
      const center = await page.locator('.ks-volume').boundingBox();
      await drag(page, center.x + center.width / 2, center.y + center.height / 2);
      assert.equal(await page.locator('.ks-pet').getAttribute('data-perched'), null);
      assert.equal(await page.locator('.ks-perch-legs').evaluate(el => getComputedStyle(el).display), 'none');
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('kanshan.pet.position.reader')).perch), undefined);
    }
  } finally { await page.close(); }
});

test('300% mirrored pet can sit and return to its dock by keyboard across portrait and landscape', async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' });
  try {
    await page.addInitScript(() => {
      localStorage.setItem('kanshan.pet.size', '300');
      localStorage.setItem('kanshan.pet.mirrored', 'true');
      localStorage.setItem('kanshan.pet.outfit', 'vest');
    });
    await page.goto(entry.href);
    await open(page);
    const button = page.locator('.ks-pet-button');
    await button.press('Enter');
    await page.getByRole('button', {name: '坐到书边'}).press('Enter');
    assert.equal(await page.locator('.ks-pet').getAttribute('data-settling'), null);
    await page.locator('.ks-follow').click();
    for (const [width, height] of [[320, 568], [740, 390], [568, 320], [1366, 768]]) {
      await page.setViewportSize({width, height});
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await assertClear(page);
      assert.equal(await page.locator('.ks-pet-sprite').last().evaluate(el => getComputedStyle(el).transform.split('(')[1].split(',')[0]), '-1');
    }
    await button.press('Enter');
    await page.getByRole('button', {name: '离开书边'}).press('Enter');
    assert.equal(await page.locator('.ks-reader').getAttribute('data-perch-side'), null);
    assert.equal(await page.locator('.ks-pet').getAttribute('data-positioned'), null);
    assert.equal(await page.evaluate(() => localStorage.getItem('kanshan.pet.position.reader')), null);
    assert.equal(await page.locator('.ks-pet').evaluate(el => getComputedStyle(el).position), 'absolute');
    assert.equal(await page.locator('html').getAttribute('data-ks-outfit'), 'vest');
  } finally { await page.close(); }
});
