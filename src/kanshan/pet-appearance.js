(() => {
  'use strict';

  const sizes = [75, 100, 125, 150, 175, 200, 225, 250, 275, 300];
  // 原皮 first, then the twelve 职业装 in the order the wardrobe shows them.
  const wardrobe = Object.freeze([
    ['original', '原皮'], ['traveler', '旅行者'], ['chemist', '化学博士'], ['pastry', '甜点师'],
    ['street', '街头艺术家'], ['architect', '建筑师'], ['engineer', '工程师'], ['banker', '银行家'],
    ['gamer', '游戏达人'], ['painter', '画家'], ['dj', 'DJ'], ['florist', '花农'], ['doctor', '刘大夫'],
  ].map(([id, name]) => Object.freeze({ id, name })));
  const outfits = wardrobe.map(item => item.id);
  const posterOf = id => id === 'original'
    ? 'assets/kanshan/official-idle-poster.webp'
    : 'assets/kanshan/wardrobe-' + id + '-poster.webp';
  const sizeKey = 'kanshan.pet.size', mirrorKey = 'kanshan.pet.mirrored';
  const outfitKey = 'kanshan.pet.outfit';
  // Kanshan starts at 150% facing left, towards the page, until the reader picks otherwise.
  const defaults = Object.freeze({ size: 150, mirrored: true });
  let size = defaults.size, mirrored = defaults.mirrored, outfit = 'original';

  // detail.outfitOnly tells an errand in progress that only the clothes changed:
  // the size and facing, and so every paw contact point, stay the same.
  // Fetch and decode every layer of the outfit being worn, so standing, waving,
  // swaying and running all have their clothes ready the moment the clip changes.
  const warmed = new Map();
  function warm(id) {
    if (id === 'original' || warmed.has(id)) return;
    warmed.set(id, ['idle', 'sway', 'wave'].map(clip => 'assets/kanshan/wardrobe-' + id + '-' + clip + '.webp')
      .concat('assets/kanshan/run-' + id + '.webp').map(src => {
        const image = new Image();
        image.src = src;
        image.decode().catch(() => {});
        return image;
      }));
  }
  function render(outfitOnly = false) {
    warm(outfit);
    const root = document.documentElement;
    root.style.setProperty('--ks-pet-scale', String(size / 100));
    root.toggleAttribute('data-ks-pet-mirrored', mirrored);
    root.dataset.ksOutfit = outfit;
    document.dispatchEvent(new CustomEvent('ks:appearance', { detail: { outfitOnly } }));
  }
  function restore() {
    const before = [size, mirrored];
    try {
      const saved = Number(localStorage.getItem(sizeKey));
      size = sizes.includes(saved) ? saved : defaults.size;
      const savedMirror = localStorage.getItem(mirrorKey);
      mirrored = savedMirror === null ? defaults.mirrored : savedMirror === 'true';
      const savedOutfit = localStorage.getItem(outfitKey);
      outfit = outfits.includes(savedOutfit) ? savedOutfit : 'original';
      // The retired 围巾 and 马甲 (or anything unknown) go back to 原皮 once, for good.
      if (savedOutfit !== null && savedOutfit !== outfit) localStorage.setItem(outfitKey, outfit);
    } catch { /* Keep this tab's preferences when storage is unavailable. */ }
    render(before[0] === size && before[1] === mirrored);
  }
  function save(key, value, outfitOnly = false) {
    try { localStorage.setItem(key, String(value)); } catch { /* Still apply immediately. */ }
    render(outfitOnly);
  }
  window.KanshanAppearance = {
    get size() { return size; },
    get mirrored() { return mirrored; },
    get outfit() { return outfit; },
    get poster() { return posterOf(outfit); },
    posterOf,
    wardrobe,
    sizes,
    defaults,
    setSize(value) {
      if (sizes.includes(value) && value !== size) {
        size = value;
        save(sizeKey, size);
      }
    },
    flip() {
      mirrored = !mirrored;
      save(mirrorKey, mirrored);
    },
    setOutfit(value) {
      if (!outfits.includes(value) || value === outfit) return;
      outfit = value;
      save(outfitKey, outfit, true);
    },
  };
  window.addEventListener('storage', event => {
    if (event.key === null || [sizeKey, mirrorKey, outfitKey].includes(event.key)) restore();
  });
  window.addEventListener('pageshow', event => { if (event.persisted) restore(); });
  restore();
})();
