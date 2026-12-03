(() => {
  'use strict';

  const colors = ['rose', 'lemon', 'apricot', 'mint'];
  const sentenceHighlight = 'ks-ruler-sentence';
  const contextHighlight = 'ks-word-context';
  const keyHighlight = 'ks-word-key';
  const prose = 'p,li,blockquote';
  const excluded = 'figure,table,pre,code,math,svg,[data-formula],.equation,.formula,.katex,mjx-container';

  // The offline index uses UTF-16 offsets into the original block. Reject stale
  // annotations if an article was edited or a locally supplied block replaced it.
  function checkedWeights(text, row) {
    if (!row || row[0] !== text.length) return [];
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
    return (hash >>> 0).toString(16).padStart(8, '0') === row[1] ? row[2] : [];
  }

  function clearHighlights() {
    for (const name of [sentenceHighlight, contextHighlight, keyHighlight]) window.CSS?.highlights?.delete(name);
  }

  function clearWordStyle(body) {
    delete body.dataset.ksWordBrightness;
    delete body.dataset.ksWordFilm;
    body.style.removeProperty('--ks-film-percent');
  }

  // Index the original paragraphs once. A split paragraph keeps its colour even if
  // it starts in the middle of a list, an inline link or the facing page.
  function indexParagraphs(blocks) {
    let nextId = 0;
    const ids = new WeakMap();
    return blocks.map(block => {
      const segments = [];
      let offset = 0;
      for (const node of block.nodes) {
        const start = offset;
        offset += node.length;
        const parent = node.parentElement;
        if (!node.data.trim() || parent.closest(excluded)) continue;
        const paragraph = parent.closest(prose) || (block.node.matches('section,div') && block.node);
        if (!paragraph) continue;
        if (!ids.has(paragraph)) ids.set(paragraph, nextId++);
        const id = ids.get(paragraph);
        if (segments.at(-1)?.id === id) segments.at(-1).end = offset;
        else segments.push({ start, end: offset, id });
      }
      return segments;
    });
  }

  function makeLayer(leaf) {
    const body = leaf.querySelector('.ks-body');
    const layer = document.createElement('div');
    layer.className = 'ks-ruler-layer';
    layer.hidden = true;
    const bands = document.createElement('div');
    bands.className = 'ks-ruler-bands';
    bands.setAttribute('aria-hidden', 'true');
    const marker = document.createElement('i');
    marker.className = 'ks-ruler-rail';
    marker.setAttribute('aria-hidden', 'true');
    const handle = document.createElement('button');
    handle.type = 'button';
    handle.className = 'ks-ruler-handle';
    handle.setAttribute('aria-label', '移动阅读尺');
    handle.title = '拖动定位，也可用 ↑ ↓ 移动';
    layer.append(bands, marker, handle);
    leaf.append(layer);
    return { leaf, body, layer, bands, marker, handle };
  }

  function create({ leaves, textNodes, textRange }) {
    const layers = leaves.map(makeLayer);
    let state = null, source = null, paragraphs = [], frame = 0;
    const weightsByBlock = new Map();

    function paintWords(nodes, base, pieceEnd, sentence, block) {
      if (!weightsByBlock.has(block))
        weightsByBlock.set(block, checkedWeights(source[block].text, state.wordWeights?.[block]));
      const context = [], key = [];
      for (const [start, end, level] of weightsByBlock.get(block)) {
        if (start < sentence.start || end > sentence.end || start >= pieceEnd || end <= base) continue;
        const range = textRange(nodes, Math.max(start, base) - base, Math.min(end, pieceEnd) - base);
        (level === 2 ? key : context).push(range);
      }
      for (const [name, ranges] of [[contextHighlight, context], [keyHighlight, key]]) {
        if (!ranges.length) continue;
        const highlight = new Highlight(...ranges);
        // Word backgrounds must remain visible when follow mode repaints the whole sentence.
        highlight.priority = 1;
        CSS.highlights.set(name, highlight);
      }
    }

    function drawLeaf(view, activeId) {
      const { body, layer, bands, marker, handle } = view;
      const box = body.getBoundingClientRect();
      const { mode, intensity, sentence, wordBrightness } = state;
      layer.hidden = !box.height;
      if (layer.hidden) return false;

      const strips = [];
      const wordsEnabled = (mode === 'multi' || mode === 'single') &&
        (wordBrightness === 'soft' || wordBrightness === 'strong') && activeId != null;
      if (wordsEnabled) {
        body.dataset.ksWordFilm = mode === 'single' ? 'sky' : colors[activeId % colors.length];
        body.dataset.ksWordBrightness = wordBrightness;
        body.style.setProperty('--ks-film-percent', intensity * 100 + '%');
      } else clearWordStyle(body);
      let firstLine = null, lastLineBottom = 0;
      const lineHeight = parseFloat(getComputedStyle(body).lineHeight);
      const pad = Math.min(4, lineHeight * 0.12);
      for (const piece of body.children) {
        const block = Number(piece.dataset.ksBlock);
        const segments = paragraphs[block];
        if (!segments) continue;
        const nodes = textNodes(piece);
        const base = Number(piece.dataset.ksOffset);
        let offset = base, segmentIndex = 0;
        if (sentence?.block === block && nodes.length) {
          const from = Math.max(0, sentence.start - base);
          const to = Math.min(piece.textContent.length, sentence.end - base);
          if (from < to) {
            const range = textRange(nodes, from, to);
            if (window.CSS?.highlights && window.Highlight) {
              CSS.highlights.set(sentenceHighlight, new Highlight(range));
              if (wordsEnabled) paintWords(nodes, base, base + piece.textContent.length, sentence, block);
            }
            for (const rect of range.getClientRects()) {
              if (!rect.width || !rect.height || rect.bottom <= box.top || rect.top >= box.bottom) continue;
              const top = Math.max(0, rect.top - box.top);
              const bottom = Math.min(box.height, rect.bottom - box.top);
              if (firstLine === null) firstLine = (top + bottom) / 2;
              lastLineBottom = Math.max(lastLineBottom, bottom);
            }
          }
        }
        if (mode === 'marker' || !intensity) continue;
        for (const node of nodes) {
          const start = offset;
          offset += node.length;
          while (segments[segmentIndex]?.end <= start) segmentIndex++;
          const segment = segments[segmentIndex];
          if (!segment || segment.start >= offset || !node.data.trim() || node.parentElement.closest(excluded)) continue;
          if (mode === 'single' && segment.id !== activeId) continue;
          // Measure glyphs, not enclosing boxes: a tall inline image must never
          // become a tall strip. Adjacent lines of prose share one piece of film.
          const range = document.createRange();
          range.selectNodeContents(node);
          for (const rect of range.getClientRects()) {
            if (!rect.width || !rect.height || rect.bottom <= box.top || rect.top >= box.bottom) continue;
            const top = Math.max(0, rect.top - box.top - pad);
            const bottom = Math.min(box.height, rect.bottom - box.top + pad);
            const last = strips.at(-1);
            if (last?.id === segment.id && top <= last.bottom + lineHeight * .6) last.bottom = Math.max(last.bottom, bottom);
            else strips.push({ id: segment.id, top, bottom });
          }
        }
      }
      const fragment = document.createDocumentFragment();
      for (const { id, top, bottom } of strips) {
        const band = document.createElement('i');
        band.className = 'ks-ruler-band';
        band.dataset.color = mode === 'single' ? 'sky' : colors[id % colors.length];
        band.style.top = top + 'px';
        band.style.height = (bottom - top) + 'px';
        fragment.append(band);
      }
      bands.replaceChildren(fragment);
      bands.style.opacity = String(intensity);
      marker.hidden = firstLine === null;
      handle.hidden = marker.hidden;
      if (firstLine !== null) {
        marker.style.top = firstLine + 'px';
        marker.style.height = Math.max(3, lastLineBottom - firstLine) + 'px';
        handle.style.top = firstLine + 'px';
      }
    }

    function containsPosition(view, block, offset) {
      if (block == null || !view.body.clientWidth) return false;
      const piece = view.body.querySelector('[data-ks-block="' + block + '"]');
      if (!piece) return false;
      const start = Number(piece.dataset.ksOffset);
      return offset >= start && offset < start + Math.max(1, piece.textContent.length);
    }
    function draw() {
      if (!state) return;
      clearHighlights();
      const { anchor, sentence } = state;
      const focusedHandle = layers.some(view => view.handle === document.activeElement);
      const active = layers.find(view => containsPosition(view, anchor?.block, anchor?.offset))
        || layers.find(view => containsPosition(view, sentence?.block, sentence?.start))
        || layers.find(view => view.body.clientWidth && view.body.firstElementChild);
      const activeId = sentence && paragraphs[sentence.block]?.find(part => part.end > sentence.start && part.start < sentence.end)?.id;
      for (const view of layers) {
        if (view === active) drawLeaf(view, activeId);
        else {
          clearWordStyle(view.body);
          view.layer.hidden = true;
          view.bands.replaceChildren();
        }
      }
      if (focusedHandle && active && !active.handle.hidden && document.activeElement !== active.handle) {
        active.handle.focus({ preventScroll: true });
      }
    }
    function refresh() {
      if (state && !frame) frame = requestAnimationFrame(() => { frame = 0; draw(); });
    }
    for (const { body, leaf } of layers) {
      body.addEventListener('scroll', refresh, { passive: true });
      leaf.addEventListener('animationend', refresh);
    }
    function clear() {
      state = null;
      clearHighlights();
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      for (const { body, layer, bands } of layers) {
        clearWordStyle(body);
        layer.hidden = true;
        bands.replaceChildren();
      }
    }
    function render({ mode, intensity = .55, blocks, sentence, anchor, wordBrightness = 'off', wordWeights }) {
      if (mode === 'off' || !blocks?.length) { clear(); return; }
      if (source !== blocks || state?.wordWeights !== wordWeights) weightsByBlock.clear();
      if (source !== blocks) { source = blocks; paragraphs = indexParagraphs(blocks); }
      state = { mode, sentence, anchor, wordBrightness, wordWeights, intensity: Math.max(0, Math.min(1, intensity)) };
      draw();
    }
    return { render, clear };
  }
  window.KanshanRulerView = { create, checkedWeights };
})();
