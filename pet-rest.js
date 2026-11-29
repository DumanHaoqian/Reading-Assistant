(() => {
  'use strict';

  const size = 192, columns = 10;
  const napFrames = 26, ballFrames = 67;
  const closeMs = 1400, ballFrameMs = 50, wakeMs = 320;
  const clamp = n => Math.max(0, Math.min(1, n));
  const mix = (a, b, t) => a + (b - a) * t;
  function ease(n) {
    const t = clamp(n);
    return t * t * (3 - 2 * t);
  }
  function markup(id) {
    return `<g class="ks-break-scene" stroke-linejoin="round" stroke-linecap="round">
      <g clip-path="url(#${id}-frame)">
        <image class="ks-break-actor" width="${columns * size}" preserveAspectRatio="none"/>
        <g class="ks-break-wear"></g>
      </g>
      <g class="ks-break-book">
        <path class="ks-break-back" fill="url(#${id}-book-cloth)" stroke="#29445b" stroke-width="1"/>
        <path class="ks-break-pages" fill="url(#${id}-book-right-paper)" stroke="#b8aa90" stroke-width=".7"/>
        <path class="ks-break-print" fill="none" stroke="#aa9c84" stroke-width=".8"/>
        <path class="ks-break-ribbon" fill="#ba523e" stroke="#8c3b32" stroke-width=".52"/>
        <path class="ks-break-front" stroke="#4f6979" stroke-width=".88"/>
        <path class="ks-break-trim" fill="none" stroke="#9cb5bd" stroke-width=".82"/>
        <path class="ks-break-emblem" fill="none" stroke="#d5c59b" stroke-width=".88"/>
        <path class="ks-break-spine" fill="none" stroke="#9fb1bb" stroke-width="1.5"/>
      </g>
      <path class="ks-break-heart" fill="#d47877" stroke="#95575d" stroke-width="1.1"
        d="M137 53C134 51 128 46 128 42Q128 37 132 37Q135 37 137 40Q140 36 143 37Q148 38 147 43C146 47 140 51 137 53Z"/>
    </g>`;
  }

  // The free edge sweeps up through a half circle around the gutter. The
  // bookmark stays between both boards, with its swallowtail over the edge.
  function bindBook(svg) {
    const part = name => svg.querySelector('.ks-break-' + name);
    const book = part('book'), back = part('back'), paper = part('pages'), ink = part('print'),
      front = part('front'), trim = part('trim'), emblem = part('emblem'), spine = part('spine'), ribbon = part('ribbon');
    const boardColor = back.getAttribute('fill');
    const path = (points, closed = true) => 'M' + points.map(([x,y]) =>
      x.toFixed(2) + ' ' + y.toFixed(2)).join('L') + (closed ? 'Z' : '');
    const between = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
    const shifted = ([x,y], dy) => [x, y + dy];
    return function draw(progress, onGround) {
      const fold = ease((progress - .2) / .68);
      const lean = ease((progress - .32) / .68);
      const far = between([100,126],[94,119],lean);
      const near = between([98,145],[100,151],lean);
      const rFar = between([133,118],[124,104],lean);
      const rNear = between([137,136],[134,136],lean);
      const lift = Math.sin(Math.PI * fold);
      const sweep = (hinge, opposite, length, depth) => [
        hinge[0] + mix(-length, opposite[0] - hinge[0], (1 - Math.cos(Math.PI * fold)) / 2),
        mix(hinge[1] - depth, opposite[1] - 2, fold) - 30 * lift,
      ];
      const lFar = sweep(far, rFar, 36, 6), lNear = sweep(near, rNear, 38, 8);
      const q = (u, v) => between(between(far, rFar, u), between(near, rNear, u), v);
      back.setAttribute('d', path([far,rFar,shifted(rNear,3.5),shifted(near,3.5)]));
      paper.setAttribute('d', path([far,rFar,rNear,near]));
      ink.setAttribute('d', [.26,.48,.68].map(v => path([q(.18,v),q(v === .68 ? .7 : .85,v)], false)).join(''));
      front.setAttribute('d', path([far,lFar,lNear,near]));
      front.setAttribute('fill', fold < .5 ? '#f4ebd7' : boardColor);
      const panelLine = (u,v) => between(between(far,lFar,u),between(near,lNear,u),v);
      trim.setAttribute('d', path([panelLine(.12,.12),panelLine(.89,.12),panelLine(.89,.85)], false));
      trim.setAttribute('opacity', fold < .5 ? '.25' : '.88');
      emblem.setAttribute('d', path([panelLine(.30,.59),panelLine(.47,.39),panelLine(.54,.50),
        panelLine(.62,.42),panelLine(.72,.55)],false));
      emblem.setAttribute('opacity', ease((fold - .54) / .30));
      spine.setAttribute('d', path([far,near],false));
      const insertion = ease(progress / .22);
      const tab = q(.62,mix(.2,.79,insertion));
      const tail = q(.62,mix(.4,1.36,insertion));
      ribbon.setAttribute('d',path([tab,[tab[0]+4.1,tab[1]-1],[tail[0]+4.1,tail[1]-1],
        [tail[0]+2,tail[1]-2.9],tail]));
      ribbon.setAttribute('opacity', insertion);
      // Roll the closed book toward his feet while he has both paws full.
      book.setAttribute('transform', `translate(${-19 * onGround} ${83 * onGround}) scale(${1 - .31 * onGround})`);
    };
  }

  function attach(svg, host, reader) {
    const actor = svg.querySelector('.ks-break-actor');
    const clothing = window.KanshanSkin.layers(svg.querySelector('.ks-break-wear'));
    const drawBook = bindBook(svg);
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const cache = new Map();
    const decoded = new Set();
    let phase = '', progress = 0, frame = 0, tick = 0, silentTimer = 0, generation = 0;
    let resting = false, playing = false, visibleClip = 'nap', nuzzleQueued = false;
    const quiet = () => host.dataset.quiet === 'true' || media.matches;
    let baked, overlays;
    function readSkin() {
      const worn = window.KanshanSkin.items();
      baked = window.KanshanSkin.bakedGarment(worn);
      overlays = worn.filter(item => item !== baked);
    }
    readSkin();
    const asset = kind => 'assets/kanshan/break-' + kind + '-' + baked + '.webp';
    function load(kind) {
      const url = asset(kind);
      if (!cache.has(url)) {
        const image = new Image();
        image.src = url;
        cache.set(url, image.decode().then(() => {
          decoded.add(url);
          return image;
        }).catch(error => {
          cache.delete(url);
          throw error;
        }));
      }
      return cache.get(url);
    }
    function draw(kind, index) {
      const url = asset(kind);
      if (!decoded.has(url)) {
        load(kind).catch(() => {});
        return;
      }
      if (actor.getAttribute('href') !== url) {
        actor.setAttribute('height', Math.ceil((kind === 'nap' ? napFrames : ballFrames) / columns) * size);
        actor.setAttribute('href', url);
      }
      frame = index;
      visibleClip = kind;
      actor.dataset.clip = kind;
      actor.dataset.frame = index;
      actor.setAttribute('x', -(index % columns) * size);
      actor.setAttribute('y', -Math.floor(index / columns) * size);
      clothing.dress(kind, kind === 'nap' ? napFrames : ballFrames, overlays);
      clothing.frame(index);
    }
    function setPhase(next) {
      phase = next;
      if (next) svg.dataset.breakPhase = next;
      else delete svg.dataset.breakPhase;
    }
    function cancel() {
      cancelAnimationFrame(tick);
      clearTimeout(silentTimer);
      if (phase === 'nuzzle') setPhase('nap');
      return ++generation;
    }
    function playControl(on) {
      const button = reader.querySelector('.ks-pet-play-ball');
      if (button) button.setAttribute('aria-busy', String(on));
      for (const touch of reader.querySelectorAll('.ks-rest-nuzzle, .ks-pet-nuzzle')) touch.disabled = on;
    }
    function nuzzle() {
      if (!reader.open || !resting || playing || document.hidden || phase === 'nuzzle') return;
      if (phase !== 'nap') {
        nuzzleQueued = true;
        return;
      }
      setPhase('nuzzle');
      silentTimer = setTimeout(() => setPhase('nap'), 925);
    }
    function showBook(closed) {
      const id = cancel();
      playing = false;
      playControl(false);
      if (!closed && (!reader.open || !phase)) {
        progress = 0;
        setPhase('');
        return;
      }
      load('nap').then(() => {
        if (generation !== id) return;
        const goal = closed ? 1 : 0, start = progress;
        const began = performance.now();
        setPhase(closed ? 'closing' : 'opening');
        function step(now) {
          progress = quiet() || document.hidden ? goal :
            clamp(start + (closed ? 1 : -1) * Math.max(0, now - began) / closeMs);
          draw('nap', Math.round(ease(progress) * (napFrames - 1)));
          drawBook(progress, false);
          if (progress !== goal) tick = requestAnimationFrame(step);
          else {
            setPhase(closed ? 'nap' : '');
            if (closed && nuzzleQueued) {
              nuzzleQueued = false;
              nuzzle();
            }
          }
        }
        step(began);
      }).catch(() => { if (generation === id) setPhase(''); });
    }
    function play() {
      if (!reader.open || !resting || playing || document.hidden) return;
      const id = cancel();
      playing = true;
      nuzzleQueued = false;
      playControl(true);
      function done() {
        if (generation !== id) return;
        progress = 1;
        showBook(true);
        document.dispatchEvent(new Event('ks:ball-returned'));
      }
      load('ball').then(() => {
        if (id !== generation) return;
        progress = 1;
        setPhase('ball');
        const start = performance.now();
        function step(now) {
          if (quiet()) {
            drawBook(1, 1);
            draw('ball', 11);
            silentTimer = setTimeout(done, 800);
            return;
          }
          const elapsed = now - start;
          const playMs = ballFrames * ballFrameMs;
          if (elapsed < wakeMs || elapsed >= wakeMs + playMs) {
            const waking = elapsed < wakeMs;
            const placement = waking ? ease(elapsed / wakeMs) : 1 - ease((elapsed - wakeMs - playMs) / wakeMs);
            if (!waking && placement === 0) { done(); return; }
            draw('nap', Math.round((1 - placement) * (napFrames - 1)));
            drawBook(1, placement);
          } else {
            draw('ball', Math.floor((elapsed - wakeMs) / ballFrameMs));
            drawBook(1, 1);
          }
          tick = requestAnimationFrame(step);
        }
        step(start);
      }).catch(done);
    }
    function sync() {
      const next = reader.open && host.hasAttribute('data-resting');
      if (next !== resting || (!reader.open && phase)) {
        nuzzleQueued = false;
        resting = next;
        if (next) load('ball').catch(() => {});
        showBook(next);
      } else if (document.hidden || quiet()) {
        if (document.hidden) {
          nuzzleQueued = false;
          if (playing || phase === 'nuzzle') showBook(resting);
        }
        if (phase === 'closing' || phase === 'opening') showBook(resting);
      }
    }
    document.addEventListener('ks:appearance', () => {
      readSkin();
      if (!phase) return;
      const kind = visibleClip;
      load(kind).then(() => {
        if (phase && kind === visibleClip) draw(kind, frame);
      }).catch(() => {});
    });
    document.addEventListener('ks:play-ball', play);
    reader.addEventListener('ks:rest-nuzzle', nuzzle);
    document.addEventListener('ks:reader', sync);
    document.addEventListener('visibilitychange', sync);
    media.addEventListener('change', sync);
    new MutationObserver(sync).observe(host, {attributes:true, attributeFilter:['data-resting','data-quiet']});
    new MutationObserver(sync).observe(reader, {attributes:true, attributeFilter:['open']});
    sync();
  }
  window.KanshanRest = {markup, attach};
})();
