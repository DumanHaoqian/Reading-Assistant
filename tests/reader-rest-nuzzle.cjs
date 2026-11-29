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
async function rubHead(page) {
  const box = await page.locator('.ks-pet-button .ks-pet-sprite').boundingBox();
  for (const x of [.38, .68, .38, .68]) {
    await page.mouse.move(box.x + box.width * x, box.y + box.height * .32, { steps: 3 });
  }
}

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
  test(setting + ' shows a static response during a break', async () => {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      reducedMotion: setting === 'system reduced motion' ? 'reduce' : 'no-preference',
    });
    try {
      await page.goto(entry.href);
      if (setting === 'pet quiet mode') {
        await page.locator('.ks-pet-button').click();
        await page.locator('.ks-pet-quiet').click();
        await page.locator('.ks-pet-break').click();
      } else {
        await takeBreak(page);
      }
      await phase(page, 'nap').waitFor();
      await rubHead(page);
      await heart(page).waitFor();
      const scene = phase(page, 'nuzzle').locator('.ks-break-scene');
      assert.equal(await scene.evaluate(el => getComputedStyle(el).animationName), 'none');
      await phase(page, 'nap').waitFor();
      assert.ok(await page.locator('.ks-pet-continue').isVisible());
    } finally { await page.close(); }
  });
}
