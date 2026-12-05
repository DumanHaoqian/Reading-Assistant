(() => {
  'use strict';

  // Citation gestures stay close to the text they point at.
  function sourceTrack(pet, reader, box, size, side) {
    const viewport = window.visualViewport;
    const edge = viewport?.offsetLeft || 0;
    const width = viewport?.width || document.documentElement.clientWidth;
    let left = Math.max(0, box.left - edge - 6);
    let right = Math.max(0, edge + width - box.right - 6);
    const obstacles = reader.querySelectorAll('.ks-leaf .ks-body, .ks-running, .ks-folio, .ks-tools, .ks-progress, .ks-modes, .ks-font, button, input, select');
    for (const element of obstacles) {
      if (pet.contains(element) || !element.getClientRects().length) continue;
      const r = element.getBoundingClientRect();
      if (!r.width || !r.height || r.bottom <= box.top || r.top >= box.bottom) continue;
      if (r.right <= box.left) left = Math.min(left, Math.max(0, box.left - r.right - 5));
      else if (r.left >= box.right) right = Math.min(right, Math.max(0, r.left - box.right - 5));
      else { left = right = 0; break; }
    }
    const leaves = [...reader.querySelectorAll('.ks-leaf')].filter(leaf => leaf.getClientRects().length);
    const leaf = side === 'right' ? leaves.at(-1) : leaves[0];
    const target = leaf?.getBoundingClientRect();
    const direction = target ? Math.sign(target.left + target.width / 2 - box.left - box.width / 2) || 1 : 1;
    const room = direction > 0 ? right : left;
    const inPlace = room < size * .25;
    return {
      source: true, inPlace, destination: direction * (inPlace ? size * .48 : Math.min(room, size * .8)),
      place(distance) {
        if (!inPlace) pet.style.setProperty('--ks-run-x', distance.toFixed(2) + 'px');
      },
    };
  }

  function viewportTrack(pet, box, firstTrip) {
    const viewport = window.visualViewport;
    const left = (viewport?.offsetLeft || 0) + 6;
    const top = (viewport?.offsetTop || 0) + 6;
    const width = Math.max(0, (viewport?.width || document.documentElement.clientWidth) - box.width - 12);
    const height = Math.max(0, (viewport?.height || document.documentElement.clientHeight) - box.height - 12);
    // The first trip crosses the spread. Later trips explore any part of the
    // visible reader; avoid a destination right under the pet's feet.
    const far = (from, extent) => extent * (from < extent / 2 ? .8 + Math.random() * .2 : Math.random() * .2);
    let dx = left + Math.random() * width - box.left;
    let dy = top + Math.random() * height - box.top;
    if (firstTrip || Math.hypot(dx, dy) < .35 * Math.max(width, height)) {
      dx = left + far(box.left - left, width) - box.left;
      dy = top + far(box.top - top, height) - box.top;
    }
    const length = Math.hypot(dx, dy);
    if (length < 1) return null;
    const destination = (Math.sign(dx) || 1) * length;
    // A quadratic Bézier stays inside the box between home and destination:
    // turns are rounded and even a 300% pet stays inside the viewport.
    const bend = .2 + .6 * Math.random();
    return {
      destination,
      place(distance) {
        const t = distance / destination, curve = 2 * (1 - t) * t;
        pet.style.setProperty('--ks-run-x', (dx * (curve * bend + t * t)).toFixed(2) + 'px');
        pet.style.setProperty('--ks-run-y', (dy * (curve * (1 - bend) + t * t)).toFixed(2) + 'px');
      },
    };
  }

  // An errand runs to a spot (the sprite's top-left on screen), first easing
  // onto its floor and finishing level, then waits there until sent home.
  function errandTrack(pet, box, size, options) {
    const left = box.left + (box.width - size) / 2, top = box.top + (box.height - size) / 2;
    const dx = options.target.left - left, dy = options.target.top - top;
    const length = Math.max(1, Math.hypot(dx, dy));
    const destination = (Math.sign(dx) || -1) * length;
    // Cross the distance in about a second and a half of running, however far.
    const units = length / (size / 192);
    const speedScale = Math.min(5, Math.max(1, units / ((window.KanshanRun?.maxSpeed || 240) * 1.5)));
    return {
      errand: true, destination, speedScale, onArrive: options.onArrive,
      place(distance) {
        const t = distance / destination;
        pet.style.setProperty('--ks-run-x', (dx * t).toFixed(2) + 'px');
        pet.style.setProperty('--ks-run-y', (dy * (2 * t - t * t)).toFixed(2) + 'px');
      },
    };
  }

  function attach({ pet, button, onChange }) {
    const reader = pet.closest('.ks-reader');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const layer = document.createElement('span');
    layer.className = 'ks-pet-run-layer';
    layer.setAttribute('aria-hidden', 'true');
    button.append(layer);
    let runner = null, timer = 0, active = false, held = false, firstTrip = true, errand = null;

    function cancel() {
      if (!active) return;
      clearTimeout(timer);
      runner?.dispose();
      runner = null;
      active = held = false;
      const ended = errand;
      errand = null;
      ended?.onEnd?.();
      delete pet.dataset.roaming;
      delete pet.dataset.runPhase;
      delete pet.dataset.runInPlace;
      pet.style.removeProperty('--ks-run-x');
      pet.style.removeProperty('--ks-run-y');
      layer.replaceChildren();
      onChange?.(false);
    }

    function start(kind, side) {
      cancel();
      if (reduced.matches || !window.KanshanRun || !reader.open || document.hidden) return false;
      const box = button.getBoundingClientRect();
      if (!box.width || !box.height) return false;
      const size = button.querySelector('.ks-pet-sprite').getBoundingClientRect().width || box.width;
      const track = kind === 'source' ? sourceTrack(pet, reader, box, size, side)
        : kind === 'errand' ? errandTrack(pet, box, size, side) : viewportTrack(pet, box, firstTrip);
      if (!track) return false;
      if (kind === 'errand') errand = side;
      if (kind === 'break') firstTrip = false;
      track.size = size;
      track.limits = [Math.min(0, track.destination), Math.max(0, track.destination)];
      active = true;
      pet.dataset.roaming = kind;
      pet.dataset.runPhase = 'stow';
      if (track.inPlace) pet.dataset.runInPlace = 'true';
      onChange?.(true);
      if (!active) return false;
      const facing = window.KanshanAppearance?.mirrored ? -1 : 1;
      runner = window.KanshanRun.attach({
        host: layer, id: 'ks-reader-running', readerTrack: track, facing,
        onPhase(phase) {
          // The glance before takeoff gives the book time to close.
          if (phase === 'notice') return;
          if (phase === 'idle') {
            pet.dataset.runPhase = 'return';
            timer = setTimeout(cancel, 180);
          } else pet.dataset.runPhase = phase;
        },
      });
      return true;
    }

    // Position.attach reads the moving button's rectangle to capture the grip.
    // Freeze that rectangle on press until its normal 6px drag threshold or tap.
    button.addEventListener('pointerdown', event => {
      if (active && event.isPrimary && event.button === 0) {
        held = true;
        clearTimeout(timer);
        runner?.freeze();
      }
    }, true);
    button.addEventListener('click', cancel, true);
    button.addEventListener('pointercancel', cancel);
    button.addEventListener('lostpointercapture', () => {
      if (held && active) {
        // Allow Position's touch activation and the native click to finish first.
        clearTimeout(timer);
        timer = setTimeout(cancel, 0);
      }
    });
    button.addEventListener('keydown', event => { if (event.altKey && event.key.startsWith('Arrow')) cancel(); });
    window.addEventListener('resize', cancel);
    window.addEventListener('blur', cancel);
    window.visualViewport?.addEventListener('resize', cancel);
    window.visualViewport?.addEventListener('scroll', cancel);
    document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); });
    // A new size or facing moves every paw contact point, so the errand stops;
    // a change of clothes alone is drawn on the runner as it goes.
    document.addEventListener('ks:appearance', event => { if (!event.detail?.outfitOnly) cancel(); });
    reduced.addEventListener('change', cancel);
    // While on an errand, its caller steers him with the runner's errand moves.
    return { start, cancel, get active() { return active; }, get errand() { return errand ? runner : null; } };
  }

  window.KanshanReaderRun = { attach };
})();
