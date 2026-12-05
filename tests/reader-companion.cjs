// node tests/reader-companion.cjs [entry URL], with Playwright and optional CHROME_PATH.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { after, before, test } = require('node:test');
const { chromium } = require('playwright');

const entry = new URL(process.argv[2] || pathToFileURL(path.resolve(__dirname, '../index.html')));
entry.searchParams.set('sample', 'su-yang');
let browser;
before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
});
after(async () => { await browser?.close(); });

// 高亮当前句: the reading ruler's way of following one sentence at a time (it used to be 跟读).
async function follow(page) {
  const toggle = page.locator('.ks-ruler-toggle');
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
  await page.locator('#ks-ruler-panel [data-ruler-mode="sentence"]').click();
  await toggle.click();
}
async function openBook(page) {
  await page.goto(entry.href);
  await page.locator('#open-reader').click();
  await page.locator('.ks-reader[open] .ks-pet-button').waitFor();
  await page.evaluate(() => document.fonts.ready);
}

async function enableRemindersFromMenu(page) {
  const toggle = page.locator('.ks-pet-reminders');
  if (await toggle.getAttribute('aria-pressed') === 'false') await toggle.click();
  await page.keyboard.press('Escape');
}

async function waitForReadingReminder(page) {
  await page.clock.fastForward(600000);
  await page.locator('.ks-pet-bubble').waitFor();
}

async function expectOutsideText(page, selector) {
  const blocking = await page.locator(selector).evaluate(el => {
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return 'attribute reports visible but box is empty';
    if (rect.left < -1 || rect.top < -1 || rect.right > innerWidth + 1 || rect.bottom > innerHeight + 1) {
      return 'outside viewport';
    }
    for (const body of document.querySelectorAll('.ks-leaf .ks-body')) {
      if (!body.getClientRects().length) continue;
      const text = body.getBoundingClientRect();
      if (rect.left < text.right && rect.right > text.left && rect.top < text.bottom && rect.bottom > text.top) {
        return 'overlaps a reading column';
      }
    }
    return null;
  });
  assert.equal(blocking, null, selector);
}

test('appearance preferences apply to both pets and mirrored eyes still look towards the pointer', async () => {
  const context = await browser.newContext({ viewport: { width: 1024, height: 740 }, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    await openBook(page);
    const pet = page.locator('.ks-pet-button');
    const panel = page.locator('.ks-pet-panel');
    const size = panel.locator('output');
    const larger = panel.getByRole('button', { name: '放大刘看山' });
    const smaller = panel.getByRole('button', { name: '缩小刘看山' });
    const initial = await pet.boundingBox();
    const source = page.locator('#open-reader');
    const sourceWidth = (await source.boundingBox()).width;
    await pet.click();
    await panel.getByRole('button', { name: '设置刘看山' }).click();
    await smaller.click();
    assert.equal(await size.innerText(), '75%');
    assert.ok(await smaller.isDisabled());
    assert.equal((await pet.boundingBox()).width, initial.width * .75);
    for (let percent = 100; percent <= 300; percent += 25) {
      await larger.click();
      assert.equal(await size.innerText(), percent + '%');
      assert.equal((await pet.boundingBox()).width, initial.width * percent / 100);
    }
    assert.ok(await larger.isDisabled());
    await panel.getByRole('button', { name: '左右镜像' }).click();
    await page.keyboard.press('Escape');
    assert.ok(await panel.getByRole('button', { name: '设置刘看山' }).evaluate(el => el === document.activeElement));
    await page.keyboard.press('Escape');
    assert.ok(await pet.evaluate(el => el === document.activeElement));
    // Move the pet to allow pointer positions on either side, then test at an edge.
    await dragPet(page, pet, 500, 360);
    for (const direction of [-1, 1]) {
      await page.mouse.move(500 + direction * 200, 360);
      await page.waitForFunction(sign => {
        const eye = document.querySelector('.ks-pet .ks-fox-eye[visibility="visible"]');
        if (!eye || eye.getScreenCTM().a >= 0) return false;
        const pupil = eye.querySelector('.ks-fox-pupil').getBoundingClientRect();
        const socket = eye.querySelector('.ks-fox-sclera').getBoundingClientRect();
        return sign * (pupil.left - socket.left) > .3;
      }, direction);
    }
    await dragPet(page, pet, 1022, 738);
    await expectInsideViewport(page, pet);
    await pet.click();
    await panel.getByRole('button', { name: '设置刘看山' }).click();
    await expectInsideViewport(page, panel);
    await page.locator('.ks-exit').click();
    await page.reload();
    assert.equal((await source.boundingBox()).width, sourceWidth * 3);
    assert.ok(await source.evaluate(el => getComputedStyle(el.querySelector('.ks-pet-sprite')).transform.startsWith('matrix(-1,')));
    await source.click();
    await pet.click();
    await panel.getByRole('button', { name: '设置刘看山' }).click();
    assert.equal(await size.innerText(), '300%');
    assert.equal(await panel.getByRole('button', { name: '左右镜像' }).getAttribute('aria-pressed'), 'true');
    for (let percent = 275; percent >= 100; percent -= 25) {
      await smaller.click();
      assert.equal(await size.innerText(), percent + '%');
    }
    await panel.getByRole('button', { name: '左右镜像' }).click();
    assert.equal((await pet.boundingBox()).width, initial.width);
    assert.equal(await pet.locator('.ks-pet-sprite').evaluate(el => getComputedStyle(el).transform), 'none');
  } finally { await context.close(); }
});

test('changing the docked pet size preserves the passage and all controls on a narrow phone', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    await page.clock.install();
    await openBook(page);
    await page.locator('.ks-next').click();
    await follow(page);
    const content = page.locator('.ks-leaf .ks-body').first();
    const counter = page.locator('.ks-counter');
    const pet = page.locator('.ks-pet-button');
    const initial = { text: await content.textContent(), pages: await counter.textContent(), width: (await pet.boundingBox()).width };
    const selectedText = () => page.evaluate(() => [...CSS.highlights.get('ks-follow-sentence')].map(range => range.toString()).join(''));
    const following = await selectedText();
    assert.ok(following.trim());
    await pet.click();
    await page.locator('.ks-pet-customize').click();
    const larger = page.locator('.ks-pet-larger');
    await larger.dblclick();
    assert.equal(await page.locator('.ks-pet-appearance output').innerText(), '150%');
    assert.equal(await content.textContent(), initial.text);
    assert.equal(await counter.textContent(), initial.pages);
    for (let percent = 175; percent <= 300; percent += 25) await larger.click();
    assert.ok(await larger.isDisabled());
    assert.equal((await pet.boundingBox()).width, initial.width * 3);
    const preview = page.locator('.ks-pet-look img');
    const cropped = await preview.evaluate(img => {
      const box = img.getBoundingClientRect(), stage = img.closest('.ks-pet-look').getBoundingClientRect();
      return box.top < stage.top - 1 || box.bottom > stage.bottom + 1 ||
        box.left < stage.left - 1 || box.right > stage.right + 1;
    });
    assert.equal(cropped, false, 'the preview fits its frame at 300%');
    await page.locator('.ks-pet-back').click();
    await enableRemindersFromMenu(page);
    await waitForReadingReminder(page);
    await expectOutsideText(page, '.ks-pet-button');
    await expectOutsideText(page, '.ks-pet-bubble');
    const visible = await selectedText();
    assert.ok(visible.trim() && (following.includes(visible) || visible.includes(following)),
      'the followed sentence is still visible after the book repaginates');
    for (const selector of ['.ks-progress-slider', '.ks-sentence-next', '.ks-larger']) {
      const control = page.locator(selector);
      await expectInsideViewport(page, control);
      const hit = await control.evaluate(node => {
        const rect = node.getBoundingClientRect();
        return node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      });
      assert.ok(hit, selector + ' remains reachable with a large pet and visible reminder');
    }
  } finally { await context.close(); }
});

test('a 300% pet leaves both turn buttons and multiple lines of text visible in landscape', async () => {
  const page = await browser.newPage({ viewport: { width: 740, height: 400 }, reducedMotion: 'reduce' });
  try {
    await page.addInitScript(() => localStorage.setItem('kanshan.pet.size', '300'));
    await openBook(page);
    const counter = page.locator('.ks-counter');
    const start = await counter.innerText();
    const pet = page.locator('.ks-pet-button');
    assert.ok((await pet.boundingBox()).width > 200);
    await page.getByRole('button', { name: '往后翻页' }).click({ timeout: 2500 });
    assert.notEqual(await counter.innerText(), start);
    const visibleLines = await page.locator('.ks-leaf .ks-body').first().evaluate(body => {
      const box = body.getBoundingClientRect();
      const text = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
      const rows = new Set();
      while (text.nextNode()) {
        if (!text.currentNode.textContent.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(text.currentNode);
        for (const rect of range.getClientRects()) {
          if (rect.top >= box.top && rect.bottom <= box.bottom) rows.add(Math.round(rect.top));
        }
      }
      return rows.size;
    });
    assert.ok(visibleLines >= 3, 'at least three complete text lines remain visible');
    await page.getByRole('button', { name: '往前翻页' }).click({ timeout: 2500 });
    assert.equal(await counter.innerText(), start);
  } finally { await page.close(); }
});

test('appearance changes update the actual artwork, menu preview and already-open article tabs', async () => {
  const context = await browser.newContext({ viewport: { width: 1040, height: 740 }, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage(), other = await context.newPage();
    await openBook(page);
    await openBook(other);
    const feed = await context.newPage();
    await feed.goto(new URL('home.html', entry).href);
    await page.bringToFront();
    await page.locator('.ks-pet-button').click();
    await page.locator('.ks-pet-customize').click();
    const preview = page.locator('.ks-pet-look img');
    await preview.evaluate(img => img.decode());
    const original = await preview.boundingBox();
    const artwork = other.locator('.ks-pet-button .ks-fox');
    const otherWidth = (await artwork.boundingBox()).width;
    for (let percent = 125; percent <= 300; percent += 25) await page.locator('.ks-pet-larger').click();
    await page.locator('.ks-pet-mirror').click();
    assert.equal((await preview.boundingBox()).width, original.width * 3);
    assert.ok(await preview.evaluate(el => getComputedStyle(el).transform.startsWith('matrix(-1,')));
    assert.equal(await preview.evaluate(el => el.parentElement.getAnimations().length), 0);
    await other.waitForFunction(width => {
      const svg = document.querySelector('.ks-pet-button .ks-fox');
      return svg.getBoundingClientRect().width === width && svg.getScreenCTM().a < 0;
    }, otherWidth * 3);
    if (entry.protocol !== 'file:') {
      // file: storage sharing between different HTML files is browser dependent.
      await feed.waitForFunction(() => {
        const img = document.querySelector('.home-pet img');
        return img.complete && img.src.endsWith('/official-idle-poster.webp') &&
          getComputedStyle(img).transform.startsWith('matrix(-1,');
      });
    }
    await other.locator('.ks-pet-button').click();
    await other.locator('.ks-pet-customize').click();
    for (let percent = 275; percent >= 100; percent -= 25) await other.locator('.ks-pet-smaller').click();
    await other.locator('.ks-pet-mirror').click();
    await page.waitForFunction(() => document.querySelector('.ks-pet-appearance output').textContent === '100%' &&
      document.querySelector('.ks-pet-mirror').getAttribute('aria-pressed') === 'false');
    assert.equal((await preview.boundingBox()).width, original.width);
    if (entry.protocol !== 'file:') await feed.locator('.home-pet img[src="assets/companion.png"]').waitFor({state: 'attached'});
  } finally { await context.close(); }
});

test('trying on outfits updates the mirrored artwork and preserves the current passage', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' });
  try {
    await context.addInitScript(() => {
      localStorage.setItem('kanshan.pet.size', '300');
      localStorage.setItem('kanshan.pet.mirrored', 'true');
    });
    const page = await context.newPage(), other = await context.newPage();
    const home = entry.protocol === 'file:' ? null : await context.newPage();
    if (home) await home.goto(new URL('home.html', entry).href);
    await openBook(other);
    await openBook(page);
    await page.locator('.ks-next').click();
    await follow(page);
    const followedText = () => page.evaluate(() => [...CSS.highlights.get('ks-follow-sentence')].map(r => r.toString()).join(''));
    const sentence = await followedText();
    const counter = await page.locator('.ks-counter').innerText();
    assert.ok(sentence.trim());
    await page.locator('.ks-pet-button').click();
    await page.getByRole('button', { name: '设置刘看山', exact: true }).click();
    const outfit = name => page.getByRole('radio', { name, exact: true });
    assert.ok(await outfit('原样').isChecked());
    const face = other.locator('.ks-pet-button .ks-fox[data-book-open][data-clip="idle"][data-frame="0"]');
    await face.waitFor();
    // Compare the chest only, excluding the tracking eyes and the page behind the character.
    async function chestPixels() {
      await other.bringToFront();
      await face.evaluate(async svg => {
        for (const layer of svg.querySelectorAll('.ks-fox-image, .ks-fox-garment[href]')) {
          const art = new Image();
          art.src = layer.getAttribute('href');
          await art.decode();
        }
        // A storage event updates the SVG attributes before Chrome repaints its <use> copy.
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      const { x, y, width, height } = await face.boundingBox();
      return other.screenshot({ clip: {
        x: Math.round(x + width * .45), y: Math.round(y + height * .52),
        width: Math.round(width * .12), height: Math.round(height * .14),
      } });
    }
    const plain = await chestPixels();
    let scarf;
    for (const [label, id] of [['围巾', 'scarf'], ['马甲', 'vest']]) {
      if (id === 'vest') await outfit('围巾').press('ArrowRight');
      else await outfit(label).check();
      assert.ok(await outfit(label).isChecked());
      const preview = page.locator('.ks-pet-look img[src$="wardrobe-' + id + '-poster.webp"]');
      await preview.waitFor();
      await preview.evaluate(img => img.decode());
      if (home) {
        const feedArt = home.locator('.home-pet img[src$="wardrobe-' + id + '-poster.webp"]');
        await feedArt.waitFor();
        await feedArt.evaluate(img => img.decode());
      }
      const garment = face.locator('.ks-fox-garment[href$="wardrobe-' + id + '-idle.webp"]');
      await garment.waitFor();
      assert.ok(await garment.evaluate(layer => layer.getScreenCTM().a < 0));
      const pixels = await chestPixels();
      assert.ok(!pixels.equals(plain), label + ' is drawn on the character');
      if (scarf) assert.ok(!pixels.equals(scarf), 'the two outfits are visibly different');
      else scarf = pixels;
    }
    assert.equal(await followedText(), sentence);
    assert.equal(await page.locator('.ks-counter').innerText(), counter);

    await other.reload();
    const restored = other.locator('#open-reader .ks-fox-garment[href$="wardrobe-vest-idle.webp"]');
    await restored.waitFor();
    await other.locator('#open-reader').click();
    await face.locator('.ks-fox-garment[href$="wardrobe-vest-idle.webp"]').waitFor();
    await outfit('原样').check();
    await face.locator('.ks-fox-garment[display="none"]:not([href])').waitFor({state: 'attached'});
    const deadline = Date.now() + 2500;
    let restoredPixels;
    do {
      restoredPixels = await chestPixels();
    } while (!restoredPixels.equals(plain) && Date.now() < deadline);
    assert.ok(restoredPixels.equals(plain), 'removing the outfit restores the original fur');
  } finally { await context.close(); }
});

test('toggling mirror previews a hop towards the new facing direction', async () => {
  const context = await browser.newContext({ reducedMotion: 'no-preference' });
  try {
    const page = await context.newPage();
    // A previous release saved this preference. Only the system setting now controls motion.
    await page.addInitScript(() => localStorage.setItem('kanshan.pet.quiet', 'true'));
    await openBook(page);
    await page.locator('.ks-pet-button').click();
    await page.locator('.ks-pet-customize').click();
    const mirror = page.locator('.ks-pet-mirror');
    for (const direction of [-1, 1]) {
      await mirror.click();
      const offset = await page.locator('.ks-pet-look span').evaluate(el => {
        const animation = el.getAnimations()[0];
        animation.pause();
        animation.currentTime = animation.effect.getTiming().duration * .42;
        const face = el.getBoundingClientRect();
        const frame = el.parentElement.getBoundingClientRect();
        return (face.left + face.right - frame.left - frame.right) / 2;
      });
      assert.ok(direction * offset > 12, 'the visible preview moves in the direction the nose points');
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mirror.click();
    assert.equal(await page.locator('.ks-pet-look span').evaluate(el => el.getAnimations().length), 0);
  } finally { await context.close(); }
});

test('the greeting plays the full published clip and returns to the official idle artwork', async () => {
  const context = await browser.newContext({ reducedMotion: 'no-preference' });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => localStorage.setItem('kanshan.pet.outfit', 'scarf'));
    await page.goto(entry.href);
    const pet = page.locator('#open-reader');
    const waving = pet.locator('.ks-fox[data-clip="wave"]');
    await pet.hover();
    await waving.waitFor();
    assert.match(await waving.locator('.ks-fox-image').getAttribute('href'), /official-wave\.webp$/);
    // The original wave's raised-hand pose occurs after the UI greeting trigger has ended.
    await page.waitForFunction(() => Number(document.querySelector('#open-reader .ks-fox[data-clip="wave"]')?.dataset.frame) >= 45);
    const aligned = await waving.evaluate(svg => {
      const body = svg.querySelector('.ks-fox-image'), garment = svg.querySelector('.ks-fox-garment');
      return garment.getAttribute('href').endsWith('/wardrobe-scarf-wave.webp') &&
        ['x', 'y', 'width', 'height'].every(attr => body.getAttribute(attr) === garment.getAttribute(attr));
    });
    assert.ok(aligned, 'the scarf displays the same waving frame as the character');
    await pet.locator('.ks-fox[data-clip="idle"]').waitFor({timeout: 4000});
    assert.match(await pet.locator('.ks-fox-image').getAttribute('href'), /official-idle\.webp$/);
  } finally { await context.close(); }
});

test('pet settings, timed reminders and page turns work without disrupting book controls', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });
  try {
    const page = await context.newPage();
    await page.clock.install();
    await openBook(page);
    const pet = page.locator('.ks-pet-button');
    const settings = page.locator('.ks-pet-panel');
    const bubble = page.locator('.ks-pet-bubble');
    const pop = page.locator('.ks-pet-pop');
    const counter = page.locator('.ks-counter');
    const first = await counter.textContent();
    await expectOutsideText(page, '.ks-pet-button');
    await pet.click();
    assert.ok(await settings.isVisible());
    assert.equal(await settings.getByRole('button', { name: /安静模式|预览提醒/ }).count(), 0);
    assert.equal(await settings.locator('.ks-pet-reminders').getAttribute('aria-pressed'), 'false');
    await page.keyboard.press('ArrowRight');
    assert.equal(await counter.textContent(), first);
    await page.keyboard.press('Escape');
    assert.ok(await settings.isHidden());
    assert.ok(await page.locator('.ks-reader[open]').isVisible());
    assert.ok(await pet.evaluate(el => document.activeElement === el));

    await pet.click();
    await settings.getByRole('button', {name: '摸摸头'}).click();
    assert.ok(await settings.isHidden());
    assert.equal(await page.locator('.ks-pet').getAttribute('data-pose'), 'nuzzle');
    await page.locator('.ks-pet[data-pose="read"] .ks-fox[data-book-open]').waitFor();

    // The menu reads in groups: reading, talking, company, settings.
    await pet.click();
    const groups = await settings.locator('.ks-pet-group').evaluateAll(all => all.map(group =>
      [group.getAttribute('aria-label'), [...group.children].map(item => item.className.replace('ks-pet-', ''))]));
    assert.deepEqual(groups, [['读书', ['resume', 'checkin', 'box']], ['对话', ['chat']],
      ['陪伴', ['break', 'nuzzle', 'reminders']], ['设置', ['customize']]]);
    assert.equal(await settings.locator('.ks-pet-resume').innerText(), '接着读');
    assert.match(await settings.locator('.ks-pet-checkin').innerText(), /^考考我/);
    // 接着读 goes back to the ruler's bookmark; with none yet the ruler shows how to leave one.
    await settings.locator('.ks-pet-resume').click();
    assert.ok(await settings.isHidden());
    assert.ok(await page.locator('#ks-ruler-panel').isVisible());
    assert.ok(await page.locator('.ks-sentence-nav').isHidden(), 'it does not start following a sentence');
    await page.locator('.ks-ruler-toggle').click();
    await pet.click();
    await enableRemindersFromMenu(page);
    await waitForReadingReminder(page);
    await expectOutsideText(page, '.ks-pet-bubble');
    await page.locator('.ks-next').click();
    assert.notEqual(await counter.textContent(), first);
    assert.ok(await bubble.isHidden());
    assert.ok(await pop.isVisible(), 'the user sees a pop on the same turn');
    assert.equal(await page.locator('.ks-pet').getAttribute('data-pose'), 'hop');
    await pop.waitFor({ state: 'hidden' });
    await page.locator('.ks-prev').click();
    assert.ok(await pop.isHidden(), 'ordinary turns do not burst an absent bubble');
    await waitForReadingReminder(page);
    await bubble.locator('.ks-pet-dismiss').click();
    assert.ok(await bubble.isHidden());
    await page.locator('.ks-contents-toggle').click();
    await page.locator('.ks-contents-list button').last().click();
    assert.notEqual(await counter.textContent(), first);
    await page.locator('.ks-exit').click();
    assert.ok(await page.locator('.ks-reader').isHidden());
    assert.ok(await page.locator('#open-reader').isVisible());
  } finally { await context.close(); }
});

async function center(locator) {
  const box = await locator.boundingBox();
  assert.ok(box, 'the pet is visible');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function dragPet(page, locator, x, y) {
  const start = await center(locator);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 8 });
  await page.mouse.up();
}

function expectNear(actual, expected, tolerance = 3) {
  for (const axis of ['x', 'y']) {
    assert.ok(Math.abs(actual[axis] - expected[axis]) <= tolerance,
      `${axis}: expected ${actual[axis]} to be within ${tolerance} of ${expected[axis]}`);
  }
}

async function expectInsideViewport(page, locator) {
  await locator.waitFor({ state: 'visible', timeout: 2500 });
  const box = await locator.boundingBox();
  const { width, height } = page.viewportSize();
  assert.ok(box && box.x >= -1 && box.y >= -1 &&
    box.x + box.width <= width + 1 && box.y + box.height <= height + 1,
    `cropped control in ${width}×${height}: ${JSON.stringify(box)}`);
}

test('both pets move across the viewport, retain separate positions and accept keyboard moves', async () => {
  const context = await browser.newContext({ viewport: { width: 1030, height: 740 } });
  try {
    const page = await context.newPage();
    await page.clock.install();
    await page.goto(entry.href);
    const sourcePet = page.locator('#open-reader'), bookPet = page.locator('.ks-pet-button');
    await dragPet(page, sourcePet, 380, 240);
    expectNear(await center(sourcePet), {x: 380, y: 240});
    assert.ok(await page.locator('.ks-reader').isHidden());
    await sourcePet.focus();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowLeft');
    const sourcePosition = await center(sourcePet);
    assert.ok(sourcePosition.x < 378 && sourcePosition.y < 238);
    await page.keyboard.press('Enter');
    await bookPet.waitFor();
    await dragPet(page, bookPet, 700, 420);
    expectNear(await center(bookPet), {x: 700, y: 420});
    assert.ok(await page.locator('.ks-pet-panel').isHidden(), 'drag must not toggle settings');
    const counter = await page.locator('.ks-counter').textContent();
    await bookPet.focus();
    await page.keyboard.press('Alt+ArrowRight');
    await page.keyboard.press('Alt+ArrowDown');
    const bookPosition = await center(bookPet);
    assert.ok(bookPosition.x > 702 && bookPosition.y > 422);
    assert.equal(await page.locator('.ks-counter').textContent(), counter);
    await page.locator('.ks-exit').click();
    await page.reload();
    expectNear(await center(sourcePet), sourcePosition);
    await sourcePet.click();
    expectNear(await center(bookPet), bookPosition);
    await page.setViewportSize({width: 750, height: 570});
    await page.waitForFunction(() => document.querySelector('.ks-pet-button').getBoundingClientRect().x < 570);
    expectNear(await center(bookPet), {x: bookPosition.x * 750 / 1030, y: bookPosition.y * 570 / 740}, 16);
    for (const [x, y] of [[1, 1], [749, 1], [749, 569], [1, 569]]) {
      await dragPet(page, bookPet, x, y);
      expectNear(await center(bookPet), {x, y}, 62);
      await expectInsideViewport(page, bookPet);
      await bookPet.click();
      await expectInsideViewport(page, page.locator('.ks-pet-panel'));
      await enableRemindersFromMenu(page);
      await waitForReadingReminder(page);
      await expectInsideViewport(page, page.locator('.ks-pet-bubble'));
      await page.locator('.ks-pet-dismiss').click();
      await page.locator('.ks-next').click();
    }
  } finally { await context.close(); }
});

test('the visible eye in the official three-quarter pose tracks even a stationary pointer', async () => {
  const context = await browser.newContext({viewport: {width: 1120, height: 800}});
  try {
    const page = await context.newPage();
    await page.goto(entry.href);
    // Compare the original eye pixels with their resting location in this frame.
    // A tilt of the whole figure leaves their relative offset unchanged.
    function eyesLookToward({host, signX, signY}) {
      const eyes = Array.from(document.querySelectorAll(host + ' .ks-fox-eye[visibility="visible"]'));
      return eyes.length > 0 && eyes.every(eye => {
        const socket = eye.querySelector('.ks-fox-sclera').getBoundingClientRect();
        const pupil = eye.querySelector('.ks-fox-pupil').getBoundingClientRect();
        if (!socket.width || !socket.height || !pupil.width || !pupil.height) return false;
        const x = (pupil.left + pupil.width / 2 - socket.left) / socket.width - .5;
        const y = (pupil.top + pupil.height / 2 - socket.top) / socket.height - .5;
        return Math.abs(x) < .5 && Math.abs(y) < .5 &&
          (!signX || x * signX > .035) && (!signY || y * signY > .035);
      });
    }
    for (const [host, button, x, y] of [
      ['#open-reader', '#open-reader', 630, 490],
      ['.ks-pet', '.ks-pet-button', 330, 230],
    ]) {
      const handle = page.locator(button);
      await dragPet(page, handle, x, y);
      for (const [signX, signY] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        await page.mouse.move(x + 220 * signX, y + 170 * signY);
        await page.waitForFunction(eyesLookToward, {host, signX, signY}, {timeout: 2000});
      }
      // Wait beyond the landing/greeting animations without moving the pointer.
      await page.waitForTimeout(850);
      await page.waitForFunction(eyesLookToward, {host, signX: 1, signY: 1}, {timeout: 2000});
      // The pointer stays still while the character moves past it via the keyboard.
      const position = await center(handle);
      await handle.focus();
      await page.mouse.move(position.x + 50, position.y - 65);
      await page.waitForFunction(eyesLookToward, {host, signX: 1, signY: -1}, {timeout: 2000});
      const right = host === '#open-reader' ? 'Shift+ArrowRight' : 'Alt+Shift+ArrowRight';
      for (let index = 0; index < 3; index++) await page.keyboard.press(right);
      await page.waitForFunction(eyesLookToward, {host, signX: -1, signY: -1}, {timeout: 2000});
      if (host === '#open-reader') await handle.click();
    }
  } finally { await context.close(); }
});

test('a single touch on the large landscape pet opens only the reader', async () => {
  const page = await browser.newPage({viewport: {width: 740, height: 390}, hasTouch: true});
  try {
    await page.addInitScript(() => {
      localStorage.setItem('kanshan.pet.size', '300');
      localStorage.setItem('kanshan.pet.mirrored', 'true');
    });
    const url = new URL(entry);
    url.searchParams.set('sample', 'article-2082792378637758790');
    await page.goto(url.href);
    await page.locator('#open-reader').tap();
    await page.locator('.ks-reader[open]').waitFor();
    const panel = page.locator('.ks-pet-panel');
    assert.ok(await panel.isHidden(), 'the touch that opened the book does not also open pet settings');
    const counter = page.locator('.ks-counter');
    const first = await counter.innerText();
    await page.locator('.ks-next').tap();
    assert.notEqual(await counter.innerText(), first);
    await page.locator('.ks-pet-button').tap();
    assert.ok(await panel.isVisible(), 'a new touch on the companion opens settings once');
  } finally { await page.close(); }
});

test('real touch drags move vertically without opening, scrolling or turning a page', async () => {
  const context = await browser.newContext({viewport: {width: 390, height: 740}, isMobile: true, hasTouch: true});
  try {
    const page = await context.newPage();
    const input = await context.newCDPSession(page);
    async function stroke(locator, to, cancel = false) {
      const start = await center(locator);
      const send = (type, points) => input.send('Input.dispatchTouchEvent', {type, touchPoints: points});
      await send('touchStart', [start]);
      await send('touchMove', [{x: (start.x + to.x) / 2, y: (start.y + to.y) / 2}]);
      await send('touchMove', [to]);
      await send(cancel ? 'touchCancel' : 'touchEnd', []);
    }
    await page.goto(entry.href);
    const sourcePet = page.locator('#open-reader'), bookPet = page.locator('.ks-pet-button');
    await stroke(sourcePet, {x: 110, y: 265});
    expectNear(await center(sourcePet), {x: 110, y: 265}, 5);
    assert.equal(await page.evaluate(() => scrollY), 0);
    assert.ok(await page.locator('.ks-reader').isHidden());
    await stroke(sourcePet, {x: 230, y: 490}, true);
    expectNear(await center(sourcePet), {x: 110, y: 265}, 5);
    await sourcePet.tap();
    const counter = await page.locator('.ks-counter').textContent();
    await stroke(bookPet, {x: 90, y: 115});
    expectNear(await center(bookPet), {x: 90, y: 115}, 5);
    assert.equal(await page.locator('.ks-counter').textContent(), counter);
    assert.ok(await page.locator('.ks-pet-panel').isHidden());
    await bookPet.tap();
    await expectInsideViewport(page, page.locator('.ks-pet-panel'));
  } finally { await context.close(); }
});

test('small screens and reduced motion keep both the reminder and reading controls usable', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    await page.clock.install();
    await openBook(page);
    const fox = page.locator('.ks-pet-button .ks-fox');
    await page.waitForFunction(() => document.querySelector('.ks-pet-button .ks-fox').dataset.frame === '0');
    await page.waitForTimeout(180);
    assert.equal(await fox.getAttribute('data-frame'), '0', 'reduced motion holds the official resting pose');
    const book = fox.locator('.ks-fox-book');
    await book.waitFor();
    // Track the moving sheet's actual geometry, including transient changes between clicks.
    const sheet = book.locator('.ks-book-sheet');
    await sheet.evaluate(path => {
      window.bookMotionChanges = 0;
      new MutationObserver(records => { window.bookMotionChanges += records.length; })
        .observe(path, {attributes: true, attributeFilter: ['d', 'transform']});
    });
    await page.locator('.ks-next').click();
    await page.locator('.ks-prev').click();
    assert.ok(await book.isVisible(), 'the static reading pose still holds the open book');
    assert.ok(await sheet.isHidden(), 'no sheet is suspended in the air');
    assert.equal(await page.evaluate(() => window.bookMotionChanges), 0, 'reduced motion skips the curl');
    assert.equal(await fox.locator('.ks-fox-eye[visibility="visible"]').count(), 1,
      'the official three-quarter resting view has one visible eye');
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 740 });
      await expectOutsideText(page, '.ks-pet-button');
      await page.locator('.ks-pet-button').click();
      await enableRemindersFromMenu(page);
      await waitForReadingReminder(page);
      await expectOutsideText(page, '.ks-pet-bubble');
      await page.locator('.ks-next').click();
      assert.ok(await page.locator('.ks-pet-bubble').isHidden());
      assert.ok(await page.locator('.ks-pet-pop').isHidden(), 'reduced motion still acknowledges the turn');
    }
  } finally { await context.close(); }
});

test('focus reminders count foreground reading time and the visible spread, once per page', async () => {
  const context = await browser.newContext({ viewport: { width: 900, height: 700 } });
  try {
    const page = await context.newPage();
    await page.clock.install();
    await openBook(page);
    const bubble = page.locator('.ks-pet-bubble');
    await page.clock.fastForward(600000);
    assert.ok(await bubble.isHidden(), 'a reminder requires opt-in');
    await page.locator('.ks-pet-button').click();
    await page.locator('.ks-pet-reminders').click();
    // Browsers in headless mode keep tabs visible. Deliver the same visibility events
    // that backgrounding and foregrounding the document would produce.
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    if (await page.locator('.ks-pet-panel').isVisible()) await page.keyboard.press('Escape');
    await page.clock.fastForward(600000);
    assert.ok(await bubble.isHidden(), 'time in a background tab does not count');
    await page.evaluate(() => {
      delete document.hidden;
      delete document.visibilityState;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const duration = 180000;
    await page.clock.fastForward(duration - 2000);
    assert.ok(await bubble.isHidden(), 'three full minutes of foreground reading on this spread');
    await page.clock.fastForward(4000);
    // The prompt follows the pop and Kanshan's glance back at the book.
    await bubble.waitFor({timeout: 3000});
    assert.equal(await bubble.locator('[role="status"]').textContent(), '我们接着这句读吧');
    await page.locator('.ks-pet-dismiss').click();
    await page.clock.fastForward(duration * 2);
    assert.ok(await bubble.isHidden(), 'dismissal silences the current spread');
    await page.locator('.ks-next').click();
    assert.ok(await bubble.isHidden());
    await page.clock.fastForward(600000);
    await bubble.waitFor({timeout: 3000});
    await page.locator('.ks-exit').click();
    await openBook(page);
    await page.locator('.ks-pet-button').click();
    assert.equal(await page.locator('.ks-pet-reminders').getAttribute('aria-pressed'), 'true');
  } finally { await context.close(); }
});

test('Kanshan blows a bubble after five seconds on a spread, lets it go on a turn and pops it at three minutes', async () => {
  const context = await browser.newContext({ viewport: { width: 1100, height: 800 }, reducedMotion: 'no-preference' });
  try {
    const page = await context.newPage();
    await page.clock.install();
    await openBook(page);
    const pet = page.locator('.ks-pet');
    const radius = () => page.evaluate(() => {
      const bubble = document.querySelector('.ks-pet .ks-bubble');
      return bubble.getAttribute('display') === 'none' ? 0 : Number(bubble.querySelector('.ks-bubble-film').getAttribute('rx'));
    });
    await page.clock.fastForward(3000);
    assert.equal(await pet.getAttribute('data-dwell'), null, 'he settles in before blowing');
    await page.clock.fastForward(3000);
    assert.equal(await pet.getAttribute('data-dwell'), 'blow');
    // Fast-forward lands at the start of the blowing animation. Check the rendered
    // radius during each following inhale, away from the frame boundary.
    const after = async ms => {
      await page.clock.fastForward(ms - 32);
      await page.clock.runFor(32);
      return radius();
    };
    const first = await after(650 + 2200 + 150);
    // The growth curve reaches 88 (of a 192-unit frame) where that fits; docked in
    // the corner it is scaled to the room in front of his nose.
    const k = await page.evaluate(() => Number(document.querySelector('.ks-pet .ks-bubble').dataset.full) / 88);
    assert.ok(k > .4 && k <= 1, `full-size scale: ${k}`);
    const inhaling = await after(300);
    const second = await after(2200 - 300);
    const fifth = await after(3 * 2200);
    const tenth = await after(5 * 2200);
    assert.ok(Math.abs(first - 20 * k) < .5, `first breath: ${first}`);
    assert.equal(inhaling, first, 'the bubble holds its size during the inhale');
    assert.ok(Math.abs(second - first - 5 * k) < .5, `second breath added ${second - first}`);
    assert.ok(Math.abs(fifth - 40 * k) < .5 && Math.abs(tenth - 50 * k) < .5, `breaths five and ten: ${fifth}, ${tenth}`);

    // The near end stays at the corner of the mouth, inside the jaw line.
    const gap = await page.evaluate(() => {
      const svg = document.querySelector('.ks-pet .ks-fox');
      const body = svg.querySelector('.ks-bubble-body');
      const {e, f} = body.transform.baseVal.consolidate().matrix;
      const reach = Number(body.querySelector('.ks-bubble-film').getAttribute('rx'));
      // The sprite may have advanced one frame since the bubble was drawn.
      const frame = Number(svg.dataset.frame), anchors = window.KanshanMouth.idle;
      return Math.min(...[frame, (frame + anchors.length - 1) % anchors.length].map(index =>
        Math.hypot(e - anchors[index][0], f - anchors[index][1]) - reach));
    });
    assert.ok(gap < 0, 'the bubble overlaps the lip instead of floating beside it: ' + gap);

    // About one and three minutes into the spread, the same bubble is still growing.
    const middle = await after(32000);
    const late = await after(113000);
    assert.ok(middle > tenth && late > middle && late >= 85 * k && late <= 88 * k, `bubble radii: ${tenth}, ${middle}, ${late}`);
    // Full grown, it hangs in front of his nose, never up over his head, and
    // stays inside the window.
    const placed = await page.evaluate(() => {
      const bubble = document.querySelector('.ks-pet .ks-bubble');
      const angle = bubble.querySelector('.ks-bubble-body').transform.baseVal.consolidate().matrix;
      const box = bubble.querySelector('.ks-bubble-film').getBoundingClientRect();
      return { angle: Math.atan2(angle.b, angle.a) * 180 / Math.PI,
        inside: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight };
    });
    assert.ok(placed.angle >= -15 && placed.angle <= 96, `bubble direction: ${placed.angle}°`);
    assert.ok(placed.inside, 'the full bubble stays inside the window');

    await page.locator('.ks-next').click();
    assert.equal(await pet.getAttribute('data-dwell'), null, 'a page turn lets the bubble go');
    await page.waitForFunction(() => document.querySelector('.ks-pet .ks-bubble').getAttribute('display') === 'none',
      null, {timeout: 2000});

    await page.clock.fastForward(182000);
    assert.equal(await pet.getAttribute('data-dwell'), 'pop');
    await page.waitForTimeout(1500);
    assert.equal(await radius(), 0);
    assert.ok(await page.locator('.ks-pet-bubble').isHidden(), 'without 专注提醒 the bubble pops quietly');
  } finally { await context.close(); }
});

test('voluntary recall follows the selected chapter and returns keyboard focus without moving the spread', async () => {
  for (const [sample, hasChapters] of [['d-opsd', true], ['answer-2015846048724181278', false]]) {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    try {
      const url = new URL(entry.href);
      url.searchParams.set('sample', sample);
      const page = await context.newPage();
      await page.goto(url.href);
      await page.locator('#open-reader').click();
      const ribbon = page.locator('.ks-contents-toggle');
      let expectedHeading;
      if (hasChapters) {
        await ribbon.click();
        const chapter = page.locator('.ks-contents-list button').last();
        expectedHeading = await chapter.textContent();
        await chapter.click();
      } else {
        assert.ok(await ribbon.isHidden());
      }
      const counter = page.locator('.ks-counter');
      const before = await counter.textContent();
      const pet = page.locator('.ks-pet-button'), trigger = page.locator('.ks-pet-checkin');
      const question = page.locator('.ks-pet-question');
      await pet.click();
      assert.ok(await question.isHidden(), 'opening the pet alone does not ask a question');
      await trigger.click();
      assert.ok(await question.evaluate(el => el === document.activeElement));
      const prompt = await question.textContent();
      if (hasChapters) assert.ok(prompt.includes(expectedHeading));
      else assert.equal(prompt, '刚才读到的内容里，你记住了哪一个要点？');
      await page.keyboard.press('Escape');
      assert.ok(await trigger.evaluate(el => el === document.activeElement));
      await page.keyboard.press('Enter');
      await page.keyboard.press('ArrowDown');
      assert.ok(await page.locator('.ks-pet-checkin-done').evaluate(el => el === document.activeElement));
      await page.keyboard.press('Enter');
      assert.ok(await pet.evaluate(el => el === document.activeElement));
      assert.ok(await page.locator('.ks-pet-panel').isHidden());
      assert.equal(await counter.textContent(), before);
    } finally { await context.close(); }
  }
});
