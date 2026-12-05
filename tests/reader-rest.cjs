// node tests/reader-rest.cjs [entry URL], with Playwright and optional CHROME_PATH.
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {before, after, test} = require('node:test');
const {chromium} = require('playwright');

const entry = new URL(process.argv[2] || pathToFileURL(path.resolve(__dirname, '../index.html')));
entry.searchParams.set('sample', 'su-yang');
let browser;
before(async () => {
  browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
});
after(async () => { await browser?.close(); });

async function openBook(options = {}, large = options.reducedMotion === 'reduce') {
  const page = await browser.newPage({viewport:{width:1920,height:900}, ...options});
  page.setDefaultTimeout(6000);
  if (options.reducedMotion === 'reduce') await page.clock.install();
  await page.addInitScript(({large}) => {
    if (large) localStorage.setItem('kanshan.pet.size', '300');
    else if (!localStorage.getItem('kanshan.pet.position.reader'))
      localStorage.setItem('kanshan.pet.position.reader', JSON.stringify({x:.08,y:.77}));
  }, {large});
  await page.route('**/api/kanshan/status', route => route.fulfill({json:{chat:false,related:false}}));
  await page.goto(entry.href);
  await page.locator('#open-reader').click();
  await page.waitForFunction(() => document.querySelector('.ks-leaf .ks-body')?.textContent.trim());
  await page.evaluate(() => document.fonts.ready);
  return page;
}

async function takeBreak(page) {
  await page.locator('.ks-pet-button').click();
  await page.getByRole('button', {name:'陪我歇一下', exact:true}).click();
  await page.locator('.ks-pet[data-resting]').waitFor();
}

async function waitUntilMoving(page, startX) {
  await page.waitForFunction(x => Math.abs(document.querySelector('.ks-pet-button').getBoundingClientRect().x - x) > 16, startX);
}

for (const {width, height, large} of [
  {width:1120, height:710, large:false}, {width:390, height:740, large:true},
]) test('a full-screen lap crosses the text and returns home at ' + width + 'px', async () => {
  const page = await openBook({viewport:{width,height}}, large);
  try {
    const pet = page.locator('.ks-pet-button');
    const home = await pet.boundingBox();
    const label = await page.locator('.ks-counter').innerText();
    await takeBreak(page);
    await page.waitForFunction(({home, width, height}) => {
      const button = document.querySelector('.ks-pet-button'), a = button.getBoundingClientRect();
      const x = a.x + a.width / 2, y = a.y + a.height / 2;
      return Math.abs(a.left - home.x) > (width - a.width) * .24 &&
        Math.abs(a.top - home.y) > (height - a.height) * .18 &&
        button.contains(document.elementFromPoint(x, y)) &&
        [...document.querySelectorAll('.ks-leaf .ks-body')].some(node => {
        const b = node.getBoundingClientRect();
        return x > b.left && x < b.right && y > b.top && y < b.bottom;
      });
    }, {home, width, height}, {timeout:18000});
    await page.waitForFunction(() => document.querySelector('.ks-pet')?.dataset.runPhase === 'flip' ||
      document.querySelector('.ks-pet')?.dataset.runPhase === 'skid', {}, {timeout:20000});
    const furthest = await pet.boundingBox();
    assert.ok(furthest.x >= 0 && furthest.y >= 0 &&
      furthest.x + furthest.width <= width + 1 && furthest.y + furthest.height <= height + 1);
    await page.locator('.ks-pet[data-resting]').waitFor({state:'detached', timeout:45000});
    const end = await pet.boundingBox();
    assert.ok(Math.abs(end.x - home.x) <= 1 && Math.abs(end.y - home.y) <= 1);
    assert.equal(await page.locator('.ks-counter').innerText(), label);
  } finally { await page.close(); }
});

test('turning a page or opening the companion chat immediately takes over from a lap', async () => {
  const page = await openBook();
  try {
    const resting = page.locator('.ks-pet[data-resting]');
    const counter = page.locator('.ks-counter');
    const first = await counter.innerText();
    await takeBreak(page);
    await page.locator('.ks-next').click();
    assert.notEqual(await counter.innerText(), first);
    assert.equal(await resting.count(), 0);
    await takeBreak(page);
    // Same command used by the settings menu; opening settings first would already cancel the lap.
    await page.evaluate(() => window.KanshanReaderAgent.openChat());
    await page.locator('.ks-agent-panel').getByRole('textbox').waitFor();
    assert.equal(await resting.count(), 0);
    await page.locator('.ks-agent-panel textarea').fill('我读到哪儿了？');
    assert.equal(await page.locator('.ks-agent-panel textarea').inputValue(), '我读到哪儿了？');
  } finally { await page.close(); }
});

test('a drag picks up the moving pet and saves where the reader leaves it', async () => {
  const page = await openBook();
  try {
    const pet = page.locator('.ks-pet-button');
    const home = await pet.boundingBox();
    await takeBreak(page);
    await waitUntilMoving(page, home.x);
    const box = await pet.boundingBox();
    const end = {x:650, y:360};
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, {steps:8});
    await page.mouse.up();
    const placed = await pet.boundingBox();
    assert.equal(await page.locator('.ks-pet[data-resting]').count(), 0);
    assert.ok(Math.abs(placed.x + placed.width / 2 - end.x) < 10 && Math.abs(placed.y + placed.height / 2 - end.y) < 10);
    await page.reload();
    await page.locator('#open-reader').click();
    await page.waitForFunction(x => Math.abs(document.querySelector('.ks-pet-button').getBoundingClientRect().x - x) < 2, placed.x);
  } finally { await page.close(); }
});

test('a 300% pet on a narrow reduced-motion reader offers a still, dismissible break', async () => {
  const page = await openBook({viewport:{width:390,height:740}, reducedMotion:'reduce'});
  try {
    const counter = page.locator('.ks-counter');
    const first = await counter.innerText();
    const pet = page.locator('.ks-pet-button');
    const home = await pet.boundingBox();
    await takeBreak(page);
    const resume = page.locator('.ks-pet-bubble').getByRole('button', {name:'继续阅读'});
    await resume.waitFor();
    const reachable = await resume.evaluate(button => {
      const rect = button.getBoundingClientRect();
      return rect.x >= 0 && rect.y >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight &&
        button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
    });
    assert.ok(reachable, 'continue reading button is inside the viewport and hit-testable');
    assert.deepEqual(await pet.boundingBox(), home);
    await page.clock.fastForward(181000);
    assert.equal(await page.locator('.ks-pet').getAttribute('data-dwell'), null, 'the bubble clock pauses throughout the break');
    await resume.click();
    assert.equal(await page.locator('.ks-pet[data-resting]').count(), 0);
    assert.equal(await counter.innerText(), first);
    await page.clock.fastForward(5100);
    assert.equal(await page.locator('.ks-pet').getAttribute('data-dwell'), 'blow', 'the reading clock resumes');
  } finally { await page.close(); }
});
