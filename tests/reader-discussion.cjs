// node tests/reader-discussion.cjs [screenshot.png], with Playwright and optional CHROME_PATH.
// 找相关讨论: a selected sentence, Kanshan's three Zhihu discussions in the chat,
// and reading resuming at that sentence when the chat closes. The chat asks the
// companion service only over http, so this serves the folder itself.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {before, after, test} = require('node:test');
const {chromium} = require('playwright');

const root = path.resolve(__dirname, '..');
const types = {'.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.json':'application/json', '.webp':'image/webp', '.png':'image/png', '.svg':'image/svg+xml', '.woff2':'font/woff2',
  '.ttf':'font/ttf', '.jpg':'image/jpeg'};
const SAMPLE = 'answer-2109240226686187278';
const URL_HERE = 'https://www.zhihu.com/question/276891263/answer/2109240226686187278';
const FOUND = [
  {title:'超分辨率重建到底在恢复什么', url:'https://www.zhihu.com/question/1/answer/2', author:'甲', kind:'回答'},
  {title:'外站链接不该出现', url:'https://example.com/p/1', author:'乙', kind:'文章'},
  {title:'从插值到扩散：超分十年', url:'https://zhuanlan.zhihu.com/p/3', author:'丙', kind:'文章'},
  {title:'图像超分辨率有哪些方法？', url:'https://www.zhihu.com/question/4', author:'', kind:'问题'},
];

let browser, server, origin;
before(async () => {
  server = http.createServer((request, response) => {
    const file = path.join(root, decodeURIComponent(new URL(request.url, 'http://x').pathname));
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {'Content-Type':types[path.extname(file)] || 'application/octet-stream'});
    fs.createReadStream(file).pipe(response);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({
    executablePath:process.env.CHROME_PATH || undefined,
    args:['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
});
after(async () => { await browser?.close(); server?.close(); });

// answer(body, n) replies to the n-th discussion request: items, an Error, or a promise of either.
async function openBook(answer = () => FOUND) {
  const page = await browser.newPage({viewport:{width:1280, height:820}});
  page.setDefaultTimeout(10000);
  page.errors = [];
  page.asked = [];
  page.on('pageerror', error => page.errors.push(error.message));
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.clear(); }
  });
  await page.route('**/api/kanshan/status', route => route.fulfill({json:{chat:false, related:true}}));
  await page.route('**/api/kanshan/related', async route => {
    const body = route.request().postDataJSON();
    if (!body.sentence) return route.fulfill({json:{items:[]}});
    page.asked.push(body);
    const result = await answer(body, page.asked.length);
    if (result instanceof Error) return route.fulfill({status:503, json:{error:result.message}});
    return route.fulfill({json:{items:result}});
  });
  await page.goto(`${origin}/index.html?sample=${SAMPLE}`);
  await page.locator('#open-reader').click();
  await page.waitForFunction(() => document.querySelector('.ks-reader')?.open &&
    document.querySelector('.ks-leaf .ks-body')?.textContent.trim() && window.KanshanReaderAgent?.findDiscussions);
  return page;
}
// Select the n-th whole prose sentence on the visible pages and press 找相关讨论.
async function discuss(page, nth = 0) {
  const sentence = await page.evaluate(nth => {
    // A paragraph's text spans several nodes; turn character offsets into a range.
    function point(piece, offset) {
      const walker = document.createTreeWalker(piece, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (offset <= node.length) return [node, offset];
        offset -= node.length;
      }
    }
    const found = [];
    for (const piece of document.querySelectorAll('.ks-leaf .ks-body p[data-ks-block]')) {
      const rect = piece.getBoundingClientRect();
      if (!rect.height || rect.top < 0 || rect.bottom > innerHeight) continue;
      const text = piece.textContent, from = text.search(/\S/), end = text.search(/[。！？]/);
      if (from >= 0 && end - from >= 12) found.push([piece, from, end + 1]);
    }
    const [piece, from, to] = found[nth];
    const range = document.createRange();
    range.setStart(...point(piece, from)); range.setEnd(...point(piece, to));
    getSelection().removeAllRanges(); getSelection().addRange(range);
    return range.toString();
  }, nth);
  const chip = page.locator('.ks-discuss-chip');
  await chip.waitFor({state:'visible'});
  assert.equal(await chip.textContent(), '找相关讨论');
  await chip.click();
  return sentence;
}
const counter = page => page.locator('.ks-reader .ks-counter').textContent();
const marked = page => page.evaluate(() => {
  const highlight = CSS.highlights.get('ks-discussed-sentence');
  return highlight ? [...highlight].map(range => range.toString()).join('') : '';
});

test('the selected sentence brings up to three Zhihu discussions as cards: kind, author, title and where each opens', async () => {
  const page = await openBook();
  try {
    await page.locator('.ks-next').click();
    const sentence = await discuss(page);
    const panel = page.locator('.ks-agent-panel');
    await panel.waitFor({state:'visible'});
    const items = page.locator('.ks-agent-discussions li');
    await items.first().waitFor();
    const body = page.asked[0];
    assert.equal(body.sentence, sentence.trim());
    assert.equal(body.article.url, URL_HERE);
    assert.equal(body.article.title, '超分辨率图像重建原理是什么？');
    assert.equal(await items.count(), 3, 'three results, the non-Zhihu link dropped');
    const shown = await items.evaluateAll(lis => lis.map(li => {
      const card = li.querySelector('a.ks-zh-card');
      return [card.querySelector('.ks-zh-title').textContent, card.href, card.querySelector('.ks-zh-meta').textContent,
        card.querySelector('.ks-zh-where').textContent];
    }));
    assert.deepEqual(shown, [
      ['超分辨率重建到底在恢复什么', 'https://www.zhihu.com/question/1/answer/2', '回答 · 甲', '在知乎打开'],
      ['从插值到扩散：超分十年', 'https://zhuanlan.zhihu.com/p/3', '文章 · 丙', '在知乎打开'],
      ['图像超分辨率有哪些方法？', 'https://www.zhihu.com/question/4', '问题', '在知乎打开'],
    ]);
    assert.match(await page.locator('.ks-agent-discussion-intro').textContent(), /看山在知乎找到 3 篇讨论「/);
    assert.equal(await marked(page), sentence, 'the sentence stays marked while the chat is open');
    assert.equal(await page.locator('.ks-select-bar').isHidden(), true);
    if (process.argv[2]) await page.screenshot({path:process.argv[2]});
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); }
});

test('every way of closing the chat returns to the discussed sentence', async () => {
  const page = await openBook();
  try {
    await page.locator('.ks-next').click();
    const closers = {
      '收起按钮': () => page.locator('.ks-agent-close').click(),
      'Escape': () => page.locator('.ks-agent-panel textarea').press('Escape'),
      '继续阅读': () => page.locator('.ks-agent-return').click(),
      '点看山': () => page.locator('.ks-reader .ks-pet-button').click(),
    };
    for (const [name, close] of Object.entries(closers)) {
      const sentence = await discuss(page, 1);
      const at = await counter(page);
      await page.locator('.ks-agent-discussions li').first().waitFor();
      // Reading elsewhere in the chat does not move the page.
      await close();
      await page.locator('.ks-agent-panel').waitFor({state:'hidden'});
      assert.equal(await counter(page), at, `${name}: same page`);
      assert.equal(await marked(page), sentence, `${name}: the sentence is shown again`);
      assert.equal(await page.evaluate(() => document.activeElement?.matches('.ks-leaf .ks-body')), true, `${name}: focus on the page`);
      await page.waitForFunction(() => !CSS.highlights.has('ks-discussed-sentence'), null, {timeout:4000});
    }
    // The reading position is the sentence, so a reload of the reader comes back to it too.
    const at = await counter(page);
    await page.goto(`${origin}/index.html?sample=${SAMPLE}&reader=1`);
    await page.waitForFunction(text => document.querySelector('.ks-reader')?.open &&
      document.querySelector('.ks-reader .ks-counter')?.textContent === text, at);
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); }
});

test('a newer search replaces an older one, and failures offer a retry', async () => {
  let releaseFirst;
  const first = new Promise(resolve => { releaseFirst = resolve; });
  const replies = [() => first, () => [FOUND[2]], () => new Error('知乎检索暂时不可用'), () => []];
  const page = await openBook((body, n) => replies[n - 1]());
  try {
    await discuss(page, 0);
    await page.locator('.ks-agent-related').getByText('看山正在知乎找讨论').waitFor();
    await page.locator('.ks-agent-close').click();
    await discuss(page, 1);
    await page.locator('.ks-agent-discussions li').first().waitFor();
    releaseFirst(FOUND);
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.ks-agent-discussions li').count(), 1, 'the older reply does not overwrite the newer');
    assert.equal(await page.locator('.ks-agent-discussions .ks-zh-title').textContent(), FOUND[2].title);

    await page.locator('.ks-agent-close').click();
    await discuss(page, 0);
    const retry = page.locator('.ks-agent-related .ks-agent-retry');
    await retry.waitFor();
    assert.match(await page.locator('.ks-agent-related').textContent(), /知乎检索暂时不可用/);
    assert.equal(await retry.textContent(), '再查一次');
    await retry.click();
    await page.locator('.ks-agent-related').getByText('知乎上暂时没找到讨论这句话的内容').waitFor();
    assert.equal(page.asked.length, 4);
    assert.equal(page.asked[3].sentence, page.asked[2].sentence);
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); }
});

test('a card opens a post we hold in the book and any other on Zhihu, and Back returns to the same page', async () => {
  const HELD = {title:'如何抑制DHT改善脱发，让发量变得更浓密？', url:'https://zhuanlan.zhihu.com/p/652155049', author:'作者甲', kind:'文章'};
  const page = await openBook(() => [HELD, FOUND[0]]);
  try {
    await page.route(/^https:\/\/(www|zhuanlan)\.zhihu\.com\//, route =>
      route.fulfill({contentType:'text/html; charset=utf-8', body:'<!doctype html><title>知乎</title><h1>知乎原文</h1>'}));
    await page.locator('.ks-next').click();
    const at = await counter(page);
    await discuss(page);
    const held = page.locator('.ks-agent-discussions .ks-zh-card').first();
    await held.waitFor();
    assert.equal(await held.getAttribute('data-where'), 'book');
    assert.equal(await held.locator('.ks-zh-where').textContent(), '在书页里读全文');
    assert.match(await held.getAttribute('href'), /^index\.html\?sample=article-652155049&reader=1$/);
    await held.click();
    await page.waitForURL(url => url.searchParams.get('sample') === 'article-652155049');
    await page.waitForFunction(() => document.querySelector('.ks-reader')?.open);
    await page.goBack();
    await page.waitForFunction(text => document.querySelector('.ks-reader')?.open &&
      document.querySelector('.ks-reader .ks-counter')?.textContent === text, at);
    assert.equal(new URL(page.url()).searchParams.get('sample'), SAMPLE);

    if (!(await page.locator('.ks-agent-discussions .ks-zh-card').count())) await discuss(page);
    await page.locator('.ks-agent-discussions .ks-zh-card').nth(1).click();
    await page.waitForURL(url => url.hostname === 'www.zhihu.com');
    await page.goBack();
    await page.waitForFunction(text => document.querySelector('.ks-reader')?.open &&
      document.querySelector('.ks-reader .ks-counter')?.textContent === text, at);
    assert.deepEqual((await page.evaluate(() => window.KanshanArticles.opened())).sort(), [FOUND[0].url, HELD.url].sort(),
      'opened posts are not recommended again');
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); }
});
