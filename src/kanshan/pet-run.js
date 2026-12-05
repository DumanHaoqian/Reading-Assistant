(() => {
  'use strict';

  // Liu Kanshan running along a floor. The body, eye and outfit are the official
  // resting frame; the legs (which the official clips never move) are drawn
  // here, and both arms are lifted off the frame by scripts/build-pet-run.py so
  // they can pump against the stride.
  const art = window.KanshanOfficialArt;
  if (!art) return;
  const { size, columns } = art;
  const idle = art.clips.idle;
  const directory = 'assets/kanshan/';
  const eyeBox = idle.frames[0];
  const pi = Math.PI, rad = pi / 180;
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const clamp01 = n => clamp(n, 0, 1);
  const smooth = n => { n = clamp01(n); return n * n * (3 - 2 * n); };
  const lerp = (a, b, t) => a + (b - a) * t;
  const approach = (value, target, dt, tau) => target + (value - target) * Math.exp(-dt / tau);

  // Geometry in the 192-unit official frame. The near leg sits lower on screen,
  // as it does in the official pose.
  const hips = [[86, 150], [110, 150]];          // near, far
  const ground = [188.5, 186.5];
  const legLength = 31;
  // Shoulders of the arm by the tail and the arm by the nose.
  const shoulders = [[66.5, 106], [135.5, 112]];
  // The arm by the nose hangs from its shoulder to the paw; `grip` is the palm.
  const paw = { from: shoulders[1], grip: [139, 143] };
  paw.length = Math.hypot(paw.grip[0] - paw.from[0], paw.grip[1] - paw.from[1]);
  paw.rest = Math.atan2(paw.grip[1] - paw.from[1], paw.grip[0] - paw.from[0]);
  const pivot = [98, 152];                       // lean and squash about the hips
  const grabPoint = [100, 42];                   // where a hand lifts him
  const center = 98;                             // between the feet
  const reach = 64;                              // half his width, tail to nose
  // A boot drawn around its ankle, toe toward the nose.
  const boot = 'M-7-3.5L3-3.5C8.5-3.5 13.5-.5 13.5 3C13.5 5.6 11.8 6.5 9 6.5L-4.5 6.5C-7.6 6.5-9 4.6-9 2C-9-1-8.4-3.5-7-3.5Z';
  const sole = [[-7, 6.5], [11, 6.5]];           // heel and toe on the floor

  // Motion, in frame units and milliseconds.
  const maxSpeed = 240;                          // about 2.7 body widths a second
  const maxSwing = 30 * rad;
  const footLift = 9, bobDepth = 3;
  const noticeTime = 300, windupTime = 250, quickWindup = 150, flipTime = 170;
  const skidTime = 350, edgeSkid = 220, settleTime = 480, afterTime = 1500;
  const eyeTau = 85;

  function spring(s, target, dt, freq, zeta) {
    const w = 2 * pi * freq, steps = Math.max(1, Math.ceil(dt / 4)), h = dt / steps / 1000;
    for (let i = 0; i < steps; i++) {
      s.v += (-w * w * (s.x - target) - 2 * zeta * w * s.v) * h;
      s.x += s.v * h;
    }
    return s.x;
  }
  const mul = (m, n) => [
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
  ];
  const apply = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const about = ([x, y], m) => mul(mul([1, 0, 0, 1, x, y], m), [1, 0, 0, 1, -x, -y]);
  const rotate = (deg, at) => about(at, [Math.cos(deg * rad), Math.sin(deg * rad), -Math.sin(deg * rad), Math.cos(deg * rad), 0, 0]);
  const scale = (sx, sy, at) => about(at, [sx, 0, 0, sy, 0, 0]);
  const fmt = m => 'matrix(' + m.map(n => n.toFixed(4)).join(' ') + ')';

  // Where one foot is in the stride: planted and sliding back under the hip,
  // then lifted and swung forward. Pitch tips the toe up at contact and the
  // heel up at push-off.
  function stride(psi, half, s) {
    psi = ((psi % 1) + 1) % 1;
    if (psi < .5) {
      const u = psi / .5;
      const pitch = u < .25 ? -7 * (1 - u / .25) : u < .6 ? 0 : 22 * smooth((u - .6) / .4);
      return { dx: half * (1 - 2 * u), lift: 0, pitch: pitch * s };
    }
    const u = (psi - .5) / .5;
    const pitch = u < .25 ? 22 + 8 * smooth(u / .25) : 30 - 37 * smooth((u - .25) / .75);
    return { dx: half * (-1 + 2 * smooth(u)), lift: footLift * s * Math.sin(pi * u), pitch: pitch * s };
  }
  const blendPose = (a, b, t) => ({ dx: lerp(a.dx, b.dx, t), lift: lerp(a.lift, b.lift, t), pitch: lerp(a.pitch, b.pitch, t) });
  const standing = { dx: 0, lift: 0, pitch: 0 };

  function markup(id) {
    const leg = side => `<g class="ks-run-leg ks-run-leg-${side}">
        <line class="ks-run-shin" stroke="${side === 'near' ? '#141414' : '#0c0c0c'}" stroke-width="${side === 'near' ? 11.5 : 11}" stroke-linecap="round"/>
        <line class="ks-run-rim" stroke="#2e2e2e" stroke-width="2" stroke-linecap="round"/>
        <path class="ks-run-boot" fill="${side === 'near' ? '#141414' : '#0c0c0c'}" d="${boot}"/>
        <ellipse class="ks-run-shine" fill="#3c3c3c" opacity=".75" cx="7" cy="-.6" rx="3.6" ry="1.5"/>
      </g>`;
    return `<svg class="ks-fox ks-run" viewBox="0 0 ${size} ${size}" overflow="visible" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id="${id}-eye"><rect width="${eyeBox[2]}" height="${eyeBox[3]}"/></clipPath>
        <clipPath id="${id}-arm-0"><rect width="100" height="${size}"/></clipPath>
        <clipPath id="${id}-arm-1"><rect x="100" width="92" height="${size}"/></clipPath>
        <image id="${id}-arms" href="${directory}run-arms.webp" width="${size}" height="${size}"/>
      </defs>
      <g class="ks-run-floor">
        <ellipse class="ks-run-shadow" fill="#2b415c" cx="${center}" cy="${ground[0] + .5}" rx="34" ry="4.2"/>
        <g class="ks-run-dust" fill="#cfc4b2"></g>
      </g>
      <g class="ks-run-flip">
        ${leg('far')}${leg('near')}
        <g class="ks-run-body">
          <image href="${directory}run-body.webp" width="${size}" height="${size}"/>
          <image class="ks-run-garment" width="${size}" height="${size}" display="none"/>
          <g class="ks-run-eye"><image href="${idle.eyes}" width="${columns * idle.eyeCell}" height="${idle.eyeRows * idle.eyeCell}" clip-path="url(#${id}-eye)" preserveAspectRatio="none"/></g>
          <g class="ks-run-arm"><use href="#${id}-arms" clip-path="url(#${id}-arm-0)"/></g>
          <g class="ks-run-arm"><use href="#${id}-arms" clip-path="url(#${id}-arm-1)"/></g>
        </g>
      </g>
    </svg>`;
  }

  // host: a positioned element inside `stage`, sized by --pet-size; its bottom
  // edge sits on the stage's floor.
  function attach({ host, stage, id, reduceMotion, facing: startFacing = 1, onPhase = () => {}, readerTrack }) {
    const sprite = host.querySelector('.ks-pet-sprite') || host;
    sprite.innerHTML = markup(id);
    const svg = sprite.firstElementChild;
    const q = selector => svg.querySelector(selector);
    const el = {
      flip: q('.ks-run-flip'), body: q('.ks-run-body'), arms: [...svg.querySelectorAll('.ks-run-arm')], eye: q('.ks-run-eye'),
      garment: q('.ks-run-garment'), shadow: q('.ks-run-shadow'), dust: q('.ks-run-dust'),
      legs: ['near', 'far'].map(side => {
        const g = q('.ks-run-leg-' + side);
        return { g, shin: g.querySelector('.ks-run-shin'), rim: g.querySelector('.ks-run-rim'),
          boot: g.querySelector('.ks-run-boot'), shine: g.querySelector('.ks-run-shine') };
      }),
    };

    const ppu = () => readerTrack ? readerTrack.size / size : host.getBoundingClientRect().width / size || 1;
    const width = () => stage.clientWidth;
    const edges = () => {
      if (readerTrack) return readerTrack.limits;
      const margin = reach * ppu() + 6;
      return [margin, width() - margin];
    };

    let x = readerTrack ? 0 : width() * .25, home = x;
    let disposed = false, frozen = false;
    let v = 0;                                   // speed in frame units per second
    let facing = startFacing, flipFrom = null;   // during a flip, scaleX runs from flipFrom to facing
    let mode = 'idle', modeT = 0, next = null, plan = [], phase = 0;
    let lift = 0, liftV = 0, heldAt = null, dragX = null, dragVX = 0, pedal = 0;
    let skid = null, blockedSince = 0, clearSince = 0, timeScale = 1, opacity = 1, fading = null;
    let lastNow = 0, frame = 0, dustClock = 0, pointer = null;
    // An errand (the capsule machine): where the paw should be, where to look,
    // and whether he is on his way home again.
    let reachFor = null, lookPoint = null, returning = false, backFrom = 0, backBy = 0, afterCheer = 'wait';
    // A step can be back or forward (backBy < 0), quick or slow, and may keep hold of what the paw is on.
    let backTime = 340, backHold = false;
    // How he holds himself while reaching or waiting: { lean, down, squash }.
    let reachPose = null, waitPose = null;
    const reachWeight = { x: 0, v: 0 };
    const lean = { x: 0, v: 0 }, down = { x: 0, v: 0 }, squash = { x: 1, v: 0 }, arm = { x: 0, v: 0 };
    const swing = { x: 0, v: 0 };
    const weights = { gait: 0, brace: 0, ground: 1 };
    const gaze = [0, 0];
    const dust = [];

    function dress() {
      const outfit = window.KanshanAppearance?.outfit || 'original';
      if (outfit === 'original') el.garment.setAttribute('display', 'none');
      else {
        el.garment.setAttribute('href', directory + 'run-' + outfit + '.webp');
        el.garment.removeAttribute('display');
      }
    }
    dress();
    // A runner already on the floor keeps its rig, path and step when redressed.
    document.addEventListener('ks:appearance', dress);

    function enter(name, then = null) {
      mode = name;
      modeT = 0;
      next = then;
      onPhase(name);
      wake();
    }
    const target = () => plan[0];
    const direction = () => Math.sign(target() - x) || facing;

    // Start toward the first planned spot: notice it, turn if it is behind, wind up, go.
    function go() {
      if (!plan.length) return;
      if (reduceMotion?.matches) { enter('fade'); return; }
      if (['run', 'skid'].includes(mode)) {
        // Already moving: a spot behind means planting and turning around.
        if (direction() !== facing && mode === 'run') brake(edgeSkid, 'turn');
        return;
      }
      if (['held', 'fall'].includes(mode)) return;
      enter('notice');
    }
    // Back to where the errand started.
    function headHome() {
      returning = true;
      reachFor = null; lookPoint = null; reachPose = null; waitPose = null;
      plan = [0];
      go();
    }
    function brake(duration, reason = 'arrive') {
      skid = { v0: v, duration: duration, reason };
      enter('skid');
    }

    // ---- simulation ----------------------------------------------------------
    function step(dt) {
      modeT += dt;
      const p = ppu(), dir = facing;
      const gaitHalf = s => legLength * Math.sin(maxSwing * (.35 + .65 * s));
      const s = clamp01(v / maxSpeed);
      let leanTo = 0, downTo = 0, squashTo = 1, armTo = 0, freq = 4, zeta = .5;
      let gaitTo = 0, braceTo = 0, look = null;

      if (mode === 'wait' || mode === 'crank' || mode === 'cheer' || mode === 'reach') v = 0;
      if (mode === 'idle' || mode === 'after' || mode === 'peek') {
        v = 0;
        if (mode === 'after') {
          // Panting: quick shallow breaths that fade out, then a glance back at you.
          const fade = 1 - modeT / afterTime;
          squashTo = 1 + .016 * Math.sin(2 * pi * modeT / 300) * fade;
          look = pointer ? null : [-.8, .5];
          if (modeT >= afterTime) enter('idle');
        } else squashTo = 1 + .005 * Math.sin(2 * pi * performance.now() / 2600);
        if (mode === 'peek') {
          // Stopped short of the pointer; look up at it until it moves out of the way.
          if (!inPath()) {
            if (!clearSince) clearSince = performance.now();
            if (performance.now() - clearSince > 450) { clearSince = 0; enter('windup', 'run'); modeT = windupTime - quickWindup; }
          } else clearSince = 0;
        }
      } else if (mode === 'show-source') {
        // At the cited passage he plants his feet and glances up at the page.
        look = [2.2, -2];
        if (modeT >= 720) enter('flip', 'windup');
      } else if (mode === 'wait') {
        // At the machine: breathing, watching whatever the errand points at.
        const pose = waitPose?.() || {};
        squashTo = (pose.squash ?? 1) + .006 * Math.sin(2 * pi * modeT / 2200);
        leanTo = pose.lean ?? 0; downTo = pose.down ?? 0;
        look = lookPoint ? screenLook(lookPoint) : [0, .3];
        if (modeT > 15000) headHome();                          // never stranded
      } else if (mode === 'reach') {
        // Paw on something that moves (a ribbon, a lid): the arm by the nose rides
        // it, and the errand says how he leans into it, e.g. back for a tug.
        const pose = reachPose?.() || {};
        leanTo = pose.lean ?? 3; downTo = pose.down ?? .5; squashTo = pose.squash ?? 1;
        freq = pose.freq ?? 5;
        look = lookPoint ? screenLook(lookPoint) : reachFor ? screenLook(reachFor()) : [2.3, 1.2];
        if (modeT > 15000) headHome();
      } else if (mode === 'crank') {
        // Paw on the knob. Each half turn he leans into it and lets up again.
        const effort = Math.abs(Math.sin(pi * modeT / 360));
        leanTo = 5 + 4 * effort; downTo = 1 + 2.5 * effort; squashTo = .985 - .02 * effort;
        armTo = 0; freq = 6;
        look = reachFor ? screenLook(reachFor()) : [2.3, 1.2];
      } else if (mode === 'backstep') {
        // Two quick steps back without turning, so the capsule has room; or a
        // slow walk back with a ribbon in his paw, leaning into the pull; or a
        // step forward up to something.
        const k = clamp01(modeT / backTime), forward = backBy < 0;
        x = backFrom - facing * backBy * smooth(k);
        phase += (forward ? 1 : -1) * dt / 1000 * (backTime === 340 ? 2.6 : 1.4 / (backTime / 1000));
        gaitTo = .55 * Math.sin(pi * k);
        if (backHold && reachFor) {
          const pose = reachPose?.() || {};
          leanTo = pose.lean ?? -8; downTo = pose.down ?? 1.5; squashTo = pose.squash ?? 1; freq = pose.freq ?? 6;
          look = lookPoint ? screenLook(lookPoint) : screenLook(reachFor());
        } else {
          leanTo = forward ? 4 : -5; downTo = k < .5 ? -2 : 1; freq = 9;
          look = lookPoint ? screenLook(lookPoint) : [1.5, 1.5];
        }
        if (k >= 1) enter(backHold && reachFor ? 'reach' : 'wait');
      } else if (mode === 'cheer') {
        // A little hop with both paws up.
        const k = clamp01(modeT / 520);
        downTo = k < .22 ? 4 : k < .55 ? -11 : 0;
        squashTo = k < .22 ? .92 : k < .55 ? 1.06 : 1;
        armTo = k < .7 ? -55 : 0; freq = 9;
        look = [.4, -.8];
        if (k >= 1) { if (afterCheer === 'home') headHome(); else enter('wait'); }
      } else if (mode === 'notice') {
        // The eyes find the spot first.
        look = [2.4 * Math.sign(target() - x) * facing || 2.4, .4];
        if (modeT >= noticeTime) {
          if (direction() !== facing) enter('flip', 'windup');
          else enter('windup', 'run');
        }
      } else if (mode === 'flip') {
        if (flipFrom === null) { flipFrom = facing; facing = -facing; }
        // Squash onto the planted foot, hop a little as the nose swings round, land.
        const k = clamp01(modeT / flipTime);
        downTo = k < .3 ? 4 : k < .75 ? -7 : 2;
        squashTo = k < .3 ? .92 : k < .75 ? 1.04 : .96;
        freq = 9;
        if (modeT >= flipTime) {
          flipFrom = null;
          if (next === 'windup') { enter('windup', 'run'); modeT = windupTime - quickWindup; }
          else enter(next || 'idle');
        }
      } else if (mode === 'windup') {
        // Crouch and lean back, away from where he is going.
        downTo = 5; squashTo = .93; leanTo = -6; armTo = 20; freq = 6;
        look = [2.4, .3];
        if (modeT >= windupTime) {
          enter('run');
          v = maxSpeed * .3;
          squash.v += 2.2;                      // spring up into a stretch
          lean.v += 140;
          down.v -= 60;
        }
      } else if (mode === 'run') {
        const remaining = (target() - x) * dir / p;          // frame units ahead
        // A long errand is a dash: faster than a lap, the stride rate capped so
        // the legs stay legible while the feet skim.
        const dash = readerTrack?.speedScale || 1;
        const cruise = Math.min(maxSpeed * dash, Math.sqrt(Math.max(0, 2 * 900 * dash * Math.abs(target() - x) / p)));
        v = approach(v, cruise, dt, 170);
        phase += Math.min(v, maxSpeed * 1.5) * dt / 1000 / (4 * gaitHalf(s));
        gaitTo = 1;
        leanTo = 10 * s;
        downTo = bobDepth * s * (.5 - .5 * Math.cos(4 * pi * (phase - .05)));
        armTo = 0;
        freq = 12; zeta = .7;
        look = [2.3, .3];
        const following = plan[1] !== undefined && Math.sign(plan[1] - target()) === -dir;
        const stopIn = (following ? edgeSkid : skidTime) / 2000 * v;   // units covered while braking
        if (inPath()) {
          const gap = (pointer.x - x) * dir / p - reach * .9;
          brake(clamp(2000 * Math.max(4, gap) / Math.max(v, 1), 120, 420), 'blocked');
        } else if (remaining <= stopIn || remaining <= 0) brake(following ? edgeSkid : skidTime);
      } else if (mode === 'skid') {
        // Feet braced and sliding, leaning back; dust kicks up from the boots.
        const k = clamp01(modeT / skid.duration);
        v = skid.v0 * (1 - k);
        braceTo = 1; leanTo = -13 * (1 - k * .35); armTo = -30; downTo = 2; freq = 7; zeta = .6;
        look = [2.2, .4];
        dustClock += dt;
        if (dustClock > 55 && v > 25) { dustClock = 0; kick(); }
        if (k >= 1) {
          v = 0;
          if (skid.reason === 'blocked') enter('peek');
          else {
            if (skid.reason === 'arrive') plan.shift();
            if (plan.length && readerTrack?.source) enter('show-source');
            else if (plan.length && Math.sign(target() - x) !== facing) enter('flip', 'windup');
            else if (plan.length) { enter('windup', 'run'); modeT = windupTime - quickWindup; }
            else { lean.v -= 40; enter('settle'); }
          }
        }
      } else if (mode === 'settle') {
        // Follow-through: the lean swings past upright and settles.
        leanTo = 0; freq = 2.6; zeta = .32; downTo = 0;
        if (modeT >= settleTime) {
          if (readerTrack?.errand && !returning) {
            enter('wait');
            readerTrack.onArrive?.();
          } else if (readerTrack && facing !== startFacing) enter('flip', 'after');
          else enter('after');
        }
      } else if (mode === 'held') {
        // Hanging from a hand: legs keep pedalling, then dangle.
        v = 0;
        pedal = approach(pedal, .12, dt, 520);
        phase += dt / 1000 * 3.4 * Math.max(pedal, .12);
        look = pointer ? null : [0, -.6];
        squashTo = 1.03;                                     // hanging stretches him a little
        const vxLocal = dragVX * facing / p;                 // units per second
        spring(swing, clamp(vxLocal * .05, -22, 22), dt, 1.4, .22);
        dragVX = approach(dragVX, 0, dt, 160);
      } else if (mode === 'fall') {
        liftV -= 2600 * p * dt / 1000;
        lift += liftV * dt / 1000;
        spring(swing, 0, dt, 2, .5);
        phase += dt / 1000 * 2 * pedal;
        if (lift <= 0) {
          const impact = clamp(-liftV / (p * 600), .2, 1);
          lift = 0; liftV = 0;
          squash.x = 1 - .09 * impact; squash.v = 0;
          down.x = 6 * impact;
          weights.ground = 1;
          enter('settle');
          if (plan.length) setTimeout(go, 520);
        }
      } else if (mode === 'fade') {
        if (!fading) fading = { from: x, to: target() };
        opacity = modeT < 180 ? 1 - modeT / 180 : clamp01((modeT - 260) / 180);
        if (modeT >= 180 && x !== fading.to) {
          facing = Math.sign(fading.to - fading.from) || facing;
          x = fading.to;
        }
        if (modeT >= 440) {
          opacity = 1; fading = null; plan.shift();
          if (plan.length) setTimeout(() => enter('fade'), 600);
          else enter('idle');
        }
      }

      if (mode === 'run' || mode === 'skid') x += v * p * dt / 1000 * facing;
      x = clamp(x, ...edges());
      if (mode !== 'held' && mode !== 'fall') spring(swing, 0, dt, 2.5, .6);

      spring(lean, leanTo, dt, freq, mode === 'settle' ? zeta : .55);
      spring(down, downTo, dt, mode === 'run' || mode === 'flip' ? 12 : 6, .55);
      spring(squash, squashTo, dt, 5, .4);
      spring(arm, armTo, dt, 4, .5);
      reachWeight.x = approach(reachWeight.x, (mode === 'crank' || mode === 'reach' || (mode === 'backstep' && backHold)) && reachFor ? 1 : 0, dt, 80);
      weights.gait = approach(weights.gait, gaitTo, dt, 55);
      weights.brace = approach(weights.brace, braceTo, dt, 45);
      weights.ground = approach(weights.ground, mode === 'held' || (mode === 'fall' && lift > 2) ? 0 : 1, dt, 60);

      // Eyes lead every move; otherwise they find the pointer.
      if (!look) look = pointerLook();
      gaze[0] = approach(gaze[0], look[0], dt, eyeTau);
      gaze[1] = approach(gaze[1], look[1], dt, eyeTau);

      for (const d of dust) d.t += dt;
      while (dust.length && dust[0].t > 520) dust.shift();
      return gaitHalf(s);
    }

    function kick() {
      // A puff where each braced boot scrapes the floor, drifting back.
      const p = ppu();
      for (const [i, ahead] of [[0, 14], [1, 8]]) {
        dust.push({ x: x + facing * (hips[i][0] - center + ahead) * p, y: ground[i] - 1,
          r: 2.2 + Math.random() * 1.6, drift: -facing * (6 + Math.random() * 8), t: 0 });
      }
    }

    // A pointer resting on the floor just ahead stops him short.
    function inPath() {
      if (!pointer || mode === 'held' || mode === 'fall') return false;
      const p = ppu(), floorY = stage.getBoundingClientRect().bottom - (parseFloat(getComputedStyle(host).bottom) || 0);
      if (pointer.y < floorY - size * p * .95 || pointer.y > floorY + 6) return false;
      const ahead = (pointer.x - x) * facing / p;
      // Anything from over his nose to a stride or so ahead counts, so a skid that
      // ends close to the pointer never lets him run on through it.
      return ahead > -reach * .3 && ahead < reach * 1.6 + v * .25 &&
        (target() === undefined || (target() - pointer.x) * facing > 0);
    }
    function pointerLook() {
      return pointer ? screenLook({ x: pointer.clientX, y: pointer.clientY }) : [0, 0];
    }
    // Eyes toward a point on screen (or a function that returns one).
    function screenLook(point) {
      if (typeof point === 'function') point = point();
      const m = point && el.eye.getScreenCTM();
      if (!m) return [0, 0];
      const local = new DOMPoint(point.x, point.y).matrixTransform(m.inverse());
      const dx = local.x - eyeBox[2] / 2, dy = local.y - eyeBox[3] / 2;
      const d = Math.max(18, Math.hypot(dx, dy));
      return [2.5 * dx / d, 2 * dy / d];
    }

    // ---- drawing -------------------------------------------------------------
    function draw(half) {
      const p = ppu();
      const sy = squash.x, sx = 1 + (1 - sy) * .7;
      let m = [1, 0, 0, 1, 0, down.x];
      m = mul(m, rotate(lean.x, pivot));
      m = mul(m, scale(sx, sy, pivot));
      if (Math.abs(swing.x) > .01) m = mul(rotate(swing.x, grabPoint), m);
      el.body.setAttribute('transform', fmt(m));
      // Each arm swings against the leg on its own side: the arm by the tail goes
      // back as the near leg reaches forward, and the arm by the nose the other way.
      // Hanging from a hand, they just sway a little with the pedalling.
      // A pump reaches further forward than back, so the swing is biased forward.
      const pump = weights.gait * clamp01(v / maxSpeed);
      const stroke = pump * 21 * Math.cos(2 * pi * phase) + (1 - weights.ground) * 8 * pedal * Math.cos(2 * pi * phase);
      // Turning a knob, the arm by the nose reaches for it (stretching a little
      // along its own length to keep the paw on the grip) and the other arm braces back.
      const reaching = reachWeight.x;
      el.arms.forEach((g, i) => {
        const angle = arm.x - 9 * pump + (i ? -stroke : stroke) + (i ? 0 : 12 * reaching);
        let transform = `rotate(${angle.toFixed(2)} ${shoulders[i][0]} ${shoulders[i][1]})`;
        const target = i && reaching > .001 && reachFor?.();
        const ctm = target && el.body.getScreenCTM();
        if (ctm) {
          const local = new DOMPoint(target.x, target.y).matrixTransform(ctm.inverse());
          const dx = local.x - paw.from[0], dy = local.y - paw.from[1];
          const turn = (Math.atan2(dy, dx) - paw.rest) / rad;
          const stretch = lerp(1, clamp(Math.hypot(dx, dy) / paw.length, .75, 1.35), reaching);
          const axis = paw.rest / rad;
          const along = mul(mul(rotate(axis, [0, 0]), [stretch, 0, 0, 1, 0, 0]), rotate(-axis, [0, 0]));
          transform = fmt(mul(rotate(lerp(angle, turn, reaching), paw.from), about(paw.from, along)));
        }
        g.setAttribute('transform', transform);
      });
      el.eye.setAttribute('transform', `translate(${(eyeBox[0] + gaze[0]).toFixed(2)} ${(eyeBox[1] + gaze[1]).toFixed(2)})`);

      // Turning around: narrow to about half width, swap sides mid-hop, open out
      // the new way. Never edge-on, which reads as a flicker at this size.
      let fx = facing;
      if (flipFrom !== null) {
        const k = clamp01(modeT / flipTime);
        fx = k < .5 ? flipFrom * (1 - .45 * smooth(k / .5)) : facing * (.55 + .45 * smooth((k - .5) / .5));
      }
      el.flip.setAttribute('transform', `translate(${center} 0) scale(${fx.toFixed(4)} 1) translate(${-center} 0)`);

      // Legs: blend standing, running stride, braced skid, and dangling.
      const brace = [{ dx: legLength * Math.sin(maxSwing) * .9, lift: 0, pitch: -12 },
        { dx: legLength * Math.sin(maxSwing) * .35, lift: 0, pitch: -6 }];
      const s = clamp01(v / maxSpeed);
      el.legs.forEach((leg, i) => {
        const psi = phase + (i ? .5 : 0);
        let pose = blendPose(standing, stride(psi, half, Math.max(s, .35)), weights.gait);
        pose = blendPose(pose, brace[i], weights.brace);
        const hip = apply(m, hips[i]);
        const pitch = pose.pitch * rad;
        const low = Math.max(...sole.map(([a, b]) => a * Math.sin(pitch) + b * Math.cos(pitch)));
        let ax = hip[0] + pose.dx, ay = ground[i] - low - pose.lift;
        if (weights.ground < .999) {
          // Dangling straight down from the hip, pedalling slower and slower.
          const theta = (mode === 'held' || mode === 'fall' ? 28 * pedal : 0) * Math.sin(2 * pi * psi) * rad;
          const hx = hip[0] + legLength * Math.sin(theta), hy = hip[1] + legLength * Math.cos(theta) + 2;
          ax = lerp(hx, ax, weights.ground);
          ay = lerp(hy, ay, weights.ground);
        }
        const footPitch = weights.ground < .999 ? lerp(18 * pedal * Math.sin(2 * pi * psi + .8), pose.pitch, weights.ground) : pose.pitch;
        const top = [hip[0], hip[1] - 4];
        leg.shin.setAttribute('x1', top[0].toFixed(2)); leg.shin.setAttribute('y1', top[1].toFixed(2));
        leg.shin.setAttribute('x2', ax.toFixed(2)); leg.shin.setAttribute('y2', (ay - 1.5).toFixed(2));
        // A faint rim of light down the back edge, as on the official legs.
        const len = Math.hypot(ax - top[0], ay - top[1]) || 1;
        const nx = -(ay - top[1]) / len * 3.4, ny = (ax - top[0]) / len * 3.4;
        leg.rim.setAttribute('x1', (top[0] - nx).toFixed(2)); leg.rim.setAttribute('y1', (top[1] + 8 - ny).toFixed(2));
        leg.rim.setAttribute('x2', (ax - nx).toFixed(2)); leg.rim.setAttribute('y2', (ay - 4 - ny).toFixed(2));
        const t = `translate(${ax.toFixed(2)} ${ay.toFixed(2)}) rotate(${footPitch.toFixed(2)})`;
        leg.boot.setAttribute('transform', t);
        leg.shine.setAttribute('transform', t);
      });

      // Shadow and dust stay on the floor, whatever his position or facing.
      const liftUnits = lift / p;
      el.shadow.setAttribute('cy', (ground[0] + .5 + liftUnits).toFixed(2));
      el.shadow.setAttribute('rx', (34 * (1 - .35 * clamp01(liftUnits / 90))).toFixed(2));
      el.shadow.setAttribute('opacity', (.28 * (1 - .6 * clamp01(liftUnits / 90))).toFixed(3));
      el.dust.innerHTML = dust.map(d => {
        const k = d.t / 520;
        const cx = center + (d.x - x) / p + d.drift * k;
        return `<circle cx="${cx.toFixed(2)}" cy="${(d.y + liftUnits - 6 * k).toFixed(2)}" r="${(d.r * (1 + 1.4 * k)).toFixed(2)}" opacity="${(.7 * (1 - k)).toFixed(3)}"/>`;
      }).join('');

      if (readerTrack) readerTrack.place(x);
      else host.style.transform = `translate(${(x - center * p).toFixed(2)}px, ${(-lift).toFixed(2)}px)`;
      host.style.opacity = opacity < 1 ? opacity.toFixed(3) : '';
    }

    function tick(now) {
      frame = 0;
      const dt = lastNow ? Math.min(48, now - lastNow) * timeScale : 16;
      lastNow = now;
      const half = step(dt);
      if (disposed) return;
      draw(half);
      // Keep breathing and watching while the page is visible.
      if (!document.hidden) wake();
      else lastNow = 0;
    }
    function wake() { if (!frame && !disposed && !frozen) frame = requestAnimationFrame(tick); }

    // The reader owns the actual button, dragging and focus. Only borrow the
    // gait rig for this one trip; no preview event handlers or idle RAF survive.
    if (readerTrack) {
      draw(0);
      // An errand stops at the destination and waits to be sent home.
      plan = readerTrack.errand ? [readerTrack.destination] : [readerTrack.destination, home];
      go();
      const at = (...modes) => modes.includes(mode);
      return {
        freeze() { frozen = true; cancelAnimationFrame(frame); frame = 0; },
        dispose() {
          disposed = true; cancelAnimationFrame(frame); frame = 0;
          document.removeEventListener('ks:appearance', dress);
        },
        // Errand moves. `point` arguments are screen points or functions returning one.
        crank(getPoint) { reachFor = getPoint; if (at('wait', 'crank')) enter('crank'); },
        // Put the paw on a point that may move; pose() returns { lean, down, squash }.
        reach(getPoint, pose = null) {
          reachFor = getPoint; reachPose = pose;
          if (at('wait', 'crank', 'reach', 'backstep')) enter('reach');
        },
        release() { reachFor = null; reachPose = null; if (at('crank', 'reach')) enter('wait'); },
        // How he stands while he waits at the errand; null for upright.
        pose(fn) { waitPose = fn; wake(); },
        // A step back by `distance` px (forward when negative). With hold, the
        // paw stays on what it reached for, e.g. pulling a ribbon end along.
        stepBack(distance, { hold = false, time = 340 } = {}) {
          if (!at('wait', 'crank', 'reach')) return;
          backHold = hold && !!reachFor;
          if (!backHold) { reachFor = null; reachPose = null; }
          backFrom = x; backBy = distance; backTime = Math.max(200, time);
          enter('backstep');
        },
        lookAt(point) { lookPoint = point; wake(); },
        cheer(thenHome = false) {
          afterCheer = thenHome ? 'home' : 'wait';
          if (at('wait', 'crank', 'backstep', 'reach')) { reachFor = null; enter('cheer'); }
          else if (thenHome) headHome();
        },
        goHome() { if (!returning) headHome(); },
        get mode() { return mode; },
      };
    }

    // ---- input ---------------------------------------------------------------
    function track(event) {
      pointer = event.pointerType === 'touch' ? null : { x: event.clientX - stage.getBoundingClientRect().left,
        y: event.clientY, clientX: event.clientX, clientY: event.clientY };
      if (mode === 'held' && dragX !== null) {
        const nx = event.clientX - stage.getBoundingClientRect().left - dragX;
        const dtSec = Math.max(.008, (event.timeStamp - (heldAt || event.timeStamp)) / 1000);
        dragVX = lerp(dragVX, (nx - x) / dtSec, .5);
        heldAt = event.timeStamp;
        x = clamp(nx, ...edges());
        lift = clamp(stage.getBoundingClientRect().bottom - event.clientY - liftOffset, 0, stage.clientHeight - host.offsetHeight);
      }
      wake();
    }
    let liftOffset = 0;
    function pickUp(event) {
      if (reduceMotion?.matches || mode === 'fade') return;
      event.preventDefault();
      host.setPointerCapture?.(event.pointerId);
      const r = stage.getBoundingClientRect();
      dragX = event.clientX - r.left - x;
      liftOffset = r.bottom - event.clientY - lift;
      heldAt = event.timeStamp;
      grab(v);
    }
    function grab(speed = v) {
      // Whatever he was doing, the hand wins; running speed carries into the swing.
      pedal = Math.max(.45, clamp01(speed / maxSpeed));
      // The hand stops his shoulders, his body keeps going and swings forward under it.
      swing.v -= speed * .95;
      dragVX = 0;
      skid = null; flipFrom = null;
      enter('held');
    }
    function release() {
      if (mode !== 'held') return;
      dragX = null;
      liftV = 0;
      enter('fall');
    }
    host.addEventListener('pointerdown', pickUp);
    window.addEventListener('pointermove', track, { passive: true });
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    document.documentElement.addEventListener('pointerleave', () => { pointer = null; wake(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { lastNow = 0; wake(); } });

    wake();
    return {
      lap() {
        const [lo, hi] = edges();
        const far = Math.abs(hi - x) >= Math.abs(x - lo) ? hi : lo;
        plan = [far, home];
        go();
      },
      runTo(fraction) {
        const [lo, hi] = edges();
        plan = [clamp(fraction * width(), lo, hi)];
        go();
      },
      stop() {
        plan = [];
        if (mode === 'run') { brake(skidTime, 'stop'); }
        else if (['notice', 'windup', 'peek'].includes(mode)) enter('settle');
      },
      turn() {
        const [lo, hi] = edges();
        if (mode === 'run') { plan = [facing > 0 ? lo : hi, home]; brake(edgeSkid, 'turn'); }
        else if (['idle', 'after', 'settle'].includes(mode)) enter('flip', 'idle');
      },
      // A hand lifts him for a moment, then lets go.
      grabFor(duration = 1200) {
        if (reduceMotion?.matches) return;
        const speed = v;
        grab(speed);
        const r0 = performance.now(), from = lift, to = host.offsetHeight * .55;
        const raise = () => {
          if (mode !== 'held') return;
          const k = smooth((performance.now() - r0) / 180 / Math.max(timeScale, .05) * 1);
          lift = lerp(from, to, k);
          x = clamp(x + speed * facing * ppu() * .016 * timeScale * (1 - k), ...edges());
          if (k < 1) requestAnimationFrame(raise);
        };
        requestAnimationFrame(raise);
        setTimeout(release, duration / Math.max(timeScale, .05));
      },
      set facing(value) { if (mode === 'idle') { facing = value; wake(); } },
      get facing() { return facing; },
      set timeScale(value) { timeScale = value; },
      get mode() { return mode; },
      get running() { return mode !== 'idle'; },
      reset() {
        plan = []; v = 0; lift = 0; liftV = 0; x = home; skid = null; flipFrom = null; opacity = 1;
        dust.length = 0; enter('idle');
      },
      relayout() { home = width() * .25; wake(); },
    };
  }

  window.KanshanRun = { attach, markup, maxSpeed };
})();
