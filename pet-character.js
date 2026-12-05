(() => {
  'use strict';

  const art = window.KanshanOfficialArt;
  const directory = 'assets/kanshan/';
  if (!art || !window.KanshanBook) {
    window.KanshanCharacter = {
      attach({source, pet}) {
        for (const host of [source, pet]) {
          const image = new Image();
          const dress = () => { image.src = window.KanshanAppearance.poster; };
          dress();
          document.addEventListener('ks:appearance', dress);
          image.alt = '';
          image.className = 'ks-fox';
          host.querySelector('.ks-pet-sprite').replaceChildren(image);
        }
        return () => {};
      },
    };
    return;
  }
  const { size, columns, fps, clips } = art;
  const frameTime = 1000 / fps;
  const blendTime = 4 * frameTime;
  const book = window.KanshanBook;
  const mouth = window.KanshanMouth?.idle;
  const maxRadius = window.KanshanBubble?.maxRadius ?? 0;
  const clamp01 = n => Math.min(1, Math.max(0, n));
  const smooth = n => n * n * (3 - 2 * n);
  // Ease toward a target with a time constant, whatever the display's frame rate.
  const approach = (value, target, dt, tau) => target + (value - target) * Math.exp(-dt / tau);
  // The eyes settle quickly and the head more slowly, so a glance leads and the head follows.
  const eyeTau = 85, headTau = 240;
  // How long a moving pointer holds a reading Kanshan's gaze before he returns to the page.
  const attentionTime = 1800;

  // Blowing a bubble: lower the book, then breathe. Each inhale holds the bubble
  // still; each exhale pushes it a little farther out from the corner of the mouth.
  const lowerTime = 650, inhaleTime = 800, exhaleTime = 1400, breathTime = inhaleTime + exhaleTime;
  const fullBlowTime = 175000;
  const fullBreaths = exhaledBreaths(fullBlowTime - lowerTime);
  // The prompt follows the moment the bubble has burst.
  const shrinkTime = 320, popTime = 260, promptAt = popTime, popSettled = 1400;
  // A bubble interrupted by a page turn deflates while the paw reaches for the corner.
  const turnShrinkTime = (book.look + .3 * (1 - book.look)) * book.turnDuration;

  function exhaledBreaths(t) {
    const count = Math.floor(t / breathTime);
    const exhale = clamp01((t % breathTime - inhaleTime) / exhaleTime);
    return count + .5 - .5 * Math.cos(Math.PI * exhale);
  }

  function bubbleRadius(breaths, available) {
    if (breaths <= 1) return 20 * breaths;
    // After the first breath, fit the same growth curve to the remaining time.
    // This also lets the short preview reach full size in just a few breaths.
    const count = 1 + (fullBreaths - 1) * clamp01((breaths - 1) / (available - 1));
    if (count <= 5) return 20 + 5 * (count - 1);
    if (count <= 10) return 40 + 2 * (count - 5);
    const tail = (count - 10) / (fullBreaths - 10);
    return 50 + (maxRadius - 50) * (2.8 * tail / (1 + 1.8 * tail));
  }
  // The bubble rises up-forward from his mouth, so his eyes follow it there.
  function bubbleGaze(radius) {
    return [1.1 + .05 * radius, -.4 - .018 * radius];
  }

  // The body, near eye and occasional far eye all come from the same official frame.
  function makeFace(host, id) {
    function eyePattern(side) {
      return `<pattern id="${id}-patch-${side}" patternUnits="userSpaceOnUse">
        <use href="#${id}-eyes" class="ks-patch-${side}"/></pattern>`;
    }
    function eye(side) {
      return `<g class="ks-fox-eye" visibility="hidden">
        <rect class="ks-fox-sclera" fill="none"/>
        <rect class="ks-fox-pupil" fill="url(#${id}-patch-${side})"/>
      </g>`;
    }
    const sprite = host.querySelector('.ks-pet-sprite');
    sprite.innerHTML = `<svg class="ks-fox" viewBox="0 0 ${size} ${size}" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id="${id}-frame"><rect width="${size}" height="${size}"/></clipPath>
        <clipPath id="${id}-upper"><rect width="${size}" height="114.5"/></clipPath>
        <clipPath id="${id}-lower"><rect y="114" width="${size}" height="${size - 114}"/></clipPath>
        <image id="${id}-eyes" preserveAspectRatio="none"/>
        ${eyePattern(0)}${eyePattern(1)}
      </defs>
      <g class="ks-fox-motion"><g class="ks-fox-body">
        <g class="ks-fox-base" style="--ks-lower-clip:url(#${id}-lower);--ks-sleeves-mask:url(#${id}-book-sleeves)">
          <g clip-path="url(#${id}-frame)">
            <g class="ks-fox-anchor"><g id="${id}-art">
              <image class="ks-fox-image" width="${size}" height="${size}" href="${window.KanshanAppearance.poster}" preserveAspectRatio="none"/>
              <image class="ks-fox-garment" display="none" preserveAspectRatio="none"/>
              <g class="ks-fox-ghost" display="none">
                <image class="ks-fox-ghost-image" preserveAspectRatio="none"/>
                <image class="ks-fox-ghost-garment" preserveAspectRatio="none"/>
              </g>
            </g></g>
          </g>
        </g>
        <g class="ks-fox-head">
          <use class="ks-fox-reading-upper" href="#${id}-art" clip-path="url(#${id}-upper)"/>
          ${eye(0)}${eye(1)}
        </g>
        ${window.KanshanBook.markup(id)}
        <g class="ks-fox-head">${window.KanshanBubble ? window.KanshanBubble.markup(id) : ''}</g>
      </g></g></svg>`;
    const svg = sprite.firstElementChild;
    return {
      host, svg, anchor: svg.querySelector('.ks-fox-anchor'),
      book: window.KanshanBook.bind(svg), bookGroup: svg.querySelector('.ks-fox-book'),
      bubble: window.KanshanBubble?.bind(svg),
      image: svg.querySelector('.ks-fox-image'), garment: svg.querySelector('.ks-fox-garment'),
      ghost: svg.querySelector('.ks-fox-ghost'),
      ghostLayers: [svg.querySelector('.ks-fox-ghost-image'), svg.querySelector('.ks-fox-ghost-garment')],
      eyesImage: svg.querySelector('#' + id + '-eyes'),
      eyes: Array.from(svg.querySelectorAll('.ks-fox-eye'), (socket, side) => ({
        socket, box: socket.querySelector('.ks-fox-sclera'), pupil: socket.querySelector('.ks-fox-pupil'),
        pattern: svg.querySelector('#' + id + '-patch-' + side), patch: svg.querySelector('.ks-patch-' + side),
      })),
    };
  }

  function attach({ source, pet, reduceMotion }) {
    const reader = pet.closest('dialog');
    const faces = [makeFace(source, 'ks-source'), makeFace(pet, 'ks-reader')];
    const ready = new Map();
    let face = faces[0], activeClip = 'idle', requested = '', previousAction, cursor;
    let began = performance.now(), pausedAt = null, timer, gazeFrame = 0, movingUntil = 0, lastTick = 0;
    let turn, lastTurnSerial;
    // Eased posture of the active face: gaze offset, raised head and lowered book.
    const posture = { x: 0, y: 1.7, lift: 0, lower: 0 };
    let dwell = null, lastDwell = '', lookUp = null, nextLookUp = 0, attentionUntil = 0;

    function holdingBook() {
      return face.host.dataset.pose === 'read' && !face.host.hasAttribute('data-dragging') &&
        (!face.svg.dataset.clip || face.svg.dataset.clip === 'idle');
    }
    function settle(item) {
      item.svg.style.removeProperty('--ks-head-pose');
      item.bookGroup.style.removeProperty('transform');
      item.bubble?.draw(null);
    }
    function stopTurn() {
      if (!turn) return;
      turn.face.book.setTurn(0, 1);
      turn.face.svg.style.removeProperty('--ks-head-pose');
      turn = null;
      updateGaze();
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
        // A bubble still on the lips deflates as the paw moves into the turn.
        if (dwell && dwell.phase !== 'pop') shrink(now, turnShrinkTime);
      }
      updateGaze();
    }

    function emit(type) {
      face.host.dispatchEvent(new CustomEvent('ks:dwell', { detail: { type }, bubbles: true }));
    }
    function shrink(now, duration) {
      if (!dwell) return;
      // Deflate from what is on screen; a shrink that has not drawn yet keeps its start.
      const current = dwell.frame ?? dwell;
      dwell = { phase: 'shrink', start: now, duration, radius: current.radius ?? 0,
        stretch: current.stretch ?? 1, lower: posture.lower };
    }
    // The host page owns the clock: data-dwell="blow" with data-dwell-until (a
    // performance.now() time) starts a bubble, "pop" ends it, and removing the
    // attribute lets the bubble deflate back into the mouth.
    function dwellChanged() {
      const { dwell: value, dwellUntil } = face.host.dataset;
      const key = value === 'blow' ? 'blow ' + (dwellUntil || '') : value || '';
      if (key === lastDwell) return;
      lastDwell = key;
      const now = performance.now();
      if (value === 'blow') {
        const span = Number(dwellUntil) > now ? Number(dwellUntil) - now : fullBlowTime;
        dwell = reduceMotion.matches ? null : { phase: 'blow', start: now,
          availableBreaths: Math.max(2, exhaledBreaths(Math.max(0, span - lowerTime))) };
      } else if (value === 'pop') {
        emit('popped');
        if (dwell?.phase === 'blow' && !turn) {
          dwell = { phase: 'pop', start: now, radius: dwell.frame?.radius ?? 0,
            stretch: dwell.frame?.stretch ?? 1, lower: posture.lower };
        } else {
          if (dwell?.phase === 'blow') shrink(now, shrinkTime);
          emit('prompt');
        }
      } else if (dwell?.phase === 'blow') shrink(now, shrinkTime);
      updateGaze();
    }

    // What the bubble, breath, head and eyes are doing at this moment.
    function dwellFrame(now) {
      if (!dwell) return null;
      const t = now - dwell.start;
      const frame = { radius: 0, stretch: 1, pop: null, breath: 0, lower: 1, lift: .35, gaze: null };
      if (dwell.phase === 'blow') {
        frame.lower = smooth(clamp01(t / lowerTime));
        const breathing = t - lowerTime;
        if (breathing > 0) {
          const within = breathing % breathTime;
          if (within < inhaleTime) {
            // Drawing breath: the chest rises and the bubble holds its size.
            frame.breath = smooth(within / inhaleTime);
          } else {
            const v = (within - inhaleTime) / exhaleTime;
            frame.breath = 1 - smooth(v);
            frame.stretch = 1 + .07 * Math.sin(Math.PI * v);
          }
          frame.radius = bubbleRadius(exhaledBreaths(breathing), dwell.availableBreaths);
        }
        // Eyes on the bubble, edging forward and up as it grows.
        frame.gaze = bubbleGaze(frame.radius);
        dwell.frame = frame;
        return frame;
      }
      if (dwell.phase === 'shrink') {
        const k = clamp01(t / dwell.duration), eased = smooth(k);
        frame.radius = dwell.radius * (1 - eased);
        frame.stretch = 1 + (dwell.stretch - 1) * (1 - k) - .05 * Math.sin(Math.PI * k);
        frame.lower = dwell.lower * (1 - eased);
        frame.lift = .35 * (1 - eased);
        dwell.frame = frame;
        if (k >= 1) dwell = null;
        return frame;
      }
      // Pop, then glance down at the book, then raise it to read again.
      frame.pop = t < popTime ? t / popTime : null;
      frame.radius = frame.pop === null ? 0 : dwell.radius;
      frame.stretch = dwell.stretch;
      frame.gaze = t < 180 ? bubbleGaze(dwell.radius) : [-.3, 2.3];
      frame.settling = true;
      frame.lift = .35 * (1 - smooth(clamp01((t - 300) / 450)));
      frame.lower = dwell.lower * (1 - smooth(clamp01((t - 380) / 520)));
      if (t >= promptAt && !dwell.prompted) {
        dwell.prompted = true;
        emit('prompt');
      }
      if (t >= popSettled) dwell = null;
      return frame;
    }

    // The reader's eyes drift along a line of print, then hop back to the next.
    function readingGaze(now) {
      const line = 3400, u = (now % line) / line;
      const sweep = u < .9 ? u / .9 : 1 - smooth((u - .9) / .1);
      return [-1.1 + 2.1 * sweep, 1.85];
    }
    function pointerGaze(eye) {
      if (!cursor || !eye.bounds) return null;
      const matrix = eye.socket.getScreenCTM();
      if (!matrix || !matrix.a || !matrix.d) return null;
      const local = cursor.matrixTransform(matrix.inverse());
      const dx = local.x - eye.bounds[2] / 2, dy = local.y - eye.bounds[3] / 2;
      const distance = Math.max(18, Math.hypot(dx, dy));
      return [2.5 * dx / distance, 2 * dy / distance];
    }

    function dress(item) {
      const name = item.svg.dataset.clip;
      if (!name) {
        item.image.setAttribute('href', window.KanshanAppearance.poster);
        return;
      }
      const outfit = window.KanshanAppearance.outfit;
      if (outfit === 'original') {
        item.garment.setAttribute('display', 'none');
        item.garment.removeAttribute('href');
      } else {
        item.garment.setAttribute('href', directory + 'wardrobe-' + outfit + '-' + name + '.webp');
        item.garment.removeAttribute('display');
      }
    }
    document.addEventListener('ks:appearance', () => faces.forEach(dress));

    // One frame of the reading choreography: the page turn, the bubble and the
    // breath it rides on, where the eyes look, and how the head and book follow.
    function tick() {
      gazeFrame = 0;
      if (document.hidden) return;
      // Same clock as the turn and bubble start times.
      const now = performance.now();
      const dt = lastTick ? Math.min(64, Math.max(0, now - lastTick)) : 16;
      lastTick = now;
      const open = face.svg.hasAttribute('data-book-open');
      const lively = open && face.host.hasAttribute('data-lively') && !reduceMotion.matches;

      if (turn) {
        turn.progress = clamp01(turn.start + (now - turn.began) / book.turnDuration * turn.velocity);
        face.book.setTurn(turn.progress, turn.side);
        // At either end the sheet lies flat and both paws are back on the covers.
        if ((turn.velocity > 0 && turn.progress === 1) || (turn.velocity < 0 && turn.progress === 0)) turn = null;
      }
      const moment = dwellFrame(now);

      // Every so often, look up from the book: the eyes rise first, then the head.
      if (lively && !moment && !turn) {
        if (!nextLookUp) nextLookUp = now + 1800 + Math.random() * 1400;
        if (!lookUp && now >= nextLookUp) lookUp = { start: now, hold: 1300 + Math.random() * 900 };
        if (lookUp && now > lookUp.start + lookUp.hold) {
          lookUp = null;
          nextLookUp = now + 7000 + Math.random() * 8000;
        }
      } else if (lookUp || !lively) {
        lookUp = null;
        nextLookUp = 0;
      }

      let target = moment?.gaze, lift = moment ? moment.lift : 0;
      // A moving pointer catches his eye for a moment, even mid-bubble; the
      // look back at the book after a pop is the one beat it does not interrupt.
      if (lively && cursor && now < attentionUntil && !moment?.settling) {
        const toPointer = pointerGaze(face.eyes.find(eye => eye.bounds) || face.eyes[0]);
        if (toPointer) target = toPointer;
      }
      if (!target && lively) {
        if (lookUp) {
          const toPointer = pointerGaze(face.eyes.find(eye => eye.bounds) || face.eyes[0]);
          target = toPointer ? [toPointer[0], Math.min(toPointer[1], -.4)] : [.5, -1.5];
          lift = now - lookUp.start > 120 ? 1 : 0;
        } else target = readingGaze(now);
      }
      if (target) {
        posture.x = approach(posture.x, target[0], dt, eyeTau);
        posture.y = approach(posture.y, target[1], dt, eyeTau);
      }
      posture.lift = approach(posture.lift, lift, dt, headTau);
      if (Math.abs(posture.lift) < .002) posture.lift = 0;
      posture.lower = moment ? moment.lower : 0;

      // Eyes: the eased gaze while reading or blowing, otherwise the pointer.
      for (const eye of face.eyes) {
        if (!eye.bounds) continue;
        let x, y;
        if (target) [x, y] = [posture.x, posture.y];
        else {
          [x, y] = pointerGaze(eye) || [0, open ? 1.7 : 0];
          if (eye === face.eyes[0]) [posture.x, posture.y] = [x, y];
        }
        if (turn) {
          // Look at the corner first, follow the sheet over the spine, then return to the print.
          const p = turn.progress, sheet = book.sheet(p);
          const weight = p < book.look ? smooth(p / book.look) : 1 - smooth(clamp01((p - .84) / .16));
          x += (turn.side * Math.cos(Math.PI * sheet) * 1.9 - x) * weight;
          y += (2 - 1.2 * Math.sin(Math.PI * sheet) - y) * weight;
        }
        eye.pupil.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
      }

      // The head bows toward the paper during a turn and rises to look up or breathe in.
      const breath = moment?.breath ?? 0;
      let skew = -1.7 + 1.1 * posture.lift + .3 * breath, scale = .96 + .016 * posture.lift + .007 * breath;
      if (turn) {
        const q = book.handProgress(turn.progress);
        skew -= 1.3 * turn.side * Math.sin(2 * Math.PI * q);
        scale -= .036 * Math.sin(Math.PI * q) ** 2 + .01 * smooth(clamp01(turn.progress / book.look)) * (1 - q);
      }
      if (open && (turn || posture.lift || breath)) {
        face.svg.style.setProperty('--ks-head-pose', `skewX(${skew.toFixed(3)}deg) scaleY(${scale.toFixed(4)})`);
      } else face.svg.style.removeProperty('--ks-head-pose');
      // Lowering tips the top of the book away; the paws on the near edge stay put.
      if (open && posture.lower > .001) {
        face.bookGroup.style.transformOrigin = '99px 141px';
        face.bookGroup.style.transform = `scale(1, ${(1 - .1 * posture.lower).toFixed(4)})`;
      } else face.bookGroup.style.removeProperty('transform');

      // The bubble is anchored to the mouth of the frame currently on screen.
      const anchor = open && moment && face.svg.dataset.clip === 'idle' && mouth?.[Number(face.svg.dataset.frame)];
      face.bubble?.draw(anchor || null, moment || {});

      if (turn || dwell || lively || posture.lift || (cursor && now < movingUntil)) updateGaze();
      else lastTick = 0;
    }
    // Called with the host element when the character itself is moved, which
    // shifts the pointer's direction just as moving the pointer would.
    function updateGaze(moved) {
      if (moved instanceof Element && cursor) attentionUntil = performance.now() + attentionTime;
      if (!gazeFrame && !document.hidden) gazeFrame = requestAnimationFrame(tick);
    }
    // Official clips each begin from their own pose, so a cut from the middle of
    // one clip into the first frame of another visibly jumps. Hold the outgoing
    // frame above the incoming one and dissolve it over a few sprite frames.
    // The held book pins the lower body to frame zero, so it has its own take-up motion.
    function crossfade(item, next) {
      const { ghost, ghostLayers } = item;
      ghost.getAnimations().forEach(animation => animation.cancel());
      const opensBook = next === 'idle' && item.host.dataset.pose === 'read' && !item.host.hasAttribute('data-dragging');
      if (!item.svg.dataset.clip || item.svg.dataset.frame === undefined || reduceMotion.matches ||
          item.svg.hasAttribute('data-book-open') || opensBook) {
        ghost.setAttribute('display', 'none');
        return;
      }
      [item.image, item.garment].forEach((layer, i) => {
        const copy = ghostLayers[i];
        for (const name of ['href', 'width', 'height', 'x', 'y', 'display']) {
          const value = layer.getAttribute(name);
          if (value === null) copy.removeAttribute(name);
          else copy.setAttribute(name, value);
        }
      });
      ghost.removeAttribute('display');
      ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: blendTime, easing: 'cubic-bezier(.4,0,.6,1)' })
        .finished.then(() => ghost.setAttribute('display', 'none'), () => {});
    }
    function render(clip, name, index) {
      const cols = columns;
      if (face.svg.dataset.clip !== name) {
        crossfade(face, name);
        for (const layer of [face.image, face.garment]) {
          layer.setAttribute('width', cols * size);
          layer.setAttribute('height', Math.ceil(clip.frames.length / cols) * size);
        }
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
      for (const layer of [face.image, face.garment]) {
        layer.setAttribute('x', -cellX);
        layer.setAttribute('y', -cellY);
      }
      // Use the fitted frame-zero grip below the book and the live idle frame above it.
      face.anchor.setAttribute('transform', `translate(${cellX} ${cellY})`);
      face.eyes.forEach((eye, side) => {
        const bounds = side ? clip.farEyes?.[index] : clip.frames[index];
        eye.bounds = bounds;
        eye.socket.setAttribute('visibility', bounds ? 'visible' : 'hidden');
        if (!bounds) return;
        const [x, y, width, height, slot = index] = bounds;
        eye.socket.setAttribute('transform', `translate(${x} ${y})`);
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
      const index = reduceMotion.matches ? 0 : Math.floor(elapsed / frameTime);
      if (index >= clip.frames.length && activeClip !== 'idle' && !face.host.hasAttribute('data-dragging')) {
        // Keep the last displayed frame while a different requested action decodes.
        if (requested !== activeClip && ready.get(requested) !== true) return;
        choose('idle');
        return;
      }
      render(clip, activeClip, index % clip.frames.length);
      if (!reduceMotion.matches) timer = setTimeout(paint, frameTime - elapsed % frameTime);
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
          }).catch(() => ready.delete(name));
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
      if (changed) {
        stopTurn();
        settle(face);
        dwell = lookUp = null;
        lastDwell = '';
        posture.lift = posture.lower = 0;
      }
      face = next;
      if (changed) previousAction = undefined;
      if (reduceMotion.matches && dwell) {
        dwell = null;
        settle(face);
      }
      dwellChanged();
      const { action, dragging, pose } = face.host.dataset;
      const state = dragging ? 'carry' : action || (pose === 'read' ? 'read' : 'idle');
      const transition = state !== previousAction;
      const previous = previousAction;
      previousAction = state;
      if (state !== 'turn' || reduceMotion.matches || document.hidden) stopTurn();
      if (reduceMotion.matches) choose('idle');
      else if (state === 'carry' || state === 'nuzzle') choose('sway', transition);
      else if (state === 'wave') choose('wave', transition);
      else if (previous === 'carry' || state !== 'idle' || changed || !requested) choose('idle');
      // Keep short greeting/nuzzle triggers playing through the authored return pose.
      else paint();
      face.svg.toggleAttribute('data-book-open', holdingBook());
      const serial = face.host.dataset.turnSerial;
      if (!document.hidden && !reduceMotion.matches && state === 'turn' && serial !== lastTurnSerial) {
        lastTurnSerial = serial;
        startTurn(face.host.dataset.direction === 'left' ? -1 : 1);
      }
      updateGaze();
    }
    for (const item of faces) {
      new MutationObserver(synchronize).observe(item.host, {
        attributes: true, attributeFilter: ['data-action','data-pose','data-dragging','data-turn-serial',
          'data-dwell', 'data-dwell-until', 'data-lively'],
      });
      const moving = () => { movingUntil = performance.now() + 700; updateGaze(); };
      item.host.addEventListener('animationstart', moving);
      item.host.addEventListener('transitionstart', moving);
    }
    function point(event) {
      cursor = event.pointerType === 'touch' ? null : new DOMPoint(event.clientX, event.clientY);
      if (cursor) attentionUntil = performance.now() + attentionTime;
      updateGaze();
    }
    function resetEyes() { cursor = null; updateGaze(); }
    for (const type of ['pointermove', 'pointerdown']) window.addEventListener(type, point, {capture:true, passive:true});
    window.addEventListener('pointerout', event => { if (!event.relatedTarget) resetEyes(); });
    window.addEventListener('blur', resetEyes);
    window.addEventListener('resize', updateGaze);
    document.addEventListener('scroll', updateGaze, {capture:true, passive:true});
    document.addEventListener('ks:reader', synchronize);
    reduceMotion.addEventListener('change', synchronize);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopTurn();
        pausedAt = performance.now();
        clearTimeout(timer);
        cancelAnimationFrame(gazeFrame);
        gazeFrame = 0;
        cursor = null;
      } else {
        if (pausedAt !== null) {
          const away = performance.now() - pausedAt;
          began += away;
          // Breathing pauses with the tab; the bubble resumes where it was.
          if (dwell) dwell.start += away;
        }
        pausedAt = null;
        lastTick = 0;
        synchronize();
      }
    });
    synchronize();
    return updateGaze;
  }

  window.KanshanCharacter = {
    attach,
    // Shared with pages that pace or label the bubble.
    timing: { lowerTime, inhaleTime, exhaleTime, breathTime, promptAt, turnDuration: book.turnDuration },
  };
})();
