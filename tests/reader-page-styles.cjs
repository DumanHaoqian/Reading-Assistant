// Run with Node and Playwright: node tests/reader-page-styles.cjs [entry URL]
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

async function settle(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

async function choose(page, name) {
  await page.getByRole('button', { name, exact: true }).click();
  await settle(page);
}

test('light ink is the initial style even on a dark device; the paper and ink themes persist independently, with no settings panel', async () => {
  const page = await browser.newPage({ colorScheme: 'dark', reducedMotion: 'reduce', viewport: { width: 390, height: 820 } });
  try {
    await page.goto(entry.href);
    await page.locator('#open-reader').click();
    const reader = page.locator('.ks-reader');
    const theme = reader.locator('[data-action=theme]');
    assert.equal(await reader.getAttribute('data-style'), 'ink');
    assert.equal(await reader.getAttribute('data-theme'), 'day');
    assert.equal(await reader.locator('[data-action=adjust], .ks-style-panel').count(), 0, '样式设置 is gone from the top bar');
    assert.equal(await reader.getByRole('button', { name: '样式设置' }).count(), 0);
    const surface = () => reader.locator('.ks-leaf').first().evaluate(el => {
      const css = getComputedStyle(el);
      return [css.backgroundColor, css.backgroundImage];
    });
    const light = await surface();
    await theme.click();
    assert.equal(await reader.getAttribute('data-theme'), 'night');
    assert.notDeepEqual(await surface(), light, 'theme changes the visible paper');
    await choose(page, '词首色块');
    assert.equal(await reader.getAttribute('data-theme'), 'day');
    await choose(page, '彩字批注');
    assert.equal(await reader.getAttribute('data-theme'), 'night');
    await page.reload();
    await page.locator('#open-reader').click();
    assert.equal(await reader.getAttribute('data-style'), 'ink');
    assert.equal(await reader.getAttribute('data-theme'), 'night');
    const fits = await theme.evaluate(button => {
      const dialog = button.closest('dialog');
      return dialog.scrollWidth <= dialog.clientWidth + 1 && [...dialog.querySelectorAll('.ks-style-switch > *')].every(item => {
        const rect = item.getBoundingClientRect();
        return rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth;
      });
    });
    assert.ok(fits, 'the three styles and the reading ruler fit on a narrow screen');
  } finally { await page.close(); }
});

test('every page-style option is on: ink enlarges key phrases and waves conditions, paper bolds, enlarges and colours word starts', async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  try {
    // Options saved by the old 样式设置 panel no longer switch anything off.
    await page.addInitScript(() => localStorage.setItem('kanshan.reader.page-style', JSON.stringify({
      mode: 'ink', emphasis: false, waves: false, bold: false, scale: false, color: false, zh: 80, en: 80 })));
    await page.goto(entry.href);
    await page.locator('#article-body').evaluate(article => {
      article.replaceChildren();
      for (const sentence of ['研究显示阅读理解需要注意关键词。', '如果没有足够的证据，就不能得出这个结论。', 'Understanding a paragraph takes practice.']) {
        const paragraph = document.createElement('p');
        paragraph.textContent = sentence;
        article.append(paragraph);
      }
    });
    await page.locator('#open-reader').click();
    const book = page.locator('.ks-leaf:visible .ks-body');
    const claim = book.locator('.rps-phrase[data-role=claim]').first();
    const limit = book.locator('.rps-phrase[data-role=limit]').first();
    const larger = el => parseFloat(getComputedStyle(el).fontSize) > parseFloat(getComputedStyle(el.parentElement).fontSize);
    assert.ok(await claim.evaluate(larger), '放大关键短语');
    assert.equal(await limit.evaluate(el => getComputedStyle(el).textDecorationLine), 'underline', '条件和限制的波浪线');
    assert.match(await limit.textContent(), /如果没有|不能/);
    await choose(page, '词首色块');
    assert.equal(await book.locator('p:has(.rps-prefix)').count(), 3);
    assert.equal(await book.locator('p:has(.rps-phrase)').count(), 3);
    const english = book.locator('p').filter({ hasText: 'Understanding' }).locator('.rps-prefix').first();
    assert.equal(await english.textContent(), 'Unde', '30% of an English word');
    assert.ok(await english.evaluate(larger), '词首放大 1.1 倍');
    const bold = await book.locator('.rps-prefix').evaluateAll(spans => spans.every(el =>
      Number(getComputedStyle(el).fontWeight) > Number(getComputedStyle(el.parentElement).fontWeight)));
    assert.ok(bold, '词首加粗');
    const paintsBackground = await book.locator('.rps-phrase').evaluateAll(spans => spans.some(el => {
      const css = getComputedStyle(el);
      return css.backgroundImage !== 'none' || css.backgroundColor !== 'rgba(0, 0, 0, 0)';
    }));
    assert.ok(paintsBackground, '重点色块');
  } finally { await page.close(); }
});

test('switching styles at a saved paragraph preserves its position and paginates all text, figures and maths', async () => {
  const page = await browser.newPage({ viewport: { width: 1120, height: 800 }, reducedMotion: 'reduce' });
  try {
    await page.goto(entry.href);
    const article = page.locator('#article-body');
    const original = await article.evaluate(el => el.innerHTML);
    await page.locator('#open-reader').click();
    const slider = page.getByRole('slider', { name: '阅读进度' });
    await slider.press('ArrowRight');
    await slider.press('ArrowRight');
    const pin = await page.evaluate(() => {
      const key = Object.keys(localStorage).find(key => key.startsWith('kanshan.reader.sentence:'));
      return JSON.parse(localStorage.getItem(key));
    });
    assert.ok(pin.block > 0 || pin.offset > 0);
    for (const name of ['原文', '词首色块', '彩字批注']) {
      await choose(page, name);
      const hasPin = await page.locator('.ks-leaf:visible [data-ks-block]').evaluateAll((pieces, anchor) => pieces.some(piece =>
        Number(piece.dataset.ksBlock) === anchor.block && Number(piece.dataset.ksOffset) <= anchor.offset &&
        Number(piece.dataset.ksOffset) + piece.textContent.length >= anchor.offset), pin);
      assert.ok(hasPin, name + ' retains the original position');
    }
    for (const name of ['彩字批注', '词首色块', '原文']) {
      await choose(page, name);
      await slider.press('Home');
      const result = await page.evaluate(() => {
        const source = [...document.querySelector('#article-body').children].filter(el => el.getClientRects().length && !el.hidden);
        const describe = roots => ({
          text: roots.map(el => el.textContent).join(''),
          figures: roots.flatMap(el => [...el.querySelectorAll('img')].map(img => img.getAttribute('src'))),
          maths: roots.flatMap(el => [...el.querySelectorAll('math,ks-math')].map(math => math.getAttribute('data-tex') || math.textContent)),
        });
        const received = { text: '', maths: [], figures: [] };
        const counters = new Set();
        for (;;) {
          const counter = document.querySelector('.ks-counter').textContent;
          if (counters.has(counter)) throw Error('Page repeated: ' + counter);
          counters.add(counter);
          const bodies = [...document.querySelectorAll('.ks-leaf .ks-body')].filter(el => el.getClientRects().length);
          for (const protectedNode of bodies.flatMap(el => [...el.querySelectorAll('math,ks-math,pre,code,img')])) {
            if (protectedNode.closest('.rps-prefix,.rps-phrase') || protectedNode.querySelector('.rps-prefix,.rps-phrase')) {
              throw Error('Reading style entered protected ' + protectedNode.localName);
            }
          }
          const spread = describe(bodies);
          received.text += spread.text;
          received.figures.push(...spread.figures);
          received.maths.push(...spread.maths);
          const next = document.querySelector('.ks-next');
          if (next.disabled) break;
          next.click();
        }
        const expected = describe(source);
        return {
          counts: [expected.figures.length, expected.maths.length],
          sameText: received.text === expected.text,
          sameFigures: JSON.stringify(received.figures) === JSON.stringify(expected.figures),
          sameMaths: JSON.stringify(received.maths) === JSON.stringify(expected.maths),
        };
      });
      assert.ok(result.counts.every(n => n > 0));
      assert.ok(result.sameText && result.sameFigures && result.sameMaths, name + ' changes or loses source content');
    }
    await page.locator('.ks-exit').click();
    assert.equal(await article.evaluate(el => el.innerHTML), original);
  } finally { await page.close(); }
});
