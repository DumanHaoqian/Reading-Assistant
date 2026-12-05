// Run with Node and Playwright: node tests/reader-vinyl.cjs [entry URL]
const assert = require('node:assert/strict');
const path = require('node:path');
const { after, before, test } = require('node:test');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const entry = new URL(process.argv[2] || pathToFileURL(path.resolve(__dirname, '../index.html')));
entry.searchParams.set('sample', 'd-opsd');
let browser;
before(async () => { browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined }); });
after(async () => { await browser?.close(); });

const box = locator => locator.evaluate(el => {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
});
const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const state = page => page.evaluate(() => window.KanshanVinyl.state);
const spin = page => page.evaluate(() => getComputedStyle(document.querySelector('.ks-vinyl')).getPropertyValue('--ks-vinyl-spin'));
const audioRequests = page => page.evaluate(() => performance.getEntriesByType('resource').filter(entry => entry.name.endsWith('.mp3')).length);

test('the deck waits folded under the top bar, loads nothing until played, then spins, cues the arm and pauses', async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  try {
    await page.goto(entry.href);
    const mini = page.getByRole('button', { name: /^伴读唱机/ });
    await mini.waitFor();
    const deck = await box(mini), bar = await box(page.locator('.topbar'));
    assert.ok(deck.top >= bar.bottom && deck.left < 40, 'top-left, below the Zhihu logo and bar');
    assert.equal(await mini.getAttribute('aria-expanded'), 'false');
    assert.equal(await page.locator('.ks-vinyl-panel').isHidden(), true);
    assert.equal(await audioRequests(page), 0, 'no music is downloaded before playing');

    await mini.click();
    const panel = page.getByRole('group', { name: '伴读唱机' });
    await panel.waitFor();
    assert.equal(await page.locator('.ks-vinyl-title').textContent(), '舒缓时光', 'Calmant is the first record');
    assert.match(await page.locator('.ks-vinyl-deck-full .ks-vinyl-label').getAttribute('src'), /covers\/09-Kevin_MacLeod-Calmant\.jpg$/);
    assert.match(await page.locator('.ks-vinyl-summary').textContent(), /默认伴读曲/);
    assert.equal(await page.locator('.ks-vinyl-credit').count(), 0, 'no source and licence line on the deck');
    assert.ok(await page.getByRole('button', { name: '播放' }).evaluate(el => el === document.activeElement));

    const arm = () => page.locator('.ks-vinyl-deck-full .ks-vinyl-arm').evaluate(el => getComputedStyle(el).getPropertyValue('--arm').trim());
    const resting = await arm();
    await page.getByRole('button', { name: '播放' }).click();
    await page.waitForFunction(() => window.KanshanVinyl.state.playing && document.querySelector('.ks-vinyl-elapsed').textContent !== '0:00', null, { timeout: 15000 });
    assert.equal((await state(page)).loaded, '09');
    assert.notEqual(await arm(), resting, 'the tonearm swings onto the record');
    const first = await spin(page);
    await page.waitForTimeout(400);
    assert.notEqual(await spin(page), first, 'the record turns');
    assert.equal(await page.locator('.ks-vinyl').getAttribute('data-playing'), 'true');
    assert.equal(await page.locator('.ks-vinyl-seek').isEnabled(), true);

    await page.getByRole('button', { name: '暂停' }).click();
    await page.waitForFunction(() => !window.KanshanVinyl.state.playing);
    await page.waitForTimeout(2500);
    const stopped = await spin(page);
    await page.waitForTimeout(300);
    assert.equal(await spin(page), stopped, 'the platter coasts to a stop');
  } finally { await page.close(); }
});

test('choosing records, the volume and the folding are remembered after a reload, without playing by itself', async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  try {
    await page.goto(entry.href);
    await page.getByRole('button', { name: /^伴读唱机/ }).click();
    await page.getByRole('button', { name: '下一首' }).click();
    await page.waitForFunction(() => window.KanshanVinyl.state.track === '10');
    assert.equal(await page.locator('.ks-vinyl-title').textContent(), '午后书吧');
    assert.match(await page.locator('.ks-vinyl-summary').textContent(), /运动一下/, 'the summary names the current menu item');
    await page.getByRole('button', { name: '下一首' }).click();
    await page.waitForFunction(() => window.KanshanVinyl.state.track === '01', null, { timeout: 4000 });
    await page.getByRole('button', { name: '上一首' }).click();
    await page.waitForFunction(() => window.KanshanVinyl.state.track === '10', null, { timeout: 4000 });

    await page.getByRole('button', { name: '选曲' }).click();
    const list = page.getByRole('group', { name: '曲目' });
    assert.equal(await list.getByRole('button').count(), 10);
    assert.deepEqual(await list.locator('.ks-vinyl-group').allTextContents(), ['深度专注 · 硬核长文', '人文漫读 & 夜间模式', '轻松扫读 & 陪读小憩']);
    await list.getByRole('button', { name: /月光/ }).click();
    await page.waitForFunction(() => window.KanshanVinyl.state.track === '05' && window.KanshanVinyl.state.playing, null, { timeout: 6000 });
    assert.equal(await list.getByRole('button', { name: /月光/ }).getAttribute('aria-current'), 'true');
    await page.getByRole('button', { name: '暂停' }).click();

    await page.getByRole('slider', { name: '音量' }).fill('30');
    assert.equal(await page.locator('.ks-vinyl-level-text').textContent(), '30%');
    await page.getByRole('button', { name: '静音' }).click();
    assert.equal(await page.locator('.ks-vinyl-level-text').textContent(), '静音');
    await page.getByRole('button', { name: '取消静音' }).click();

    await page.reload();
    await page.locator('.ks-vinyl-panel').waitFor();
    assert.deepEqual(await state(page), { track: '05', playing: false, volume: .3, muted: false, open: true, loaded: null });
    assert.equal(await page.locator('.ks-vinyl-title').textContent(), '月光');
    assert.equal(await page.getByRole('slider', { name: '音量' }).inputValue(), '30');
    await page.getByRole('button', { name: '收起成小唱片' }).click();
    assert.ok(await page.locator('.ks-vinyl-panel').isHidden());
    await page.reload();
    assert.equal((await state(page)).open, false);
  } finally { await page.close(); }
});

test('in the reader the deck moves under the style bar, keeps playing, stays off the text and folds on Escape', async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  try {
    await page.goto(entry.href);
    await page.getByRole('button', { name: /^伴读唱机/ }).click();
    await page.getByRole('button', { name: '播放' }).click();
    await page.waitForFunction(() => window.KanshanVinyl.state.playing);
    await page.keyboard.press('Escape');
    await page.locator('#open-reader').click();
    const reader = page.locator('.ks-reader[open]');
    await reader.locator('.ks-vinyl-mini').waitFor();
    assert.equal((await state(page)).playing, true, 'the music carries on into the reader');
    const mini = await box(reader.locator('.ks-vinyl-mini'));
    assert.ok(mini.top >= (await box(reader.locator('.ks-tools'))).bottom, 'below the reader top bar');
    for (const body of await reader.locator('.ks-leaf:visible .ks-body').all()) {
      assert.ok(!overlaps(mini, await box(body)), 'clear of the reading columns and running heads');
    }
    assert.ok(!overlaps(mini, await box(reader.locator('.ks-prev'))), 'clear of the page-turn button');

    await reader.locator('.ks-vinyl-mini').click();
    await reader.getByRole('button', { name: '暂停' }).waitFor();
    await page.keyboard.press('Escape');
    assert.ok(await reader.locator('.ks-vinyl-panel').isHidden(), 'Escape folds the deck');
    assert.equal(await page.locator('.ks-reader').evaluate(el => el.open), true, 'and leaves the reader open');
    await reader.locator('.ks-vinyl-mini').click();
    await page.mouse.click(900, 400);
    assert.ok(await reader.locator('.ks-vinyl-panel').isHidden(), 'a click on the book folds it too');
    assert.equal((await state(page)).playing, true);
    await reader.locator('[data-action=theme]').click();
    assert.equal(await reader.locator('.ks-vinyl-mini').evaluate(el => getComputedStyle(el).backgroundImage.includes('rgb(34, 44, 59)')), true, 'the night paper darkens the deck');
  } finally { await page.close(); }
});

test('with reduced motion the record stays still, and on a phone the deck sits in the reader top bar', async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 800 }, reducedMotion: 'reduce' });
  try {
    await page.goto(entry.href);
    await page.locator('#open-reader').click();
    const reader = page.locator('.ks-reader[open]');
    const mini = reader.locator('.ks-vinyl-mini');
    await mini.waitFor();
    const deck = await box(mini);
    for (const selector of ['.ks-brand', '.ks-style-switch', '.ks-exit', '[data-action=theme]']) {
      assert.ok(!overlaps(deck, await box(reader.locator(selector))), `clear of ${selector}`);
    }
    assert.ok(deck.bottom <= (await box(reader.locator('.ks-style-switch'))).top + 1);
    await mini.click();
    const panel = await box(reader.locator('.ks-vinyl-panel'));
    assert.ok(panel.left >= 0 && panel.right <= 390, 'the open deck fits the phone');
    await reader.getByRole('button', { name: '播放' }).click();
    await page.waitForFunction(() => window.KanshanVinyl.state.playing);
    await page.waitForTimeout(500);
    assert.ok(['', '0deg', '0.00deg'].includes((await spin(page)).trim()), 'no spinning with reduced motion');
    assert.equal(await reader.locator('.ks-vinyl-deck-full .ks-vinyl-arm').evaluate(el => getComputedStyle(el).transitionDuration), '0s');
  } finally { await page.close(); }
});
