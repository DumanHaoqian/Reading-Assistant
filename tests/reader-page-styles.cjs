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

test('light ink is the initial style even on a dark device; the paper theme and ink settings persist independently', async () => {
  const page = await browser.newPage({ colorScheme: 'dark', reducedMotion: 'reduce', viewport: { width: 390, height: 820 } });
  try {
    await page.goto(entry.href);
    await page.locator('#open-reader').click();
    const reader = page.locator('.ks-reader');
    const theme = reader.locator('[data-action=theme]');
    const settings = reader.locator('[data-action=adjust]');
    const emphasis = reader.locator('[data-flag=emphasis]');
    const waves = reader.locator('[data-flag=waves]');
    assert.equal(await reader.getAttribute('data-style'), 'ink');
    assert.equal(await reader.getAttribute('data-theme'), 'day');
    const surface = () => reader.locator('.ks-leaf').first().evaluate(el => {
      const css = getComputedStyle(el);
      return [css.backgroundColor, css.backgroundImage];
    });
    const light = await surface();
    await theme.click();
    assert.equal(await reader.getAttribute('data-theme'), 'night');
    assert.notDeepEqual(await surface(), light, 'theme changes the visible paper');
    await settings.click();
    await emphasis.uncheck();
    await waves.uncheck();
    await settings.click();
    await choose(page, '词首色块');
    assert.equal(await reader.getAttribute('data-theme'), 'day');
    await choose(page, '彩字批注');
    assert.equal(await reader.getAttribute('data-theme'), 'night');
    await page.reload();
    await page.locator('#open-reader').click();
    assert.equal(await reader.getAttribute('data-style'), 'ink');
    assert.equal(await reader.getAttribute('data-theme'), 'night');
    await settings.click();
    assert.equal(await emphasis.isChecked(), false);
    assert.equal(await waves.isChecked(), false);
    const fits = await settings.evaluate(button => {
      const dialog = button.closest('dialog');
      return dialog.scrollWidth <= dialog.clientWidth + 1 && [...dialog.querySelectorAll('[data-preset]')].every(preset => {
        const rect = preset.getBoundingClientRect();
        return rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth;
      });
    });
    assert.ok(fits, 'all three choices fit on a narrow screen');
  } finally { await page.close(); }
});

test('paper applies independent word-prefix and colour settings to multiple sentences on entry', async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  try {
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
    const enlarged = () => claim.evaluate(el => parseFloat(getComputedStyle(el).fontSize) > parseFloat(getComputedStyle(el.parentElement).fontSize));
    const line = () => limit.evaluate(el => getComputedStyle(el).textDecorationLine);
    assert.ok(await enlarged());
    assert.equal(await line(), 'underline');
    assert.match(await limit.textContent(), /如果没有|不能/);
    await page.locator('[data-action=adjust]').click();
    await page.locator('[data-flag=emphasis]').uncheck();
    await page.locator('[data-flag=waves]').uncheck();
    assert.equal(await enlarged(), false);
    assert.equal(await line(), 'none');
    await choose(page, '词首色块');
    assert.equal(await book.locator('p:has(.rps-prefix)').count(), 3);
    assert.equal(await book.locator('p:has(.rps-phrase)').count(), 3);
    const english = book.locator('p').filter({ hasText: 'Understanding' }).locator('.rps-prefix').first();
    assert.equal(await english.textContent(), 'Unde');
    await page.locator('[data-action=adjust]').click();
    const chinesePrefixes = book.locator('p').first().locator('.rps-prefix');
    const chineseLength = async () => (await chinesePrefixes.allTextContents()).join('').length;
    const initialLength = await chineseLength();
    await page.locator('[data-ratio=zh]').press('End');
    await settle(page);
    assert.ok(await chineseLength() > initialLength);
    assert.equal(await english.textContent(), 'Unde');
    await page.locator('[data-flag=scale]').check();
    assert.ok(await english.evaluate(el => parseFloat(getComputedStyle(el).fontSize) > parseFloat(getComputedStyle(el.parentElement).fontSize)));
    await page.locator('[data-ratio=en]').press('End');
    await settle(page);
    assert.equal(await english.textContent(), 'Understandi');
    await page.locator('[data-flag=bold]').uncheck();
    await settle(page);
    assert.ok(await book.locator('.rps-phrase').count() > 0);
    const bold = await book.locator('.rps-prefix').evaluateAll(spans => spans.some(el =>
      Number(getComputedStyle(el).fontWeight) > Number(getComputedStyle(el.parentElement).fontWeight)));
    assert.equal(bold, false);
    await page.locator('[data-flag=bold]').check();
    await page.locator('[data-flag=color]').uncheck();
    await settle(page);
    assert.equal(await english.textContent(), 'Understandi');
    const paintsBackground = await book.locator('.rps-phrase').evaluateAll(spans => spans.some(el => {
      const css = getComputedStyle(el);
      return css.backgroundImage !== 'none' || css.backgroundColor !== 'rgba(0, 0, 0, 0)';
    }));
    assert.equal(paintsBackground, false);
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
