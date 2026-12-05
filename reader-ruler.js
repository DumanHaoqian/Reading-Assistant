(() => {
  'use strict';

  const preferenceKey = 'kanshan.reader.ruler.settings';
  // 阅读尺 is one of the four page styles. It has no settings: four colours at
  // standard strength, with no word brightening.
  const strength = .8, wordBrightness = 'off';
  function readSetting(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  }
  function writeSetting(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Keep the current session usable offline or with storage blocked. */ }
  }

  window.KanshanReaderRuler = { create };
  // onMode(mode) hears every change of mode: 'multi' (on) or 'off'.
  function create({ reader, leaves, step, textNodes, textRange, caretAt, offsetWithin, sentenceAt, navigate,
    onMode = () => {} }) {
    const view = window.KanshanRulerView.create({ leaves, textNodes, textRange });
    const tools = document.createElement('div');
    tools.className = 'ks-ruler-tools';
    tools.innerHTML = `
      <button type="button" class="ks-ruler-toggle" aria-pressed="false" title="点一句或拖动页边标记，↑ ↓ 逐句移动">
        <span class="ks-mode-icon" aria-hidden="true"><svg viewBox="0 0 20 20"><clipPath id="ks-ruler-icon-clip"><rect x="6" y="2.5" width="8" height="15" rx="2"/></clipPath><g clip-path="url(#ks-ruler-icon-clip)"><rect x="6" y="2.5" width="8" height="3.75" fill="#efafc1"/><rect x="6" y="6.25" width="8" height="3.75" fill="#eadd8a"/><rect x="6" y="10" width="8" height="3.75" fill="#efbc96"/><rect x="6" y="13.75" width="8" height="3.75" fill="#a1cdbe"/></g><path d="M6 6.25h2.6M6 10h3.4M6 13.75h2.6" stroke="#4f6178" stroke-width="1.1" stroke-linecap="round"/><rect x="6" y="2.5" width="8" height="15" rx="2" fill="none" stroke="#4f6178" stroke-width="1.3"/></svg></span><span>阅读尺</span>
      </button>`;
    const toggle = tools.querySelector('.ks-ruler-toggle');
    const spread = reader.querySelector('.ks-spread');
    // In the top bar between 原文 and 词首色块. Choosing it shows the plain page
    // under the bands; choosing any other style turns it off.
    reader.querySelector('.ks-style-switch [data-preset="plain"]').after(tools);

    const prefs = readSetting(preferenceKey);
    let mode = prefs?.mode && prefs.mode !== 'off' ? 'multi' : 'off';
    let wordWeights;
    let blocks = [], sentences = [], key = '', bookmark = null, dragPointer = null;
    const sessionMarks = new Map();
    function syncControls() {
      toggle.dataset.active = String(mode !== 'off');
      toggle.setAttribute('aria-pressed', String(mode !== 'off'));
    }
    function setMode(next) {
      if (next === mode) return;
      mode = next;
      savePrefs();
      syncControls();
      onMode(mode);
      render();
      reader.dispatchEvent(new CustomEvent('ks:ruler', { detail: { on: mode !== 'off' } }));
    }
    function savePrefs() {
      writeSetting(preferenceKey, { mode });
    }
    // Ordinary page turns move the ruler without overwriting a deliberately saved sentence.
    function visiblePoint() {
      let first = null;
      for (const leaf of leaves.slice(0, step())) {
        for (const el of leaf.querySelectorAll('.ks-body > [data-ks-block]')) {
          const block = Number(el.dataset.ksBlock), from = Number(el.dataset.ksOffset), to = from + el.textContent.length;
          if (bookmark?.block === block && bookmark.offset >= from && bookmark.offset < to) return bookmark;
          if (!first) {
            const index = sentences.findIndex(s => s.block === block && s.end > from && s.start < to);
            if (index >= 0) first = { block, offset: Math.max(from, sentences[index].start), index };
          }
        }
      }
      return first;
    }
    function render() {
      const point = mode === 'off' ? null : visiblePoint();
      view.render({ mode, intensity: strength, blocks, wordBrightness, wordWeights,
        sentence: point ? sentences[point.index] : null, anchor: point });
    }
    function open(articleKey, articleBlocks, articleSentences, articleWordWeights) {
      key = 'kanshan.reader.ruler.bookmark:' + articleKey;
      blocks = articleBlocks;
      sentences = articleSentences;
      wordWeights = articleWordWeights && Object.keys(articleWordWeights).length ? articleWordWeights : null;
      bookmark = null;
      const saved = readSetting(key) ?? sessionMarks.get(key);
      if (Number.isInteger(saved?.block) && Number.isInteger(saved?.offset)) {
        const index = sentenceAt(saved), sentence = sentences[index];
        if (sentence && blocks[saved.block].text.slice(sentence.start, sentence.end) === saved.quote) {
          bookmark = { block: saved.block, offset: saved.offset, index };
        }
      }
      syncControls();
    }
    function pin(point) {
      if (mode === 'off') return false;
      const index = sentenceAt(point), sentence = sentences[index];
      if (!sentence) return false;
      if (bookmark?.block === point.block && bookmark.offset === point.offset) return true;
      bookmark = { ...point, index };
      const saved = { ...point, quote: blocks[point.block].text.slice(sentence.start, sentence.end) };
      sessionMarks.set(key, saved);
      writeSetting(key, saved);
      syncControls();
      render();
      return true;
    }
    function move(direction) {
      if (mode === 'off' || !sentences.length) return false;
      const point = visiblePoint();
      if (!point) return false;
      const next = sentences[point.index + direction];
      if (next) {
        const point = { block: next.block, offset: next.start };
        pin(point);
        navigate(point);
      }
      return true;
    }
    toggle.addEventListener('click', () => setMode('multi'));
    // Any of the other three styles turns the ruler off.
    reader.addEventListener('ks:style-pick', () => setMode('off'));
    syncControls();
    if (mode !== 'off') queueMicrotask(() => reader.dispatchEvent(new CustomEvent('ks:ruler', { detail: { on: true } })));

    spread.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !event.isPrimary || !event.target.closest('.ks-ruler-handle')) return;
      dragPointer = event.pointerId;
      spread.setPointerCapture(event.pointerId);
    });
    spread.addEventListener('pointermove', event => {
      if (event.pointerId !== dragPointer) return;
      const boxes = leaves.slice(0, step()).map(leaf => leaf.querySelector('.ks-body').getBoundingClientRect());
      const box = boxes.reduce((nearest, candidate) => {
        const distance = r => Math.max(0, r.left - event.clientX, event.clientX - r.right);
        return distance(candidate) < distance(nearest) ? candidate : nearest;
      });
      const x = event.clientX < box.left || event.clientX > box.right - 10 ? box.left + 2 : event.clientX;
      const hit = caretAt(x, Math.min(box.bottom - 1, Math.max(box.top + 1, event.clientY)));
      const target = hit?.[0].parentElement;
      const piece = target?.closest('.ks-body > [data-ks-block]');
      if (!piece || !spread.contains(piece) || target.closest('a,code,math,[data-formula],.equation,.formula,.katex,mjx-container,table,pre')) return;
      const offset = Math.min(offsetWithin(piece, ...hit), piece.textContent.length - 1);
      const point = { block: Number(piece.dataset.ksBlock), offset: Number(piece.dataset.ksOffset) + offset };
      const index = sentenceAt(point);
      if (index >= 0 && (index !== bookmark?.index || bookmark.offset < Number(piece.dataset.ksOffset) ||
          bookmark.offset >= Number(piece.dataset.ksOffset) + piece.textContent.length) && pin(point)) navigate(point);
    });
    spread.addEventListener('lostpointercapture', event => {
      if (dragPointer === event.pointerId) dragPointer = null;
    });
    return {
      open, render, pin, move, mode: () => mode,
      // The sentence under the bands, for the footer's 收藏这句.
      current: () => (mode === 'off' ? -1 : visiblePoint()?.index ?? -1),
      close() { dragPointer = null; view.clear(); }
    };
  }
})();
