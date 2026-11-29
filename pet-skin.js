(() => {
  'use strict';

  const ns = 'http://www.w3.org/2000/svg';
  const directory = 'assets/kanshan/';
  const tile = 192;
  const torsoAccessories = ['scarf', 'bowtie', 'starpin'];

  function isTop(item) {
    return Object.hasOwn(window.KanshanAppearance.catalog.top, item);
  }
  function onTorso(item) {
    return isTop(item) || torsoAccessories.includes(item);
  }

  function items() {
    const {top, hat, accessories} = window.KanshanAppearance.skin;
    const worn = [...torsoAccessories, 'mask', 'glasses'].filter(item => accessories.includes(item));
    if (top !== 'none') worn.unshift(top);
    if (accessories.includes('headphones')) worn.push('headphones');
    if (hat !== 'none') worn.push(hat);
    return worn;
  }

  // Some existing posters and break animations already contain a fitted garment.
  // Keep it behind the other items, including arms or the ball in the foreground.
  function bakedGarment(worn) {
    if (worn.includes('vest')) return 'vest';
    return worn.includes('scarf') && !worn.some(isTop) ? 'scarf' : 'original';
  }

  function layerUrl(item, clip) {
    const legacy = ['scarf', 'vest'].includes(item) && ['idle', 'wave', 'sway'].includes(clip);
    return directory + (legacy ? 'wardrobe-' : 'skin-') + item + '-' + clip + '.webp';
  }

  // All overlays use the actor's tile grid. Each view keeps its own nodes and
  // animation cursor so a poster or resting pose doesn't move the reading pet.
  function layers(group) {
    let currentClip, currentItems = '', index = 0;
    function align() {
      const x = -(index % 10) * tile, y = -Math.floor(index / 10) * tile;
      for (const image of group.children) {
        image.setAttribute('x', x);
        image.setAttribute('y', y);
      }
    }
    function frame(next) {
      if (index === next) return;
      index = next;
      align();
    }
    function dress(clip, count, worn) {
      const selection = worn.join(' ');
      if (clip === currentClip && selection === currentItems) return;
      currentClip = clip;
      currentItems = selection;
      const cols = clip === 'poster' ? 1 : 10;
      const old = new Map([...group.children].map(image => [image.dataset.skinItem, image]));
      const images = worn.map(item => {
        const image = old.get(item) || document.createElementNS(ns, 'image');
        image.setAttribute('class', 'ks-fox-garment');
        image.dataset.skinItem = item;
        image.setAttribute('href', layerUrl(item, clip));
        image.setAttribute('width', cols * tile);
        image.setAttribute('height', Math.ceil(count / cols) * tile);
        image.setAttribute('preserveAspectRatio', 'none');
        return image;
      });
      group.replaceChildren(...images);
      align();
    }
    return { dress, frame };
  }

  function attachPoster(image, nativeIcon = null) {
    image.parentElement.classList.add('ks-skin-poster');
    const svg = document.createElementNS(ns, 'svg');
    svg.classList.add('ks-skin-poster-layers');
    svg.setAttribute('viewBox', '0 0 192 192');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    image.after(svg);
    const clothing = layers(svg);
    function render() {
      const worn = items(), baked = bakedGarment(worn);
      const { size, mirrored } = window.KanshanAppearance;
      const customized = worn.length || size !== 100 || mirrored;
      const poster = baked === 'original' ? 'official-idle-poster.webp' : 'wardrobe-' + baked + '-poster.webp';
      const src = nativeIcon && !customized ? nativeIcon : directory + poster;
      if (image.getAttribute('src') !== src) image.setAttribute('src', src);
      clothing.dress('poster', 1, worn.filter(item => item !== baked));
    }
    render();
    document.addEventListener('ks:appearance', render);
  }

  window.KanshanSkin = { items, onTorso, bakedGarment, layers, attachPoster };
})();
