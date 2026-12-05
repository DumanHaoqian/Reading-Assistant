(() => {
  'use strict';

  const preferenceKey = 'kanshan.reader.ruler.settings';
  // 高亮当前句 is what 跟读 used to be: one sentence marked, ↑ ↓ to move it.
  const modes = { off: '关闭', multi: '四色', single: '单色', marker: '仅定位', sentence: '高亮当前句' };
  const strengths = { light: '淡色', standard: '标准' };
  const brightnessLevels = { off: '关', soft: '柔和', strong: '明显' };
  function readSetting(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  }
  function writeSetting(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Keep the current session usable offline or with storage blocked. */ }
  }

  window.KanshanReaderRuler = { create };
  // onMode(mode) hears every change of mode; canHighlight says whether 高亮当前句 can be drawn.
  function create({ reader, leaves, step, textNodes, textRange, caretAt, offsetWithin, sentenceAt, navigate,
    onMode = () => {}, canHighlight = true }) {
    const view = window.KanshanRulerView.create({ leaves, textNodes, textRange });
    const tools = document.createElement('div');
    tools.className = 'ks-ruler-tools';
    tools.innerHTML = `
      <button type="button" class="ks-ruler-toggle" aria-expanded="false" aria-controls="ks-ruler-panel">
        <span class="ks-mode-icon" aria-hidden="true"><svg viewBox="0 0 20 20"><clipPath id="ks-ruler-icon-clip"><rect x="6" y="2.5" width="8" height="15" rx="2"/></clipPath><g clip-path="url(#ks-ruler-icon-clip)"><rect x="6" y="2.5" width="8" height="3.75" fill="#efafc1"/><rect x="6" y="6.25" width="8" height="3.75" fill="#eadd8a"/><rect x="6" y="10" width="8" height="3.75" fill="#efbc96"/><rect x="6" y="13.75" width="8" height="3.75" fill="#a1cdbe"/></g><path d="M6 6.25h2.6M6 10h3.4M6 13.75h2.6" stroke="#4f6178" stroke-width="1.1" stroke-linecap="round"/><rect x="6" y="2.5" width="8" height="15" rx="2" fill="none" stroke="#4f6178" stroke-width="1.3"/></svg></span><span>阅读尺</span>
      </button>
      <section hidden class="ks-ruler-panel" id="ks-ruler-panel" aria-label="阅读尺设置">
        <h2>阅读尺</h2>
        <div class="ks-ruler-options" role="group" aria-label="显示方式">
          ${Object.entries(modes).map(([value, label]) => `<button type="button" data-ruler-mode="${value}">${label}</button>`).join('')}
        </div>
        <div class="ks-ruler-intensity" role="group" aria-label="色带浓度"><span>色带浓度</span>
          ${Object.entries(strengths).map(([value, label]) => `<button type="button" data-ruler-strength="${value}">${label}</button>`).join('')}
        </div>
        <div class="ks-ruler-word-brightness" role="group" aria-label="字底提亮" aria-describedby="ks-ruler-word-note"><span>字底提亮</span>
          ${Object.entries(brightnessLevels).map(([value, label]) => `<button type="button" data-word-brightness="${value}">${label}</button>`).join('')}
        </div>
        <p class="ks-word-note" id="ks-ruler-word-note"></p>
        <p class="ks-ruler-hint">点一句或拖动页边标记，记住读到的位置。↑ ↓ 逐句移动。</p>
        <p class="ks-ruler-quote" id="ks-bookmark-quote" hidden></p>
        <button type="button" class="ks-ruler-resume" aria-describedby="ks-bookmark-quote">接着读</button>
      </section>`;
    const toggle = tools.querySelector('.ks-ruler-toggle');
    const panel = tools.querySelector('.ks-ruler-panel');
    const resume = tools.querySelector('.ks-ruler-resume');
    const quote = tools.querySelector('.ks-ruler-quote');
    const wordNote = tools.querySelector('.ks-word-note');
    const supportsWordHighlights = Boolean(window.CSS?.highlights && window.Highlight);
    const spread = reader.querySelector('.ks-spread');
    // In the top bar between 原文 and 词首色块. It works over any of the three
    // page styles, so it is a switch of its own rather than a fourth style.
    reader.querySelector('.ks-style-switch [data-preset="plain"]').after(tools);

    const prefs = readSetting(preferenceKey);
    let mode = Object.hasOwn(modes, prefs?.mode) && (prefs.mode !== 'sentence' || canHighlight) ? prefs.mode : 'off';
    let strength = Object.hasOwn(strengths, prefs?.strength) ? prefs.strength : 'light';
    let wordBrightness = Object.hasOwn(brightnessLevels, prefs?.wordBrightness) ? prefs.wordBrightness : 'soft';
    let wordWeights;
    let preferredMode = ['multi', 'single', 'marker', 'sentence'].includes(prefs?.preferredMode) &&
      (prefs.preferredMode !== 'sentence' || canHighlight) ? prefs.preferredMode : 'multi';
    let blocks = [], sentences = [], key = '', bookmark = null, dragPointer = null;
    const sessionMarks = new Map();
    function setPanel(open, focusToggle = false) {
      panel.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
      if (focusToggle) toggle.focus({ preventScroll: true });
    }
    function syncControls() {
      toggle.dataset.active = String(mode !== 'off');
      toggle.title = '阅读尺 · ' + modes[mode];
      for (const button of panel.querySelectorAll('[data-ruler-mode]')) {
        button.setAttribute('aria-pressed', String(button.dataset.rulerMode === mode));
        if (button.dataset.rulerMode === 'sentence') button.disabled = !canHighlight;
      }
      for (const button of panel.querySelectorAll('[data-ruler-strength]')) {
        button.setAttribute('aria-pressed', String(button.dataset.rulerStrength === strength));
        button.disabled = mode === 'off' || mode === 'marker' || mode === 'sentence';
      }
      const canBrighten = supportsWordHighlights && wordWeights && (mode === 'multi' || mode === 'single');
      for (const button of panel.querySelectorAll('[data-word-brightness]')) {
        button.setAttribute('aria-pressed', String(button.dataset.wordBrightness === wordBrightness));
        button.disabled = !canBrighten;
      }
      if (!supportsWordHighlights) wordNote.textContent = '当前浏览器不支持字底提亮。';
      else if (!wordWeights) wordNote.textContent = '本文没有可提亮的词组。';
      else wordNote.textContent = canBrighten ? '仅提亮当前句的关键词组。' : '选四色或单色后，可提亮当前句的词组。';
      resume.disabled = !bookmark;
      const savedSentence = sentences[bookmark?.index];
      quote.hidden = !savedSentence;
      quote.textContent = savedSentence ? blocks[savedSentence.block].text.slice(savedSentence.start, savedSentence.end) : '';
      resume.title = quote.textContent || '点一句正文即可保存书签';
    }
    function savePrefs() {
      writeSetting(preferenceKey, { mode, strength, preferredMode, wordBrightness });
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
    // 高亮当前句 is drawn by the reader itself, as the one marked sentence.
    function render() {
      const drawn = mode === 'sentence' ? 'off' : mode;
      const point = drawn === 'off' ? null : visiblePoint();
      view.render({ mode: drawn, intensity: strength === 'light' ? .42 : .8, blocks, wordBrightness, wordWeights,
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
    toggle.addEventListener('click', () => setPanel(panel.hidden));
    panel.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.rulerMode) {
        mode = button.dataset.rulerMode;
        if (mode !== 'off') preferredMode = mode;
        onMode(mode);
      } else if (button.dataset.rulerStrength) {
        strength = button.dataset.rulerStrength;
      } else if (button.dataset.wordBrightness) {
        wordBrightness = button.dataset.wordBrightness;
      } else if (button === resume && bookmark) {
        if (mode === 'off') { mode = preferredMode; onMode(mode); }
        navigate({ block: bookmark.block, offset: bookmark.offset });
        setPanel(false, true);
      } else return;
      savePrefs();
      syncControls();
      render();
    });
    panel.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setPanel(false, true);
      }
      event.stopPropagation();
    });
    reader.addEventListener('pointerdown', event => {
      if (!panel.hidden && !tools.contains(event.target)) setPanel(false);
    });
    reader.addEventListener('focusin', event => {
      if (!panel.hidden && !tools.contains(event.target)) setPanel(false);
    });
    reader.addEventListener('cancel', event => {
      if (!panel.hidden) {
        event.preventDefault();
        setPanel(false, true);
      }
    });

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
      current: () => (mode === 'off' || mode === 'sentence' ? -1 : visiblePoint()?.index ?? -1),
      close() { dragPointer = null; setPanel(false); view.clear(); }
    };
  }
})();
