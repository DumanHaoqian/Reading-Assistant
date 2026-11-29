const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { after, before, test } = require('node:test');
const { chromium } = require('playwright');

const entry = new URL(process.argv[2] || pathToFileURL(path.resolve(__dirname, '../index.html')));
entry.searchParams.set('reader', '1');
entry.searchParams.set('sample', 'su-yang');
let browser;
before(async () => { browser = await chromium.launch({executablePath: process.env.CHROME_PATH}); });
after(async () => { await browser?.close(); });

async function openCloset(page) {
  await page.locator('.ks-pet-button').click();
  await page.locator('.ks-pet-customize').click();
}
const readSkin = page => page.evaluate(() => window.KanshanAppearance.skin);
const plain = {hat:'none', top:'none', accessories:[]};
const full = {hat:'beret', top:'stripe', accessories:['scarf','glasses','mask']};
const savedName = '蓝白 & 午后';

test('a layered outfit can be saved, removed, and worn again after a reload', async () => {
  const context = await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  try {
    await context.addInitScript(() => localStorage.setItem('kanshan.pet.outfit', 'scarf'));
    const page = await context.newPage();
    await page.goto(entry.href);
    await openCloset(page);
    const option = (role, name) => page.getByRole(role, {name, exact:true});
    assert.ok(await option('checkbox', '围巾').isChecked(), 'the previous scarf migrates');
    await option('radio','贝雷帽').check();
    await option('radio','海魂衫').check();
    await option('checkbox','圆框眼镜').check();
    await option('checkbox','口罩').check();
    assert.deepEqual(await readSkin(page), full);
    await page.getByRole('textbox',{name:'搭配名称'}).fill(savedName);
    await option('button','保存搭配').click();
    await option('button','恢复原样').click();
    assert.deepEqual(await readSkin(page), plain);
    await page.reload();
    await openCloset(page);
    assert.deepEqual(await readSkin(page), plain, 'old outfit data does not override an explicitly cleared outfit');
    await option('button','穿上 ' + savedName).click();
    assert.deepEqual(await readSkin(page), full);
    await option('checkbox','口罩').uncheck();
    assert.deepEqual(await readSkin(page), {...full,accessories:['scarf','glasses']});
    await option('button','穿上 ' + savedName).click();
    assert.deepEqual(await readSkin(page), full, 'editing an outfit does not change its saved copy');
    await option('button','删除 ' + savedName).click();
    await page.reload();
    await openCloset(page);
    assert.deepEqual(await readSkin(page), full, 'removing a saved outfit keeps the worn clothes');
    assert.equal(await option('button','穿上 ' + savedName).count(), 0);
  } finally { await context.close(); }
});

test('combined clothing stays on during sleep, catch and return to the book', async () => {
  const page = await browser.newPage({reducedMotion:'reduce'});
  try {
    await page.goto(entry.href);
    await openCloset(page);
    for (const [role,name] of [['radio','毛线帽'],['radio','海魂衫'],['checkbox','围巾'],['checkbox','圆框眼镜'],['checkbox','口罩']]) {
      await page.getByRole(role, {name,exact:true}).check();
    }
    await page.locator('.ks-pet-back').click();
    await page.locator('.ks-pet-break').click();
    const scene = page.locator('.ks-pet .ks-fox');
    async function checkArt(phase, clip) {
      const root = scene.locator('.ks-break-scene');
      await page.locator('.ks-pet .ks-fox[data-break-phase="' + phase + '"]').waitFor();
      for (const item of ['beanie','stripe','scarf','glasses','mask']) {
        const layer = root.locator('image[data-skin-item="' + item + '"][href$="-' + clip + '.webp"]');
        await layer.waitFor();
        assert.ok(await layer.evaluate(async node => {
          const img = new Image();
          img.src = node.getAttribute('href');
          await img.decode();
          return img.naturalWidth > 0;
        }), item + ' has an offline ' + clip + ' sprite');
      }
    }
    await checkArt('nap','nap');
    await page.locator('.ks-pet-play-ball').click();
    await checkArt('ball','ball');
    await page.locator('.ks-pet-continue').click();
    await page.locator('.ks-fox[data-book-open]:not([data-break-phase])').waitFor();
    assert.deepEqual(await readSkin(page), {...full,hat:'beanie'});
  } finally { await page.close(); }
});

test('new outfits keep their layers when switching neckwear, saving, and taking a break', async () => {
  const page = await browser.newPage({viewport:{width:390,height:844}, reducedMotion:'reduce'});
  try {
    await page.goto(entry.href);
    await openCloset(page);
    const option = (role, name) => page.getByRole(role, {name, exact:true});
    const neckwear = name => option('checkbox',name);
    await option('radio','渔夫帽').check();
    await option('radio','鹅黄雨衣').check();
    await option('checkbox','头戴耳机').check();
    await option('checkbox','星星胸针').check();
    await neckwear('围巾').check();
    const poster = page.locator('.ks-pet-look');
    const visibleItems = root => root.locator('image[data-skin-item]').evaluateAll(nodes => nodes.map(n => n.dataset.skinItem));
    const scarfLook = await visibleItems(poster);
    assert.ok(scarfLook.indexOf('scarf') > scarfLook.indexOf('raincoat') && scarfLook.includes('raincoat'),
      'the scarf is layered above the raincoat on the closet preview');
    assert.ok(scarfLook.includes('headphones') && scarfLook.indexOf('headphones') < scarfLook.indexOf('bucket'),
      'the hat brim covers the headphone band');
    await neckwear('小领结').check();
    assert.equal(await neckwear('围巾').isChecked(), false);
    await neckwear('围巾').check();
    assert.equal(await neckwear('小领结').isChecked(), false);
    await neckwear('围巾').uncheck();
    assert.deepEqual(new Set((await readSkin(page)).accessories), new Set(['headphones','starpin']));
    await option('radio','工装背带裤').check();
    await neckwear('小领结').check();
    await option('textbox','搭配名称').fill('手作日');
    await option('button','保存搭配').click();
    await option('radio','针织开衫').check();
    assert.ok((await visibleItems(poster)).includes('cardigan'));
    await page.reload();
    await openCloset(page);
    await option('button','穿上 手作日').click();
    const expected = ['overalls','bucket','bowtie','headphones','starpin'].sort();
    assert.deepEqual((await visibleItems(poster)).sort(),expected);
    await page.locator('.ks-pet-back').click();
    await page.locator('.ks-pet-break').click();
    for (const phase of ['nap','ball']) {
      if (phase === 'ball') await page.locator('.ks-pet-play-ball').click();
      const layers = page.locator('.ks-pet .ks-fox[data-break-phase="' + phase + '"] .ks-break-wear');
      await layers.locator('image[href$="-' + phase + '.webp"]').first().waitFor();
      assert.deepEqual((await visibleItems(layers)).sort(),expected);
      await layers.locator('image').evaluateAll(images => Promise.all(images.map(node => {
        const img = new Image();
        img.src = node.getAttribute('href');
        return img.decode();
      })));
    }
    await page.locator('.ks-pet-continue').click();
    await page.locator('.ks-fox[data-book-open]:not([data-break-phase])').waitFor();
    assert.deepEqual((await visibleItems(page.locator('.ks-pet .ks-fox-body'))).sort(),expected);
  } finally { await page.close(); }
});
