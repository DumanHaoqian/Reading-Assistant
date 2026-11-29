(() => {
  'use strict';

  const art = window.KanshanOfficialArt;
  const directory = 'assets/kanshan/';
  if (!art || !window.KanshanBook) {
    window.KanshanCharacter = {
      attach({source, pet}) {
        for (const host of [source, pet]) {
          const image = new Image();
          image.alt = '';
          image.className = 'ks-fox';
          host.querySelector('.ks-pet-sprite').replaceChildren(image);
          window.KanshanSkin.attachPoster(image);
        }
        return () => {};
      },
    };
    return;
  }
  const { size, columns, fps, clips } = art;
  const frameTime = 1000 / fps;

  // The body, near eye and occasional far eye all come from the same official frame.
  function makeFace(host, id) {
    function eyePattern(side) {
      return `<pattern id="${id}-patch-${side}" patternUnits="userSpaceOnUse">
        <use href="#${id}-eyes" class="ks-patch-${side}"/></pattern>`;
    }
    function eye(side) {
      return `<g class="ks-fox-eye" visibility="hidden">
        ${side === 0 ? `<ellipse class="ks-fox-blush" rx="8.5" ry="4.8" fill="url(#${id}-cheek)"/>` : ''}
        <g class="ks-fox-expression">
          <rect class="ks-fox-sclera" fill="none"/>
          <rect class="ks-fox-pupil" fill="url(#${id}-patch-${side})"/>
        </g>
      </g>`;
    }
    const sprite = host.querySelector('.ks-pet-sprite');
    sprite.innerHTML = `<svg class="ks-fox" viewBox="0 0 ${size} ${size}" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id="${id}-frame"><rect width="${size}" height="${size}"/></clipPath>
        <clipPath id="${id}-upper"><rect width="${size}" height="114.5"/></clipPath>
        <clipPath id="${id}-lower"><rect y="114" width="${size}" height="${size - 114}"/></clipPath>
        <image id="${id}-eyes" preserveAspectRatio="none"/>
        <radialGradient id="${id}-cheek"><stop stop-color="#da817c" stop-opacity=".92"/>
          <stop offset=".55" stop-color="#e99a8f" stop-opacity=".78"/><stop offset="1" stop-color="#e99a8f" stop-opacity="0"/></radialGradient>
        <path id="${id}-heart" fill="#d47877" stroke="#95575d" stroke-width="1.1"
          d="M137 53C134 51 128 46 128 42Q128 37 132 37Q135 37 137 40Q140 36 143 37Q148 38 147 43C146 47 140 51 137 53Z"/>
        ${eyePattern(0)}${eyePattern(1)}
      </defs>
      <g class="ks-fox-motion"><g class="ks-fox-body" style="--ks-lower-clip:url(#${id}-lower);--ks-sleeves-mask:url(#${id}-book-sleeves)">
        <g class="ks-fox-base">
          <g clip-path="url(#${id}-frame)">
            <g class="ks-fox-anchor">
              <image id="${id}-art" class="ks-fox-image" width="${size}" height="${size}" href="${directory}official-idle-poster.webp" preserveAspectRatio="none"/>
            </g>
          </g>
        </g>
        <g class="ks-fox-head">
          <use class="ks-fox-reading-upper" href="#${id}-art" clip-path="url(#${id}-upper)"/>
          ${eye(0)}${eye(1)}
        </g>
        <g class="ks-fox-clothes" clip-path="url(#${id}-frame)">
          <g class="ks-fox-anchor"><g class="ks-torso-wear"></g></g>
        </g>
        <g class="ks-fox-head">
          <g clip-path="url(#${id}-frame)"><g class="ks-head-wear"></g></g>
        </g>
        ${window.KanshanBook.markup(id)}
        <use class="ks-nuzzle-heart" href="#${id}-heart"/>
      </g>${host.matches('.ks-pet') ? window.KanshanRest?.markup(id) || '' : ''}</g></svg>`;
    const svg = sprite.firstElementChild;
    return {
      host, svg,
      book: window.KanshanBook.bind(svg),
      image: svg.querySelector('.ks-fox-image'),
      torsoWear: window.KanshanSkin.layers(svg.querySelector('.ks-torso-wear')),
      headWear: window.KanshanSkin.layers(svg.querySelector('.ks-head-wear')),
      eyesImage: svg.querySelector('#' + id + '-eyes'),
      eyes: Array.from(svg.querySelectorAll('.ks-fox-eye'), (socket, side) => ({
        socket, box: socket.querySelector('.ks-fox-sclera'), pupil: socket.querySelector('.ks-fox-pupil'),
        blush: socket.querySelector('.ks-fox-blush'),
        pattern: svg.querySelector('#' + id + '-patch-' + side), patch: svg.querySelector('.ks-patch-' + side),
      })),
    };
  }

  function attach({ source, pet, onNuzzleEnd }) {
    const reader = pet.closest('dialog');
    const faces = [makeFace(source, 'ks-source'), makeFace(pet, 'ks-reader')];
    window.KanshanRest?.attach(faces[1].svg, pet, reader);
    const ready = new Map();
    let face = faces[0], activeClip = 'idle', requested = '', previousAction, cursor;
    let began = performance.now(), pausedAt = null, timer, gazeFrame = 0, movingUntil = 0;
    let turn, turnFrame, lastTurnSerial;

    function holdingBook() {
      const {pose, quiet} = face.host.dataset;
      const readingPose = pose === 'read' || (pose === 'nuzzle' && quiet === 'true' && face.host === pet);
      return readingPose && !face.host.hasAttribute('data-dragging') &&
        (!face.svg.dataset.clip || face.svg.dataset.clip === 'idle');
    }
    function stopTurn() {
      if (!turn) return;
      cancelAnimationFrame(turnFrame);
      turn.face.book.setTurn(0, 1);
      turn.face.svg.style.removeProperty('--ks-head-pose');
      turn = null;
      updateGaze();
    }
    function stepTurn(now) {
      const progress = Math.max(0, Math.min(1, turn.start +
        (now - turn.began) / window.KanshanBook.turnDuration * turn.velocity));
      turn.progress = progress;
      face.book.setTurn(progress, turn.side);
      // Lower the chin toward the raised paper, keeping the paws and feet planted.
      const bend = Math.sin(Math.PI * progress) ** 2;
      const lean = -1.7 - 1.3 * turn.side * Math.sin(2 * Math.PI * progress);
      face.svg.style.setProperty('--ks-head-pose', `skewX(${lean}deg) scaleY(${.96 - .036 * bend})`);
      updateGaze();
      if ((turn.velocity > 0 && progress === 1) || (turn.velocity < 0 && progress === 0)) stopTurn();
      else turnFrame = requestAnimationFrame(stepTurn);
    }
    function startTurn(side) {
      const now = performance.now();
      if (turn) {
        // A quick reversal lays the same sheet back down from its visible position.
        // Repeated turns in the same direction share the gesture already in progress.
        const velocity = side === turn.side ? 1 : -1;
        if (velocity === turn.velocity) return;
        turn.start = turn.progress;
        turn.began = now;
        turn.velocity = velocity;
      } else {
        turn = { face, side, velocity: 1, start: 0, progress: 0, began: now };
        stepTurn(now);
      }
    }

    function dress(item) {
      const name = item.svg.dataset.clip || 'poster';
      const count = clips[name]?.frames.length || 1;
      let worn = window.KanshanSkin.items();
      if (name === 'poster') {
        const baked = window.KanshanSkin.bakedGarment(worn);
        item.image.setAttribute('href', directory + (baked === 'original'
          ? 'official-idle-poster.webp' : 'wardrobe-' + baked + '-poster.webp'));
        worn = worn.filter(part => part !== baked);
      }
      const { onTorso } = window.KanshanSkin;
      item.torsoWear.dress(name, count, worn.filter(onTorso));
      item.headWear.dress(name, count, worn.filter(part => !onTorso(part)));
    }
    faces.forEach(dress);
    document.addEventListener('ks:appearance', () => faces.forEach(dress));

    function updateEyes() {
      gazeFrame = 0;
      if (document.hidden) return;
      for (const { socket, pupil, bounds } of face.eyes) {
        if (!bounds) continue;
        const reading = face.svg.hasAttribute('data-book-open');
        let x = 0, y = reading ? 1.7 : 0;
        if (cursor) {
          const matrix = socket.getScreenCTM();
          if (!matrix || !matrix.a || !matrix.d) continue;
          const local = cursor.matrixTransform(matrix.inverse());
          const dx = local.x - bounds[2] / 2, dy = local.y - bounds[3] / 2;
          const distance = Math.max(18, Math.hypot(dx, dy));
          x = 2.5 * dx / distance;
          y = 2 * dy / distance;
        }
        if (turn) {
          const glance = Math.sin(Math.PI * turn.progress) ** 2;
          x += (turn.side * Math.cos(Math.PI * turn.progress) * 1.9 - x) * glance;
          y += (2 - y) * glance;
        }
        pupil.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
      }
      if (cursor && performance.now() < movingUntil) updateGaze();
    }
    function updateGaze() {
      if (!gazeFrame && !document.hidden) gazeFrame = requestAnimationFrame(updateEyes);
    }
    function render(clip, name, index) {
      const cols = columns;
      if (face.svg.dataset.clip !== name) {
        face.image.setAttribute('width', cols * size);
        face.image.setAttribute('height', Math.ceil(clip.frames.length / cols) * size);
        face.image.setAttribute('href', clip.atlas);
        face.eyesImage.setAttribute('width', cols * clip.eyeCell);
        face.eyesImage.setAttribute('height', clip.eyeRows * clip.eyeCell);
        face.eyesImage.setAttribute('href', clip.eyes);
        for (const {pattern} of face.eyes) {
          pattern.setAttribute('width', clip.eyeCell);
          pattern.setAttribute('height', clip.eyeCell);
        }
        face.svg.dataset.clip = name;
        face.svg.toggleAttribute('data-book-open', holdingBook());
        dress(face);
      } else if (Number(face.svg.dataset.frame) === index) return;
      face.svg.dataset.frame = index;
      const cellX = (index % cols) * size, cellY = Math.floor(index / cols) * size;
      face.image.setAttribute('x', -cellX);
      face.image.setAttribute('y', -cellY);
      face.torsoWear.frame(index);
      face.headWear.frame(index);
      // Use the fitted frame-zero grip below the book and the live idle frame above it.
      face.svg.style.setProperty('--ks-grip-frame', `translate(${cellX}px, ${cellY}px)`);
      face.eyes.forEach((eye, side) => {
        const bounds = side ? clip.farEyes?.[index] : clip.frames[index];
        eye.bounds = bounds;
        eye.socket.setAttribute('visibility', bounds ? 'visible' : 'hidden');
        if (!bounds) return;
        const [x, y, width, height, slot = index] = bounds;
        eye.socket.setAttribute('transform', `translate(${x} ${y})`);
        if (eye.blush) {
          eye.blush.setAttribute('cx', width / 2 - 4);
          eye.blush.setAttribute('cy', height / 2 + 8);
        }
        for (const rect of [eye.box, eye.pupil]) {
          rect.setAttribute('width', width);
          rect.setAttribute('height', height);
        }
        eye.patch.setAttribute('x', -(slot % cols) * clip.eyeCell);
        eye.patch.setAttribute('y', -Math.floor(slot / cols) * clip.eyeCell);
      });
      updateGaze();
    }
    function paint() {
      clearTimeout(timer);
      if (document.hidden || ready.get(activeClip) !== true) return;
      const clip = clips[activeClip];
      const elapsed = Math.max(0, performance.now() - began);
      const still = face.host.dataset.quiet === 'true';
      const index = still ? 0 : Math.floor(elapsed / frameTime);
      if (index >= clip.frames.length && activeClip !== 'idle' && !face.host.hasAttribute('data-dragging')) {
        // Keep the last displayed frame while a different requested action decodes.
        if (requested !== activeClip && ready.get(requested) !== true) return;
        if (activeClip === 'sway' && face.host.dataset.action === 'nuzzle') onNuzzleEnd();
        choose('idle');
        return;
      }
      render(clip, activeClip, index % clip.frames.length);
      if (!still && !face.host.hasAttribute('data-resting')) timer = setTimeout(paint, frameTime - elapsed % frameTime);
    }
    function load(url) {
      const image = new Image();
      image.src = url;
      return image.decode();
    }
    function choose(name, restart = false) {
      requested = name;
      if (ready.get(name) !== true) {
        if (!ready.has(name)) {
          const clip = clips[name];
          ready.set(name, false);
          Promise.all([load(clip.atlas), load(clip.eyes)]).then(() => {
            ready.set(name, true);
            if (requested === name) choose(name, true);
          }).catch(() => {
            ready.delete(name);
            if (name === 'sway' && requested === name && face.host.dataset.action === 'nuzzle') onNuzzleEnd();
          });
        }
        return;
      }
      if (restart || name !== activeClip) began = pausedAt ?? performance.now();
      activeClip = name;
      paint();
    }
    function synchronize() {
      const next = faces[reader.open ? 1 : 0];
      const changed = face !== next;
      if (changed) stopTurn();
      face = next;
      if (changed) previousAction = undefined;
      const { quiet, action, dragging, pose } = face.host.dataset;
      const state = dragging ? 'carry' : action || (pose === 'read' ? 'read' : 'idle');
      const transition = state !== previousAction;
      const previous = previousAction;
      previousAction = state;
      if (state !== 'turn' || quiet === 'true' || document.hidden) stopTurn();
      if (quiet === 'true') choose('idle');
      else if (state === 'carry' || state === 'nuzzle') choose('sway', transition);
      else if (state === 'wave') choose('wave', transition);
      else if (previous === 'carry' || state !== 'idle' || changed || !requested) choose('idle');
      // Keep short greeting/nuzzle triggers playing through the authored return pose.
      else paint();
      face.svg.toggleAttribute('data-book-open', holdingBook());
      const serial = face.host.dataset.turnSerial;
      if (!document.hidden && quiet !== 'true' && state === 'turn' && serial !== lastTurnSerial) {
        lastTurnSerial = serial;
        startTurn(face.host.dataset.direction === 'left' ? -1 : 1);
      }
      updateGaze();
    }
    for (const item of faces) {
      new MutationObserver(synchronize).observe(item.host, {
        attributes: true, attributeFilter: ['data-action','data-pose','data-dragging','data-quiet','data-turn-serial','data-resting'],
      });
      const moving = () => { movingUntil = performance.now() + 700; updateGaze(); };
      item.host.addEventListener('animationstart', moving);
      item.host.addEventListener('transitionstart', moving);
    }
    function point(event) {
      cursor = event.pointerType === 'touch' ? null : new DOMPoint(event.clientX, event.clientY);
      updateGaze();
    }
    function resetEyes() { cursor = null; updateGaze(); }
    for (const type of ['pointermove', 'pointerdown']) window.addEventListener(type, point, {capture:true, passive:true});
    window.addEventListener('pointerout', event => { if (!event.relatedTarget) resetEyes(); });
    window.addEventListener('blur', resetEyes);
    window.addEventListener('resize', updateGaze);
    document.addEventListener('scroll', updateGaze, {capture:true, passive:true});
    document.addEventListener('ks:reader', synchronize);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopTurn();
        pausedAt = performance.now();
        clearTimeout(timer);
        cancelAnimationFrame(gazeFrame);
        gazeFrame = 0;
        cursor = null;
      } else {
        if (pausedAt !== null) began += performance.now() - pausedAt;
        pausedAt = null;
        synchronize();
      }
    });
    synchronize();
    return updateGaze;
  }

  window.KanshanCharacter = { attach };
})();
