// Run with Node and Playwright: node tests/reader-ruler.cjs [entry URL]
const assert = require('node:assert/strict');
const path = require('node:path');
const { before, after, test } = require('node:test');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const entry = new URL(process.argv[2] || pathToFileURL(path.resolve(__dirname, '../index.html')));
const article = 'article-2082792378637758790';
let browser;
before(async () => { browser = await chromium.launch({executablePath: process.env.CHROME_PATH || undefined}); });
after(async () => { await browser?.close(); });

async function openArticle(page, sample = article) {
  const url = new URL(entry);
  url.searchParams.set('sample', sample);
  url.searchParams.set('reader', '1');
  await page.goto(url.href);
  await page.locator('.ks-leaf p').first().waitFor();
}

async function settings(page) {
  const toggle = page.getByRole('button', {name: '阅读尺', exact: true});
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
}
async function mode(page, name) {
  await settings(page);
  await page.locator('#ks-ruler-panel').getByRole('button', {name, exact: true}).click();
  await page.locator('.ks-ruler-toggle').click();
}
function resumeButton(page) { return page.locator('.ks-ruler-resume'); }
function handle(page) { return page.getByRole('button', {name: '移动阅读尺'}); }
async function wordPosition(block, word) {
  return block.evaluate((el, text) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node; (node = walker.nextNode());) {
      const start = node.data.indexOf(text);
      if (start < 0) continue;
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, start + 1);
      const r = range.getBoundingClientRect();
      return {x: r.x + r.width / 2, y: r.y + r.height / 2};
    }
    throw Error('Text not found: ' + text);
  }, word);
}

test('four paragraph colours follow the active leaf without changing pagination; the edge handle moves by drag and keyboard', async () => {
  const page = await browser.newPage({viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'});
  try {
    await openArticle(page);
    const pageCount = await page.locator('.ks-counter').innerText();
    const left = page.locator('.ks-leaf').first(), right = page.locator('.ks-leaf').last();
    assert.ok(await handle(page).isHidden());
    await mode(page, '四色');
    const colors = await left.locator('.ks-ruler-band').evaluateAll(els =>
      [...new Set(els.map(el => getComputedStyle(el).backgroundColor))]);
    assert.equal(colors.length, 4);
    assert.equal(await right.locator('.ks-ruler-band').count(), 0);
    assert.equal(await page.locator('.ks-counter').innerText(), pageCount);

    const text = right.locator('p').filter({hasText: '这里说明一下'});
    const point = await wordPosition(text, '这里');
    await page.mouse.click(point.x, point.y);
    assert.equal(await left.locator('.ks-ruler-band').count(), 0);
    assert.ok(await right.locator('.ks-ruler-band').count() > 0);
    assert.equal(await resumeButton(page).getAttribute('title'), '这里说明一下');
    await handle(page).press('ArrowDown');
    assert.match(await resumeButton(page).getAttribute('title'), /细柳镇中学/);
    const grip = await handle(page).boundingBox();
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x + grip.width / 2, point.y, {steps: 8});
    await page.mouse.up();
    assert.equal(await resumeButton(page).getAttribute('title'), '这里说明一下');

    await mode(page, '单色');
    assert.equal(await right.locator('.ks-ruler-band').count(), 1);
    await settings(page);
    const bands = right.locator('.ks-ruler-bands');
    const light = await bands.evaluate(el => Number(getComputedStyle(el).opacity));
    await page.getByRole('button', {name: '标准', exact: true}).click();
    assert.ok(await bands.evaluate(el => Number(getComputedStyle(el).opacity)) > light);
    await mode(page, '仅定位');
    assert.equal(await page.locator('.ks-ruler-band').count(), 0);
    assert.ok(await handle(page).isVisible());
    await mode(page, '关闭');
    assert.ok(await handle(page).isHidden());
  } finally { await page.close(); }
});

test('a sentence bookmark survives paging, resizing, reopening and reloading, and stays with its own article', async () => {
  const page = await browser.newPage({viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'});
  try {
    await openArticle(page);
    await mode(page, '四色');
    const original = page.locator('.ks-leaf p').filter({hasText: '这里说明一下'});
    const mark = await wordPosition(original, '说明');
    await page.mouse.click(mark.x, mark.y);
    await page.locator('.ks-next').click();
    assert.equal(await original.count(), 0);
    assert.ok(await handle(page).isVisible(), 'the next spread has its own movable handle');
    await page.locator('.ks-larger').click();
    await page.setViewportSize({width: 390, height: 780});
    await page.locator('.ks-exit').click();
    await page.locator('#open-reader').click();
    await page.reload();
    await page.locator('.ks-reader[open]').waitFor();
    await settings(page);
    assert.equal(await page.locator('.ks-ruler-quote').innerText(), '这里说明一下');
    await resumeButton(page).click();
    await original.waitFor();
    const target = await wordPosition(original, '说明');
    const grip = await handle(page).boundingBox();
    assert.ok(Math.abs(grip.y + grip.height / 2 - target.y) < 17, 'the marker returns to the actual line');
    assert.equal(await page.locator('.ks-leaf:visible').count(), 1);
    assert.equal(await page.locator('.ks-font output').innerText(), '17 px');

    await openArticle(page, 'd-opsd');
    await settings(page);
    assert.ok(await resumeButton(page).isDisabled(), 'a different article does not inherit this bookmark');
    await openArticle(page);
    await settings(page);
    assert.equal(await resumeButton(page).getAttribute('title'), '这里说明一下');
    assert.ok(await resumeButton(page).isEnabled());
  } finally { await page.close(); }
});

test('the ruler keeps adjacent short sentences distinct, while links, selections and tables keep their original behaviour', async () => {
  const page = await browser.newPage({viewport: {width: 1100, height: 780}, reducedMotion: 'reduce'});
  try {
    const url = new URL(entry);
    url.searchParams.set('sample', 'd-opsd');
    await page.goto(url.href);
    await page.locator('#article-body').evaluate(el => {
      el.innerHTML = '<p>窗外雨停了。树叶还挂着水珠。她推开窗。</p><p><a href="#local-reference">资料来源</a></p><table><tr><td>表格中的文字。</td></tr></table>';
    });
    await page.locator('#open-reader').click();
    await mode(page, '四色');
    const body = page.locator('.ks-leaf .ks-body').first();
    const text = body.locator('p').first();
    const middle = await wordPosition(text, '树叶');
    await page.mouse.click(middle.x, middle.y);
    const marked = '树叶还挂着水珠。';
    assert.equal(await resumeButton(page).getAttribute('title'), marked);
    const highlightText = () => page.evaluate(() => {
      const highlight = [...CSS.highlights].find(([name]) => name.includes('ruler'))?.[1];
      return highlight ? [...highlight].map(range => range.toString()).join('') : '';
    });
    assert.equal(await highlightText(), marked);
    const first = await wordPosition(text, '窗外');
    await page.mouse.move(first.x, first.y);
    await page.mouse.down();
    await page.mouse.move(middle.x, middle.y, {steps: 5});
    await page.mouse.up();
    assert.ok((await page.evaluate(() => getSelection().toString())).includes('雨停'));
    assert.equal(await resumeButton(page).getAttribute('title'), marked);
    await page.evaluate(() => getSelection().removeAllRanges());
    const link = body.getByRole('link', {name: '资料来源'});
    // Observe real hit-testing while keeping this test on the local page.
    await link.evaluate(el => el.addEventListener('click', event => { event.preventDefault(); el.dataset.visited = 'yes'; }));
    await link.click();
    assert.equal(await link.getAttribute('data-visited'), 'yes');
    const rich = body.getByText('表格中的文字。');
    await rich.click();
    assert.equal(await resumeButton(page).getAttribute('title'), marked);
    await mode(page, '关闭');
    assert.equal(await highlightText(), '');
  } finally { await page.close(); }
});

test('word brightness keeps semantic groups intact across inline elements, then clears on sentence and mode changes', async () => {
  const page = await browser.newPage({viewport: {width: 1100, height: 780}, reducedMotion: 'reduce'});
  try {
    const url = new URL(entry);
    url.searchParams.set('sample', 'd-opsd');
    await page.goto(url.href);
    await page.locator('#article-body').evaluate(body => {
      body.innerHTML = '<p>📚在连续播放时，续航未<em>达到</em>标称的 8 小时。第二次测试结束了。</p>';
      const text = body.textContent;
      let hash = 2166136261;
      for (let i = 0; i < text.length; ++i) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
      const runs = [['连续播放', 1], ['未达到', 2], ['8 小时', 2]].map(([word, level]) => {
        const start = text.indexOf(word);
        return [start, start + word.length, level];
      });
      window.READING_WORD_WEIGHTS = {'d-opsd': {0: [text.length, (hash >>> 0).toString(16).padStart(8, '0'), runs]}};
    });
    await page.locator('#open-reader').click();
    const counter = await page.locator('.ks-counter').innerText();
    const words = (name = 'ks-word-key') => page.evaluate(key =>
      [...(CSS.highlights.get(key) || [])].map(range => range.toString()), name);
    await mode(page, '四色');
    assert.equal((await words()).join(''), '未达到8 小时');
    assert.deepEqual(await words('ks-word-context'), ['连续播放']);
    await settings(page);
    const controls = page.getByRole('group', {name: '字底提亮'});
    await controls.getByRole('button', {name: '明显'}).click();
    assert.equal(await controls.getByRole('button', {name: '明显'}).getAttribute('aria-pressed'), 'true');
    await controls.getByRole('button', {name: '关', exact: true}).click();
    assert.deepEqual(await words(), []);
    await controls.getByRole('button', {name: '明显'}).click();
    await page.locator('.ks-ruler-toggle').click();
    await handle(page).press('ArrowDown');
    assert.deepEqual(await words(), []);
    await handle(page).press('ArrowUp');
    assert.equal((await words()).join(''), '未达到8 小时');
    assert.equal(await page.locator('.ks-counter').innerText(), counter);
    await mode(page, '仅定位');
    assert.deepEqual(await words(), []);
    await mode(page, '单色');
    assert.equal((await words()).join(''), '未达到8 小时');
    await page.locator('.ks-exit').click();
    // A dialog's close event arrives in a task after close(), so wait for it.
    await page.waitForFunction(() => !CSS.highlights.get('ks-word-key')?.size, null, {timeout: 3000});
    assert.deepEqual(await words(), []);
    await openArticle(page, article);
    await settings(page);
    assert.equal(await controls.getByRole('button', {name: '明显'}).getAttribute('aria-pressed'), 'true');
  } finally { await page.close(); }
});

test('the offline article paints a percentage at its source offset after reflow and preserves the chosen strength', async () => {
  const page = await browser.newPage({viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'});
  try {
    await openArticle(page);
    await mode(page, '四色');
    const paragraph = page.locator('.ks-leaf:visible p').filter({hasText: '60+%'});
    const point = await wordPosition(paragraph.first(), '60+%');
    await page.mouse.click(point.x, point.y);
    async function checkWord() {
      const info = await page.evaluate(() => {
        const range = [...(CSS.highlights.get('ks-word-key') || [])].find(r => r.toString() === '60+%');
        const el = range?.startContainer.parentElement;
        const body = el?.closest('.ks-body');
        return range && [body.dataset.ksWordFilm, body.dataset.ksWordBrightness,
          range.getBoundingClientRect().width > 0, getComputedStyle(el, '::highlight(ks-word-key)').backgroundColor];
      });
      assert.ok(info?.[2], 'the percentage is visible on the active page');
      return info;
    }
    const [film, initial, , softColor] = await checkWord();
    assert.equal(film, 'lemon');
    assert.equal(initial, 'soft');
    await settings(page);
    await page.getByRole('group', {name: '字底提亮'}).getByRole('button', {name: '明显'}).click();
    assert.notEqual((await checkWord())[3], softColor);
    await page.locator('.ks-ruler-toggle').click();
    await page.locator('.ks-larger').click();
    await page.setViewportSize({width: 390, height: 780});
    await page.reload();
    await settings(page);
    await resumeButton(page).click();
    assert.equal((await checkWord())[1], 'strong');
  } finally { await page.close(); }
});

test('高亮当前句 takes over from 跟读: one marked sentence, ↑ ↓ and the sentence buttons move it, and it stays chosen', async () => {
  const page = await browser.newPage({viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'});
  try {
    await openArticle(page);
    const marked = () => page.evaluate(() => [...(CSS.highlights.get('ks-follow-sentence') || [])].map(r => r.toString()).join(''));
    const nav = page.locator('.ks-sentence-nav');
    assert.equal(await page.locator('.ks-follow').count(), 0, 'the footer has no separate 跟读 button');
    assert.ok(await nav.isVisible(), 'the sentence arrows are there in every page style');
    assert.equal(await marked(), '', 'nothing is marked yet');
    await settings(page);
    const option = page.locator('#ks-ruler-panel').getByRole('button', {name: '高亮当前句', exact: true});
    await option.click();
    assert.equal(await option.getAttribute('aria-pressed'), 'true');
    assert.ok(await page.locator('#ks-ruler-panel [data-ruler-strength]').first().isDisabled(), 'no colour strength to choose');
    await page.locator('.ks-ruler-toggle').click();
    assert.ok(await nav.isVisible());
    assert.equal(await handle(page).count(), 0, 'no margin marker: the sentence itself is marked');
    const first = await marked();
    assert.ok(first.length > 4);
    await page.keyboard.press('ArrowDown');
    const second = await marked();
    assert.notEqual(second, first);
    await page.locator('.ks-sentence-prev').click();
    assert.equal(await marked(), first);
    await page.locator('.ks-sentence-next').click();
    assert.equal(await marked(), second);
    // The choice is remembered like every other ruler style.
    await page.reload();
    await page.locator('.ks-reader[open]').waitFor();
    await page.waitForFunction(() => CSS.highlights.get('ks-follow-sentence')?.size > 0);
    assert.equal(await marked(), second, 'the followed sentence comes back too');
    await mode(page, '关闭');
    assert.ok(await nav.isVisible());
    assert.equal(await marked(), '');
  } finally { await page.close(); }
});

test('with the ruler off, ↑ ↓ mark and move the sentence being read in 原文, 词首色块 and 彩字批注 alike', async () => {
  const page = await browser.newPage({viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'});
  try {
    await openArticle(page);
    const marked = () => page.evaluate(() => [...(CSS.highlights.get('ks-follow-sentence') || [])].map(r => r.toString()).join(''));
    const style = name => page.getByRole('button', {name, exact: true}).click();
    const save = page.locator('.ks-sentence-save');
    // 阅读尺 sits in the top bar between 原文 and 词首色块.
    const bar = await page.locator('.ks-style-switch > button, .ks-style-switch > .ks-ruler-tools > .ks-ruler-toggle')
      .evaluateAll(items => items.map(item => item.textContent.trim()));
    assert.deepEqual(bar, ['原文', '阅读尺', '词首色块', '彩字批注']);
    assert.equal(await page.locator('.ks-style-switch .ks-mode-icon').count(), 4, 'each has its little picture');
    await style('原文');
    await page.locator('.ks-ruler-toggle').focus();
    assert.ok(await save.isDisabled(), 'nothing to save until a sentence is marked');
    await page.keyboard.press('ArrowDown');
    const first = await marked();
    assert.ok(first.length > 4, 'the first ↓ marks the sentence being read');
    assert.ok(await save.isEnabled());
    await page.keyboard.press('ArrowDown');
    const second = await marked();
    assert.ok(second && second !== first, 'the next ↓ moves on');
    await style('词首色块');
    await page.waitForFunction(text => [...(CSS.highlights.get('ks-follow-sentence') || [])].map(r => r.toString()).join('') === text, second);
    await page.keyboard.press('ArrowDown');
    const third = await marked();
    assert.ok(third && third !== second);
    await style('彩字批注');
    await page.waitForFunction(text => [...(CSS.highlights.get('ks-follow-sentence') || [])].map(r => r.toString()).join('') === text, third);
    await page.locator('.ks-sentence-prev').click();
    assert.equal(await marked(), second);
    // Under the ruler's bands ↓ moves the ruler's own marker instead.
    await mode(page, '四色');
    assert.equal(await marked(), '');
    assert.ok(await save.isEnabled(), 'the sentence under the bands can be saved');
  } finally { await page.close(); }
});
