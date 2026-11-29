const assert = require('node:assert/strict');
const {test} = require('node:test');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

test('a break remembers the sentence through navigation, reflow and reopening, and pauses reminders', async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROME_PATH || undefined});
  try {
    const page = await browser.newPage({viewport:{width:1060,height:760}, reducedMotion:'reduce'});
    await page.clock.install();
    const url = new URL(process.argv[2] || pathToFileURL(path.resolve(__dirname,'../index.html')));
    url.searchParams.set('sample','su-yang');
    url.searchParams.set('reader','1');
    await page.goto(url.href);
    await page.locator('.ks-next').click();
    await page.locator('.ks-follow').click();
    await page.locator('.ks-sentence-next').click();
    const highlighted = name => page.evaluate(key =>
      Array.from(CSS.highlights.get(key) || [], range => range.toString()).join(''), name);
    const original = await highlighted('ks-follow-sentence');
    assert.ok(original.trim());
    await page.locator('.ks-pet-button').click();
    await page.locator('.ks-pet-reminders').click();
    await page.locator('.ks-pet-break').click();
    const resume = page.getByRole('button',{name:'接着读',exact:true});
    assert.ok(await resume.isVisible());
    assert.ok(await page.locator('.ks-pet[data-resting]').isVisible());
    await page.clock.fastForward(600000);
    assert.ok(await page.locator('.ks-pet-bubble').isHidden());
    await page.locator('.ks-next').click();
    await page.locator('.ks-larger').click();
    await page.setViewportSize({width:390,height:760});
    await page.locator('.ks-exit').click();
    const another = new URL(url); another.searchParams.set('sample','lu-xun');
    await page.goto(another.href);
    await page.locator('.ks-reader[open]').waitFor();
    assert.ok(await resume.isHidden(), 'other articles do not inherit the break');
    await page.goto(url.href);
    await resume.click();
    const returned = await highlighted('ks-bookmark-return');
    assert.ok(returned.length && original.includes(returned), 'the same sentence returns in the narrow layout');
    assert.ok(await page.locator('.ks-pet-play-ball').isHidden());
    await page.clock.fastForward(2100);
    assert.equal(await highlighted('ks-bookmark-return'), '');
    await page.reload();
    await page.locator('.ks-reader[open]').waitFor();
    assert.ok(await resume.isHidden(), 'consuming a bookmark ends this break');
  } finally { await browser.close(); }
});
