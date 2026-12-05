(() => {
  'use strict';

  // A soap-film bubble blown from the corner of Kanshan's mouth, drawn in the
  // official 192-unit frame. Its near end never leaves the anchor: the far end
  // grows outward, and the film fades out where it overlaps the fur.
  // A small bead points forward; a full bubble sags under its own weight and
  // hangs below the nose instead of rising over it.
  const smallAngle = 14, fullAngle = 78;
  // It always comes out in front of the muzzle: from a little above level to
  // straight down. Above that the film, drawn behind the head, would rise out
  // of the top of his head. Where a full bubble does not fit (docked in a
  // corner, or drawn large), it grows only as big as the room allows.
  const fan = [-15, 96], minFull = 24;
  // The near edge sits inside the lip, so no background shows between them.
  const inset = .55;
  const maxRadius = 88;
  // Keep the rim and shine visible when the character is drawn small.
  const minRimPx = 1.5, minShinePx = 1;
  const fmt = n => n.toFixed(2);

  function markup(id) {
    return `<g class="ks-bubble" display="none" aria-hidden="true">
      <defs>
        <radialGradient id="${id}-bubble-film" cx=".46" cy=".44" r=".58">
          <stop offset="0" stop-color="#ffffff" stop-opacity=".08"/>
          <stop offset=".62" stop-color="#a3dfed" stop-opacity=".45"/>
          <stop offset=".88" stop-color="#c7e3f4" stop-opacity=".5"/>
          <stop offset="1" stop-color="#9fc8e3" stop-opacity=".8"/>
        </radialGradient>
        <linearGradient id="${id}-bubble-edge" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#8fb9d6" stop-opacity="0"/>
          <stop offset=".22" stop-color="#8fb9d6" stop-opacity=".85"/>
          <stop offset="1" stop-color="#437e9c" stop-opacity=".9"/>
        </linearGradient>
      </defs>
      <g class="ks-bubble-body">
        <ellipse class="ks-bubble-film" fill="url(#${id}-bubble-film)" stroke="url(#${id}-bubble-edge)"/>
        <path class="ks-bubble-shine" fill="none" stroke="#fff" stroke-linecap="round"/>
        <circle class="ks-bubble-glint" fill="#fff"/>
      </g>
      <g class="ks-bubble-burst" fill="none" stroke="#9cc3dd" stroke-linecap="round">
        <ellipse class="ks-bubble-ring"/>
        ${[0, 1, 2, 3, 4].map(() => '<circle class="ks-bubble-drop" fill="#cfe6f4" stroke="none"/>').join('')}
      </g>
    </g>`;
  }

  function bind(svg) {
    const root = svg.querySelector('.ks-bubble');
    const body = root.querySelector('.ks-bubble-body');
    const film = root.querySelector('.ks-bubble-film');
    const shine = root.querySelector('.ks-bubble-shine');
    const glint = root.querySelector('.ks-bubble-glint');
    const edge = root.querySelector('linearGradient');
    const burst = root.querySelector('.ks-bubble-burst');
    const ring = root.querySelector('.ks-bubble-ring');
    const drops = Array.from(root.querySelectorAll('.ks-bubble-drop'));
    const stage = svg.closest('dialog');
    let lastBounds, targetAngle = fullAngle, fullRadius = maxRadius;

    // Pick a direction and a full size for the entire breath sequence, inside
    // the stage, leaving space for the ring that widens when it pops.
    function planDirection(matrix) {
      const rect = stage?.getBoundingClientRect();
      const bounds = [Math.max(0, rect?.left ?? 0), Math.max(0, rect?.top ?? 0),
        Math.min(innerWidth, rect?.right ?? innerWidth), Math.min(innerHeight, rect?.bottom ?? innerHeight)];
      const key = [...bounds, matrix.e, matrix.f, matrix.a, matrix.d];
      if (lastBounds && key.every((value, i) => value === lastBounds[i])) return;
      lastBounds = key;
      // A stable point halfway through the idle frames avoids steering on a blink.
      const lip = new DOMPoint(132, 95).matrixTransform(matrix);
      const scale = Math.hypot(matrix.a, matrix.b) || 1;
      // The largest radius whose bubble, centred one radius out along the
      // angle, stays inside the bounds on every side.
      function fit(angle) {
        const rad = angle * Math.PI / 180, dx = Math.cos(rad), dy = Math.sin(rad);
        const sx = (matrix.a * dx + matrix.c * dy) / scale, sy = (matrix.b * dx + matrix.d * dy) / scale;
        const ring = 1.12, pad = 7;
        return Math.min(
          (bounds[2] - pad - lip.x) / (scale * (ring + sx)), (lip.x - pad - bounds[0]) / (scale * (ring - sx)),
          (bounds[3] - pad - lip.y) / (scale * (ring + sy)), (lip.y - pad - bounds[1]) / (scale * (ring - sy)));
      }
      // As large as possible up to full size, then as close to hanging as possible.
      let best = -Infinity;
      for (let angle = fan[0]; angle <= fan[1]; angle += 2) {
        const room = Math.min(maxRadius, fit(angle));
        const score = room - .12 * Math.abs(angle - fullAngle);
        if (score > best) { best = score; targetAngle = angle; fullRadius = room; }
      }
      fullRadius = Math.max(minFull, Math.min(maxRadius, fullRadius));
      root.dataset.full = fullRadius.toFixed(1);
    }

    // radius: half the reach from the lip, on a 0..maxRadius growth curve that
    // is scaled to the room in front of him. stretch > 1 narrows the sides while
    // air is pushed in, so the far end never retreats. pop: 0..1 of a burst.
    function draw(anchor, { radius: grown = 0, stretch = 1, pop = null } = {}) {
      if (!anchor || (grown < .05 && pop === null)) {
        root.setAttribute('display', 'none');
        return;
      }
      root.removeAttribute('display');
      const matrix = svg.getScreenCTM();
      if (matrix) planDirection(matrix);
      const pixelsPerUnit = matrix ? Math.hypot(matrix.a, matrix.b) : 1;
      const radius = grown * fullRadius / maxRadius;
      const rx = radius, ry = radius / stretch;
      // Turn towards open space while the bubble is still a bead. Once large,
      // it grows along that direction instead of swinging from side to side.
      const sag = Math.min(1, grown / (maxRadius * .32));
      const angle = smallAngle + (targetAngle - smallAngle) * sag;
      const direction = [Math.cos(angle * Math.PI / 180), Math.sin(angle * Math.PI / 180)];
      const px = 1 / Math.max(.05, pixelsPerUnit);
      const near = [anchor[0] - direction[0] * inset, anchor[1] - direction[1] * inset];
      const center = [near[0] + direction[0] * rx, near[1] + direction[1] * rx];
      const place = `translate(${fmt(center[0])} ${fmt(center[1])}) rotate(${fmt(angle)})`;

      body.setAttribute('display', pop === null ? 'inline' : 'none');
      burst.setAttribute('display', pop === null ? 'none' : 'inline');
      if (pop === null) {
        body.setAttribute('transform', place);
        film.setAttribute('rx', fmt(rx));
        film.setAttribute('ry', fmt(ry));
        film.setAttribute('stroke-width', fmt(Math.max(minRimPx * px, Math.min(.55, .2 + .03 * radius))));
        // Fade the rim from the lip outward, in the frame's own coordinates.
        edge.setAttribute('x1', fmt(-rx));
        edge.setAttribute('y1', 0);
        edge.setAttribute('x2', fmt(rx));
        edge.setAttribute('y2', 0);
        // A crescent of light on the upper far side, and a small glint opposite.
        const arc = (t, s = .72) => [s * rx * Math.cos(t), s * ry * Math.sin(t)];
        const [a, b] = [arc(-1.25), arc(-.35)];
        shine.setAttribute('d', `M${fmt(a[0])} ${fmt(a[1])}A${fmt(.72 * rx)} ${fmt(.72 * ry)} 0 0 1 ${fmt(b[0])} ${fmt(b[1])}`);
        shine.setAttribute('stroke-width', fmt(Math.max(minShinePx * px, .12 * radius)));
        shine.setAttribute('opacity', fmt(Math.min(.9, .25 + .08 * radius)));
        glint.setAttribute('cx', fmt(-.38 * rx));
        glint.setAttribute('cy', fmt(.42 * ry));
        glint.setAttribute('r', fmt(Math.max(.15, .07 * radius)));
        glint.setAttribute('opacity', fmt(Math.min(.8, .1 + .07 * radius)));
        return;
      }
      // The film snaps back into a faint ring that widens and fades, while a few
      // droplets drift outward. Everything is gone by the end of the burst.
      burst.setAttribute('transform', place);
      const ease = 1 - (1 - pop) ** 2;
      const ringScale = 1 + .09 * ease;
      ring.setAttribute('rx', fmt(rx * ringScale));
      ring.setAttribute('ry', fmt(ry * ringScale));
      ring.setAttribute('stroke-width', fmt(Math.max(minRimPx * px, .45) * (1 - pop)));
      ring.setAttribute('opacity', fmt(.75 * (1 - Math.min(1, pop * 1.6))));
      drops.forEach((drop, i) => {
        const t = -2.3 + i * 1.15;
        const reach = 1 + .10 * ease;
        drop.setAttribute('cx', fmt(rx * reach * Math.cos(t)));
        drop.setAttribute('cy', fmt(ry * reach * Math.sin(t) + .4 * pop * pop));
        drop.setAttribute('r', fmt(Math.max(.6 * px, .28 + .03 * radius) * (1 - .6 * pop)));
        drop.setAttribute('opacity', fmt(.85 * (1 - pop)));
      });
    }
    draw(null);
    return { draw };
  }

  window.KanshanBubble = { markup, bind, maxRadius };
})();
