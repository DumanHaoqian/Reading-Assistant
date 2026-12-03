(() => {
  'use strict';
  const storageKey = 'kanshan.reader.page-style';
  const defaults = {
    mode: 'ink', inkTheme: 'day', paperTheme: 'day', lastMode: 'ink',
    bold: true, color: true, scale: false, zh: 50, en: 30, emphasis: true, waves: true,
  };
  const state = { ...defaults };
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey)) || {};
    if (['ink', 'paper', 'plain'].includes(saved.mode)) state.mode = saved.mode;
    if (['ink', 'paper'].includes(saved.lastMode)) state.lastMode = saved.lastMode;
    for (const key of ['inkTheme', 'paperTheme']) {
      if (['day', 'night'].includes(saved[key])) state[key] = saved[key];
    }
    for (const key of ['bold', 'color', 'scale', 'emphasis', 'waves']) {
      if (typeof saved[key] === 'boolean') state[key] = saved[key];
    }
    for (const key of ['zh', 'en']) {
      if (Number.isInteger(saved[key]) && saved[key] >= 10 && saved[key] <= 80) state[key] = saved[key];
    }
  } catch { /* Use the defaults when local storage is unavailable. */ }

  const themeKey = () => (state.mode === 'plain' ? state.lastMode : state.mode) + 'Theme';
  const get = () => ({ ...state, theme: state[themeKey()] });
  window.ReaderStyleControls = { get, mount };

  function mount(reader) {
    const header = reader.querySelector('.ks-tools');
    const switcher = document.createElement('div');
    switcher.className = 'ks-style-switch';
    switcher.setAttribute('role', 'group');
    switcher.setAttribute('aria-label', '阅读样式');
    switcher.innerHTML = `
      <button type="button" data-preset="plain">原文</button>
      <button type="button" data-preset="paper">词首色块</button>
      <button type="button" data-preset="ink">彩字批注</button>`;
    const tools = document.createElement('div');
    tools.className = 'ks-style-tools';
    tools.innerHTML = `
      <button type="button" data-action="theme">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path class="ks-style-moon" d="M20.5 14a8.7 8.7 0 0 1-10.4-10.4A8.8 8.8 0 1 0 20.5 14Z"/><g class="ks-style-sun"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19"/></g></svg>
        <span></span>
      </button>
      <button type="button" data-action="adjust" aria-expanded="false" aria-controls="ks-style-panel">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 7h7m4 0h7M3 17h11m4 0h3"/><circle cx="12" cy="7" r="2"/><circle cx="16" cy="17" r="2"/></svg>
        <span>样式设置</span>
      </button>
      <section class="ks-style-panel" id="ks-style-panel" aria-label="样式设置" hidden>
        <div data-panel="ink">
          <label><input type="checkbox" data-flag="emphasis">放大关键短语</label>
          <label><input type="checkbox" data-flag="waves">给条件和限制加波浪线</label>
        </div>
        <div data-panel="paper">
          <label><input type="checkbox" data-flag="bold">词首加粗</label>
          <label class="ks-style-ratio">中文 <input type="range" min="10" max="80" step="5" data-ratio="zh" aria-label="中文词首加粗比例"><output></output></label>
          <label class="ks-style-ratio">英文 <input type="range" min="10" max="80" step="5" data-ratio="en" aria-label="英文词首加粗比例"><output></output></label>
          <label><input type="checkbox" data-flag="scale">词首放大 1.1 倍</label>
          <label><input type="checkbox" data-flag="color">重点色块</label>
        </div>
      </section>`;
    header.querySelector('.ks-exit').before(switcher, tools);
    const legend = document.createElement('div');
    legend.className = 'ks-style-legend';
    legend.setAttribute('role', 'group');
    legend.setAttribute('aria-label', '批注图例');
    legend.innerHTML = '<span data-role="term">概念</span><span data-role="claim">观点或结果</span><span data-role="limit">条件或限制</span>';
    reader.querySelector('.ks-footer').before(legend);

    const adjust = tools.querySelector('[data-action="adjust"]');
    const theme = tools.querySelector('[data-action="theme"]');
    const panel = tools.querySelector('.ks-style-panel');
    function setPanel(open) {
      panel.hidden = !open;
      adjust.setAttribute('aria-expanded', String(open));
    }
    function render() {
      const prefs = get();
      reader.dataset.style = prefs.mode;
      reader.dataset.theme = prefs.theme;
      for (const key of ['bold', 'color', 'scale', 'emphasis', 'waves']) reader.dataset[key] = String(state[key]);
      for (const button of switcher.children) button.setAttribute('aria-pressed', String(button.dataset.preset === prefs.mode));
      for (const row of panel.children) row.hidden = row.dataset.panel !== prefs.mode;
      for (const input of panel.querySelectorAll('[data-flag]')) input.checked = state[input.dataset.flag];
      panel.querySelector('[data-flag="scale"]').disabled = !state.bold;
      for (const input of panel.querySelectorAll('[data-ratio]')) {
        input.disabled = !state.bold;
        input.value = state[input.dataset.ratio];
        showRatio(input);
      }
      const themeLabel = prefs.theme === 'night' ? '切到浅色' : '切到深色';
      theme.querySelector('span').textContent = themeLabel;
      theme.setAttribute('aria-label', themeLabel);
      theme.title = themeLabel;
      adjust.title = '样式设置';
      adjust.setAttribute('aria-label', '样式设置');
      adjust.disabled = prefs.mode === 'plain';
      if (adjust.disabled) setPanel(false);
      legend.hidden = prefs.mode === 'plain' || (prefs.mode === 'paper' && !prefs.color);
    }
    function showRatio(input) {
      input.nextElementSibling.value = input.value + '%';
      input.setAttribute('aria-valuetext', input.value + '%');
    }
    function save(patch) {
      const previous = get();
      Object.assign(state, patch);
      try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch { /* Session-only settings. */ }
      render();
      document.dispatchEvent(new CustomEvent('readerstylechange', { detail: { ...get(), previous } }));
    }
    switcher.addEventListener('click', event => {
      const mode = event.target.closest('[data-preset]')?.dataset.preset;
      if (mode && mode !== state.mode) save({ mode, lastMode: mode === 'plain' ? state.lastMode : mode });
    });
    theme.onclick = () => save({ [themeKey()]: get().theme === 'day' ? 'night' : 'day' });
    adjust.onclick = () => setPanel(panel.hidden);
    // Show the value under the pointer immediately and paginate once on release.
    panel.addEventListener('input', event => {
      if (event.target.matches('[data-ratio]')) showRatio(event.target);
    });
    panel.addEventListener('change', event => {
      const { target } = event;
      if (target.dataset.ratio) save({ [target.dataset.ratio]: Number(target.value) });
      if (target.dataset.flag) save({ [target.dataset.flag]: target.checked });
    });
    reader.addEventListener('pointerdown', event => {
      if (!tools.contains(event.target)) setPanel(false);
    });
    reader.addEventListener('focusin', event => {
      if (!tools.contains(event.target)) setPanel(false);
    });
    reader.addEventListener('keydown', event => {
      if (!panel.hidden && event.key === 'Escape') {
        event.preventDefault();
        setPanel(false);
        adjust.focus();
      }
    }, true);
    reader.addEventListener('close', () => setPanel(false));
    render();
  }
})();
