// Run with Node and Playwright: node tests/reader-math.cjs [entry URL]
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { after, before, test } = require('node:test');
const { chromium } = require('playwright');

const entry = process.argv[2] || pathToFileURL(path.resolve(__dirname, '../index.html')).href;
let browser;
before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
});
after(async () => { await browser?.close(); });

async function withOfflinePage(run) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    const external = [];
    await context.route(/^https?:/, route => {
      if (new URL(route.request().url()).origin === new URL(entry).origin) return route.continue();
      external.push(route.request().url());
      return route.abort();
    });
    await run(page);
    assert.deepEqual(external, [], 'math and fonts load without an external service');
  } finally {
    await context.close();
  }
}

// Both native MathML and typeset TeX must produce an actual math layout. Source
// text retained for a bookmark or for copying cannot satisfy these assertions.
function formulas(root) {
  return Array.from(root.querySelectorAll('ks-math,math'), node => {
    const host = node.localName === 'ks-math';
    const math = host ? node.shadowRoot?.querySelector('math') : node;
    const key = host ? node.getAttribute('data-tex') : node.textContent;
    if (!math || !math.textContent.trim() || math.querySelector('merror')) throw Error('Unrendered formula: ' + key);
    const box = math.getBoundingClientRect();
    if (!box.width || !box.height) throw Error('Invisible formula: ' + key);
    if (node.closest('mark') || node.querySelector('mark')) throw Error('Prose marking entered formula: ' + key);
    // A horizontal fraction bar must put the numerator above the denominator.
    for (const fraction of math.querySelectorAll('mfrac')) {
      const [numerator, denominator] = fraction.children;
      if (numerator.getBoundingClientRect().y >= denominator.getBoundingClientRect().y) {
        throw Error('Flattened fraction: ' + key);
      }
    }
    return key;
  });
}

async function settled(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

function readProse(root) {
  const blocks = [...root.children].filter(block => block.getClientRects().length && !block.hidden);
  return {
    text: blocks.map(block => block.textContent).join(''),
    marked: blocks.flatMap(block => [...block.querySelectorAll('mark')].map(mark => mark.textContent)).join(''),
  };
}

test('the offline library typesets every tagged equation and leaves code samples alone', () => withOfflinePage(async page => {
  await page.goto(new URL('home.html', entry).href);
  const audit = await page.evaluate(() => {
    const fixture = document.body.appendChild(document.createElement('article'));
    const failed = [];
    let total = 0;
    for (const sample of window.ZHIHU_OFFLINE_ARTICLES) {
      const template = document.createElement('template');
      template.innerHTML = sample.bodyHtml;
      const expected = [...template.content.querySelectorAll('[data-tex]')].map(node => node.dataset.tex);
      if (!expected.length) continue;
      fixture.replaceChildren();
      window.renderZhihuBody(fixture, sample.bodyHtml);
      const equations = [...fixture.querySelectorAll('ks-math')];
      if (equations.length !== expected.length) failed.push(sample.id + ': count differs');
      equations.forEach((host, index) => {
        const math = host.shadowRoot?.querySelector('math');
        if (host.dataset.tex !== expected[index] || !math || math.querySelector('merror') ||
            host.closest('pre,code')) failed.push(sample.id + ': ' + expected[index]);
      });
      total += expected.length;
    }
    fixture.remove();
    return { total, failed };
  });
  assert.ok(audit.total >= 2005, 'library retains the 1,999 captured tags and six recovered text formulas');
  assert.deepEqual(audit.failed, []);
}));

test('the homepage expands the captured super-resolution equations offline', () => withOfflinePage(async page => {
  await page.goto(new URL('home.html', entry).href);
  const card = page.locator('[data-sample-id="answer-2109240226686187278"].feed-card');
  await card.locator('.expand-card').click();
  const body = card.locator('.inline-body');
  await settled(page);
  const rendered = await body.evaluate(formulas);
  assert.equal(rendered.length, 35, 'all 35 equations from the captured answer');
  assert.ok(rendered.includes(String.raw`I_{\mathrm{LR}}\in\mathbb{R}^{H\times W\times 3}`));
  await card.locator('.collapse-card').click();
  await card.locator('.expand-card').click();
  assert.deepEqual(await body.evaluate(formulas), rendered);
}));

for (const [sample, capturedCount] of [
  ['d-opsd', null],                       // Authored native MathML.
  ['answer-2109285362040304239', 71],     // The original export had only TeX.
  ['answer-2101992463707780489', 97],     // TeX plus a partial native preview.
]) {
  test(sample + ' preserves equations on every spread and through reflow', () => withOfflinePage(async page => {
    const url = new URL(entry);
    url.searchParams.set('sample', sample);
    await page.goto(url.href);
    await settled(page);
    const source = page.locator('#article-body');
    const sourceText = await source.textContent();
    const prose = await source.evaluate(readProse);
    const expected = await source.evaluate(formulas);
    if (capturedCount) assert.equal(expected.length, capturedCount);
    else assert.ok(expected.length > 20, 'baseline contains both display and inline equations');
    await page.locator('#open-reader').click();
    for (const reflow of [false, true]) {
      if (reflow) {
        await page.locator('.ks-larger').click();
        await page.setViewportSize({ width: 390, height: 740 });
        await settled(page);
        await page.locator('.ks-progress-slider').press('Home');
      }
      const received = [];
      const pageTexts = [], markedTexts = [], visited = new Set();
      const next = page.locator('.ks-next');
      const bodies = page.locator('.ks-leaf:visible .ks-body');
      for (;;) {
        const position = await page.locator('.ks-counter').textContent();
        assert.ok(!visited.has(position), 'pagination should advance past ' + position);
        visited.add(position);
        for (const body of await bodies.all()) {
          received.push(...await body.evaluate(formulas));
          const { text, marked } = await body.evaluate(readProse);
          pageTexts.push(text);
          markedTexts.push(marked);
          const clipped = await body.evaluate(el => el.scrollWidth > el.clientWidth + 2 &&
            !['auto','scroll'].includes(getComputedStyle(el).overflowX));
          assert.equal(clipped, false, 'the reading column clips a formula horizontally');
        }
        if (await next.isDisabled()) break;
        await next.evaluate(button => button.click());
      }
      assert.deepEqual(received, expected, 'no lost, duplicated or split equations');
      assert.equal(pageTexts.join(''), prose.text, 'all surrounding prose and source offsets survive page breaks');
      assert.equal(markedTexts.join(''), prose.marked, 'all marked text survives page breaks');
    }
    await page.locator('.ks-exit').click();
    assert.equal(await source.textContent(), sourceText, 'reading preserves the original prose');
  }));
}
