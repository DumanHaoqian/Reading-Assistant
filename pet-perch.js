(() => {
  'use strict';

  // Split the feet from the official standing art at the hips. This keeps the
  // black boots, lighting and three-quarter view when the knees bend.
  function addSeatedPose(pet) {
    const svg = pet.querySelector('.ks-fox');
    if (!svg?.querySelector('.ks-fox-body')) return;
    svg.querySelector('defs').insertAdjacentHTML('beforeend', `
      <clipPath id="ks-seat-body"><rect y="114" width="192" height="42"/></clipPath>
      <clipPath id="ks-seat-near"><rect x="73" y="154" width="24" height="38"/></clipPath>
      <clipPath id="ks-seat-far"><rect x="102" y="155" width="26" height="37"/></clipPath>
      <image id="ks-seat-legs" href="assets/kanshan/official-idle-poster.webp" width="192" height="192"/>`);
    svg.querySelector('.ks-fox-base').insertAdjacentHTML('beforebegin', `
      <g class="ks-perch-legs">
        <g class="ks-seat-far"><use href="#ks-seat-legs" clip-path="url(#ks-seat-far)"/></g>
        <g class="ks-seat-near"><use href="#ks-seat-legs" clip-path="url(#ks-seat-near)"/></g>
      </g>`);
    svg.querySelector('.ks-fox-body').insertAdjacentHTML('beforeend', `
      <g class="ks-perch-grasp" fill="url(#ks-reader-book-paw)">
        <path d="M62 131Q63 131 64 134L62 147Q64 150 67 151Q71 152 70 155Q69 157 66 156L59 154Q55 153 55 149L58 136Q58 131 62 131Z"/>
        <path d="M135 128Q139 128 141 135L144 148Q145 152 141 153L135 155Q132 156 131 153Q131 151 136 149L133 137Q131 130 135 128Z"/>
      </g>`);
  }

  function attach(pet) {
    const reader = pet.closest('.ks-reader'), volume = reader.querySelector('.ks-volume');
    const menu = pet.querySelector('.ks-pet-perch');
    addSeatedPose(pet);
    let settleTimer;

    function set(side, settle = false) {
      clearTimeout(settleTimer);
      delete pet.dataset.settling;
      if (side) {
        reader.dataset.perchSide = pet.dataset.perched = side;
        if (settle && !pet.hasAttribute('data-resting')) {
          pet.dataset.settling = 'true';
          settleTimer = setTimeout(() => delete pet.dataset.settling, 860);
        }
      } else {
        delete reader.dataset.perchSide;
        delete pet.dataset.perched;
      }
      if (menu) menu.textContent = side ? '离开书边' : '坐到书边';
    }

    function dropSide(x, y, rect) {
      if (y < rect.top || y > rect.bottom) return null;
      const radius = 26;
      if (Math.abs(x - rect.left) <= radius) return 'left';
      if (Math.abs(x - rect.right) <= radius) return 'right';
      return null;
    }
    function position(area) {
      const paper = volume.getBoundingClientRect(), side = pet.dataset.perched;
      const w = pet.offsetWidth, h = pet.offsetHeight;
      const minX = area.left, maxX = area.left + area.rangeX;
      const onTop = getComputedStyle(reader).getPropertyValue('--ks-top-perch').trim() === '1';
      let x, y;
      if (onTop) {
        x = side === 'left' ? paper.left : paper.right - w;
        y = paper.top - h - 7;
      } else {
        y = Math.min(paper.bottom - h * .78, reader.querySelector('.ks-footer').getBoundingClientRect().top - h - 2);
        x = side === 'left' ? paper.left - w + w * .10 : paper.right - w * .10;
        const arrow = reader.querySelector(side === 'left' ? '.ks-prev' : '.ks-next').getBoundingClientRect();
        if (y < arrow.bottom + 4 && y + h > arrow.top - 4) {
          x = side === 'left' ? Math.min(x, arrow.left - w - 4) : Math.max(x, arrow.right + 4);
        }
      }
      x = Math.min(maxX, Math.max(minX, x));
      // Extend the blue cloth tab from under the hips to the actual cover.
      const tab = onTop ? w * .51 : side === 'left' ? paper.left - x - .24 * w : x + .76 * w - paper.right;
      pet.style.setProperty('--ks-seat-tab', Math.max(w * .5, tab) + 'px');
      return { x, y };
    }
    return {set, position, dropSide, rect: () => volume.getBoundingClientRect(), volume};
  }

  window.KanshanPerch = {attach};
})();
