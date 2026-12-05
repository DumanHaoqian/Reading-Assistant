(() => {
  'use strict';
  const storageKey = 'kanshan.reader.page-style';
  // Every page-style option is on: 词首加粗 (50% of a Chinese word, 30% of an
  // English one), 词首放大, 重点色块, 放大关键短语 and the 条件 wavy line. There
  // is no settings panel, so only the style and its day/night tone are saved.
  const defaults = {
    mode: 'ink', inkTheme: 'day', paperTheme: 'day', lastMode: 'ink',
    bold: true, color: true, scale: true, zh: 50, en: 30, emphasis: true, waves: true,
  };
  const state = { ...defaults };
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey)) || {};
    if (['ink', 'paper', 'plain'].includes(saved.mode)) state.mode = saved.mode;
    if (['ink', 'paper'].includes(saved.lastMode)) state.lastMode = saved.lastMode;
    for (const key of ['inkTheme', 'paperTheme']) {
      if (['day', 'night'].includes(saved[key])) state[key] = saved[key];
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
    // Each style carries a small picture of what it does to the page, like the
    // reading ruler that sits among them.
    switcher.innerHTML = `
      <button type="button" data-preset="plain"><span class="ks-mode-icon" aria-hidden="true"><svg viewBox="0 0 20 20"><path d="M5 2.5h7l3.5 3.5v11.5H5z" fill="#fffaf0" stroke="#4f6178" stroke-width="1.3" stroke-linejoin="round"/><path d="M12 2.5V6h3.5" fill="#e3eaf3" stroke="#4f6178" stroke-width="1.3" stroke-linejoin="round"/><path d="M7.4 9.4h5.4M7.4 12h5.4M7.4 14.6h3.4" stroke="#8a9bb0" stroke-width="1.2" stroke-linecap="round"/></svg></span><span>原文</span></button>
      <button type="button" data-preset="paper"><span class="ks-mode-icon" aria-hidden="true"><svg viewBox="0 0 20 20"><rect x="2.5" y="3" width="15" height="14" rx="2.6" fill="#fffaf0" stroke="#4f6178" stroke-width="1.3"/><rect x="4.8" y="5.6" width="4.4" height="3.2" rx="1" fill="#a9d7e6"/><rect x="4.8" y="11.2" width="3.8" height="3.2" rx="1" fill="#f6cf93"/><path d="M5.7 7.2h2.6M5.7 12.8h2" stroke="#2c4057" stroke-width="1.8" stroke-linecap="round"/><path d="M10.4 7.2h4.6M9.8 12.8h5.2" stroke="#9aaabe" stroke-width="1.2" stroke-linecap="round"/></svg></span><span>词首色块</span></button>
      <button type="button" data-preset="ink"><span class="ks-mode-icon" aria-hidden="true"><svg viewBox="0 0 20 20"><rect x="2.5" y="3" width="15" height="14" rx="2.6" fill="#fffaf0" stroke="#4f6178" stroke-width="1.3"/><path d="M5.2 6.9h4.4" stroke="#00838f" stroke-width="2" stroke-linecap="round"/><path d="M11.2 6.9h3.6" stroke="#c48a12" stroke-width="2" stroke-linecap="round"/><path d="M5.2 10.8h8.6" stroke="#984457" stroke-width="1.6" stroke-linecap="round"/><path d="M5.2 13.9q1.05-1.1 2.1 0t2.1 0 2.1 0 2.1 0" fill="none" stroke="#984457" stroke-width="1.1" stroke-linecap="round"/></svg></span><span>彩字批注</span></button>`;
    const presets = [...switcher.querySelectorAll(':scope > [data-preset]')];
    const tools = document.createElement('div');
    tools.className = 'ks-style-tools';
    tools.innerHTML = `
      <button type="button" data-action="theme">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path class="ks-style-moon" d="M20.5 14a8.7 8.7 0 0 1-10.4-10.4A8.8 8.8 0 1 0 20.5 14Z"/><g class="ks-style-sun"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19"/></g></svg>
        <span></span>
      </button>`;
    header.querySelector('.ks-exit').before(switcher, tools);
    const legend = document.createElement('div');
    legend.className = 'ks-style-legend';
    legend.setAttribute('role', 'group');
    legend.setAttribute('aria-label', '批注图例');
    legend.innerHTML = '<span data-role="term">概念</span><span data-role="claim">观点或结果</span><span data-role="limit">条件或限制</span>';
    reader.querySelector('.ks-footer').before(legend);

    const theme = tools.querySelector('[data-action="theme"]');
    // 阅读尺 is the fourth choice: while it is on, the page is plain and none of
    // the other three is chosen.
    let ruler = false;
    reader.addEventListener('ks:ruler', event => {
      ruler = event.detail.on;
      if (ruler && state.mode !== 'plain') save({ mode: 'plain', lastMode: state.mode });
      else render();
    });
    function render() {
      const prefs = get();
      reader.dataset.style = prefs.mode;
      reader.dataset.theme = prefs.theme;
      for (const key of ['bold', 'color', 'scale', 'emphasis', 'waves']) reader.dataset[key] = String(state[key]);
      for (const button of presets) button.setAttribute('aria-pressed', String(!ruler && button.dataset.preset === prefs.mode));
      const themeLabel = prefs.theme === 'night' ? '切到浅色' : '切到深色';
      theme.querySelector('span').textContent = themeLabel;
      theme.setAttribute('aria-label', themeLabel);
      theme.title = themeLabel;
      legend.hidden = prefs.mode === 'plain';
    }
    function save(patch) {
      const previous = get();
      Object.assign(state, patch);
      const { mode, lastMode, inkTheme, paperTheme } = state;
      try { localStorage.setItem(storageKey, JSON.stringify({ mode, lastMode, inkTheme, paperTheme })); } catch { /* Session-only settings. */ }
      render();
      document.dispatchEvent(new CustomEvent('readerstylechange', { detail: { ...get(), previous } }));
    }
    switcher.addEventListener('click', event => {
      const mode = event.target.closest('[data-preset]')?.dataset.preset;
      if (!mode) return;
      if (ruler) reader.dispatchEvent(new CustomEvent('ks:style-pick'));
      if (mode !== state.mode) save({ mode, lastMode: mode === 'plain' ? state.lastMode : mode });
    });
    theme.onclick = () => save({ [themeKey()]: get().theme === 'day' ? 'night' : 'day' });
    render();
  }
})();
