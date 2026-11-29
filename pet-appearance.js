(() => {
  'use strict';

  const sizes = Object.freeze([75, 100, 125, 150, 175, 200, 225, 250, 275, 300]);
  const catalog = Object.freeze({
    hat: Object.freeze({none: '不戴帽', beanie: '毛线帽', beret: '贝雷帽', bucket: '渔夫帽'}),
    top: Object.freeze({
      none: '不穿上衣', vest: '针织马甲', stripe: '海魂衫',
      raincoat: '鹅黄雨衣', cardigan: '针织开衫', overalls: '工装背带裤',
    }),
    accessories: Object.freeze({
      scarf: '围巾', bowtie: '小领结', starpin: '星星胸针',
      glasses: '圆框眼镜', mask: '口罩', headphones: '头戴耳机',
    }),
  });
  const neckwear = ['scarf', 'bowtie'];
  const sizeKey = 'kanshan.pet.size', mirrorKey = 'kanshan.pet.mirrored';
  const skinKey = 'kanshan.pet.skin', legacyKey = 'kanshan.pet.outfit';
  const lookPrefix = 'kanshan.pet.look.';
  const looks = new Map();
  let size = 100, mirrored = false, skin = normalize(), localOnly = false;

  function hasItem(slot, item) {
    return typeof item === 'string' && Object.hasOwn(catalog[slot], item);
  }
  function normalize(value) {
    const selected = Array.isArray(value?.accessories) ? value.accessories : [];
    const neck = neckwear.find(item => selected.includes(item));
    return Object.freeze({
      hat: hasItem('hat', value?.hat) ? value.hat : 'none',
      top: hasItem('top', value?.top) ? value.top : 'none',
      accessories: Object.freeze(Object.keys(catalog.accessories).filter(item =>
        selected.includes(item) && (!neckwear.includes(item) || item === neck))),
    });
  }
  function readSkin() {
    const raw = localStorage.getItem(skinKey);
    if (raw) {
      try { return normalize(JSON.parse(raw)); } catch { /* Fall back to the previous wardrobe. */ }
    }
    const old = localStorage.getItem(legacyKey);
    return normalize({top: old === 'vest' ? 'vest' : 'none', accessories: old === 'scarf' ? ['scarf'] : []});
  }
  function render() {
    const root = document.documentElement;
    root.style.setProperty('--ks-pet-scale', String(size / 100));
    root.toggleAttribute('data-ks-pet-mirrored', mirrored);
    document.dispatchEvent(new Event('ks:appearance'));
  }
  function restoreAppearance() {
    try {
      const stored = Number(localStorage.getItem(sizeKey));
      size = sizes.includes(stored) ? stored : 100;
      mirrored = localStorage.getItem(mirrorKey) === 'true';
      if (!localOnly) skin = readSkin();
    } catch { /* The reader also works in memory when storage is blocked. */ }
    render();
  }
  function persist(key, value) {
    try { localStorage.setItem(key, value); return true; }
    catch { return false; }
  }
  function latestSkin() {
    if (!localOnly) {
      try { return readSkin(); } catch { /* Continue editing the in-memory selection. */ }
    }
    return skin;
  }
  function wear(value) {
    skin = normalize(value);
    localOnly = !persist(skinKey, JSON.stringify(skin));
    render();
  }

  // Each named outfit has its own key, so saving or deleting one in a second
  // window does not rewrite the first window's collection.
  function updateLook(key, raw) {
    const name = key.slice(lookPrefix.length);
    looks.delete(name);
    if (raw && name && name.length <= 32) {
      try {
        const value = JSON.parse(raw);
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          looks.set(name, Object.freeze({id: name, name, skin: normalize(value)}));
        }
      } catch { /* Ignore a damaged outfit without losing the rest of the closet. */ }
    }
  }
  function restoreLooks() {
    try {
      const keys = Object.keys(localStorage).filter(key => key.startsWith(lookPrefix));
      looks.clear();
      for (const key of keys) updateLook(key, localStorage.getItem(key));
    } catch { /* Keep this tab's collection if storage is unavailable. */ }
    document.dispatchEvent(new Event('ks:looks'));
  }
  window.KanshanAppearance = {
    get size() { return size; },
    get mirrored() { return mirrored; },
    get skin() { return skin; },
    get looks() { return [...looks.values()].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN')); },
    sizes,
    catalog,
    setSize(value) {
      if (!sizes.includes(value) || value === size) return;
      size = value;
      persist(sizeKey, String(value));
      render();
    },
    flip() {
      mirrored = !mirrored;
      persist(mirrorKey, String(mirrored));
      render();
    },
    setHat(hat) { if (hasItem('hat', hat)) wear({...latestSkin(), hat}); },
    setTop(top) { if (hasItem('top', top)) wear({...latestSkin(), top}); },
    toggleAccessory(item) {
      if (!hasItem('accessories', item)) return;
      const current = latestSkin(), selected = current.accessories;
      const next = selected.filter(other =>
        other !== item && !(neckwear.includes(item) && neckwear.includes(other)));
      if (!selected.includes(item)) next.push(item);
      wear({...current, accessories: next});
    },
    clearSkin() { wear(null); },
    saveLook(value) {
      const name = typeof value === 'string' ? value.trim() : '';
      if (!name || name.length > 32 || looks.has(name)) return false;
      const key = lookPrefix + name;
      try { if (localStorage.getItem(key) !== null) return false; } catch { return false; }
      const raw = JSON.stringify(skin);
      if (!persist(key, raw)) return false;
      updateLook(key, raw);
      document.dispatchEvent(new Event('ks:looks'));
      return true;
    },
    wearLook(id) { if (looks.has(id)) wear(looks.get(id).skin); },
    deleteLook(id) {
      if (!looks.has(id)) return false;
      try { localStorage.removeItem(lookPrefix + id); } catch { return false; }
      looks.delete(id);
      document.dispatchEvent(new Event('ks:looks'));
      return true;
    },
  };
  window.addEventListener('storage', event => {
    if (event.storageArea !== localStorage) return;
    if (event.key === null || [sizeKey, mirrorKey, skinKey, legacyKey].includes(event.key)) restoreAppearance();
    if (event.key === null) restoreLooks();
    else if (event.key.startsWith(lookPrefix)) {
      updateLook(event.key, localStorage.getItem(event.key));
      document.dispatchEvent(new Event('ks:looks'));
    }
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) { restoreAppearance(); restoreLooks(); }
  });
  restoreAppearance();
  restoreLooks();
})();
