// 阅读盲盒: Kanshan picks the one Zhihu post that best fits the sentences the
// reader saved (收藏这句, the same list the capsule machine draws from). The title stays hidden until the box is opened. The box stands
// in Kanshan's corner beside the capsule machine (blind-box-scene.js); opening
// it, there or from Kanshan's menu, plays the moment and then opens the
// post: in our reader when it holds the full text, otherwise on Zhihu. The
// current article keeps its place for the way back.
(() => {
  'use strict';
  const reader = document.querySelector('.ks-reader');
  const collection = window.KanshanCollection, articles = window.KanshanArticles, stand = window.KanshanBoxStand;
  if (!reader || !collection || !articles || !stand || !window.KanshanZhihuCards) return;
  const http = /^https?:$/.test(location.protocol);
  const serviceHelp = '阅读盲盒需要陪读服务：请运行 python scripts/kanshan_server.py，再从它的网址打开书页。';

  // Kanshan's menu is the way in from the keyboard and on narrow pages, where the
  // corner has no room for the box; companion.js opens it from there.
  const menuEntry = reader.querySelector('.ks-pet-box');
  if (menuEntry) menuEntry.hidden = false;
  const petButton = () => reader.querySelector('.ks-pet-button');
  // Hints point at the box when the corner shows it, otherwise at Kanshan.
  const place = () => stand.shown ? stand.button : petButton();
  const hint = document.createElement('div');
  hint.className = 'ks-bb-hint';
  hint.setAttribute('role', 'status');
  hint.hidden = true;
  reader.append(hint);
  let prefetched = null, opening = false, hintTimer, returnTo = null;

  // Beside what it is about, on whichever side has more room.
  function showHint(title, text, actions = [], anchor = place()) {
    clearTimeout(hintTimer);
    hint.replaceChildren();
    const strong = document.createElement('strong');
    strong.textContent = title;
    hint.append(strong);
    if (text) hint.append(document.createTextNode(text));
    for (const [label, action, className] of actions) {
      const control = document.createElement('button');
      control.type = 'button';
      control.textContent = label;
      if (className) control.className = className;
      control.addEventListener('click', action);
      hint.append(control);
    }
    hint.hidden = false;
    const box = anchor.getBoundingClientRect(), width = hint.offsetWidth, height = hint.offsetHeight;
    const below = box.top + box.height / 2 < innerHeight / 2, middle = box.left + box.width / 2;
    hint.dataset.side = below ? 'below' : 'above';
    const left = Math.max(12, Math.min(innerWidth - width - 12, middle - 28));
    hint.style.left = left + 'px';
    hint.style.top = (below ? box.bottom + 8 : Math.max(12, box.top - height - 10)) + 'px';
    hint.style.setProperty('--ks-bb-arrow', Math.max(12, Math.min(width - 22, middle - left - 5)) + 'px');
    if (!actions.length) hintTimer = setTimeout(hideHint, 4200);
    else hint.querySelector('button').focus({ preventScroll: true });
  }
  function hideHint() {
    clearTimeout(hintTimer);
    hint.hidden = true;
  }

  // What we ask for: the newest saved sentences, everything already read or opened,
  // and the article on the page, which is never recommended back.
  function request() {
    const saved = collection.list().reverse();
    if (!saved.length || !reader.open) return null;
    const sample = window.KanshanReaderSaved?.sampleId?.() || '';
    const article = {
      url: articles.articleUrl(sample),
      title: document.getElementById('question-title')?.textContent.trim().slice(0, 300) || '',
      author: document.querySelector('[data-reader-author]')?.textContent.trim().slice(0, 120) || '',
    };
    const read = saved.map(item => item.url || articles.articleUrl(item.sample));
    const exclude = [...new Set([...articles.opened(), ...read].filter(Boolean))].slice(0, 300);
    // The service still calls the sentences "likes".
    return { likes: saved.slice(0, 8).map(({ text, title }) => ({ text: text.slice(0, 1200), title: (title || '').slice(0, 300) })),
      exclude, article };
  }
  function fetchBox(body) {
    if (!http) return Promise.reject(new Error(serviceHelp));
    return fetch('/api/kanshan/related', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      cache: 'no-store', signal: AbortSignal.timeout(20000),
    }).then(async response => {
      let data;
      try { data = await response.json(); } catch { throw new Error(serviceHelp); }
      if (!response.ok) throw new Error(typeof data?.error === 'string' ? data.error : '看山暂时没能装好盲盒。');
      const item = Array.isArray(data?.items) ? data.items[0] : null;
      if (item && (typeof item.title !== 'string' || typeof item.url !== 'string')) throw new Error('盲盒里的内容不完整，请再试一次。');
      return item || null;
    }, error => {
      throw new Error(error?.name === 'TimeoutError' ? '知乎检索超时，请再试一次。' : '连接不到陪读服务。' + serviceHelp);
    });
  }
  // Pack the box ahead of time, so opening it never waits on the search. The
  // box in the corner twinkles once something is inside.
  function recommendation() {
    const body = request();
    if (!body) return null;
    const key = JSON.stringify(body);
    if (prefetched?.key !== key || (prefetched.settled?.error && Date.now() - prefetched.at > 8000)) {
      const promise = fetchBox(body);
      const entry = { key, promise, settled: null, at: Date.now() };
      prefetched = entry;
      stand.ready = false;
      promise.then(item => {
        entry.settled = { item };
        if (prefetched === entry) stand.ready = !!item;
      }, error => { entry.settled = { error }; entry.at = Date.now(); });
    }
    return prefetched.promise;
  }
  let packTimer;
  function pack(delay = 700) {
    clearTimeout(packTimer);
    packTimer = setTimeout(() => { if (reader.open && !opening && http) recommendation()?.catch(() => {}); }, delay);
  }
  // A new or removed sentence repacks the box; the capsule machine drawing one does not.
  document.addEventListener('ks:collection', ({ detail }) => {
    if (detail?.type === 'draw') return;
    stand.ready = false;
    pack();
  });
  document.addEventListener('ks:reader', ({ detail }) => {
    if (detail.type === 'open') pack(300);
    if (detail.type === 'close') { hideHint(); clearTimeout(packTimer); }
  });

  // Open the recommendation where its full text is, as every Zhihu find opens
  // (zhihu-cards.js): our reader or Zhihu, with Back returning here.
  const cards = window.KanshanZhihuCards;
  const go = item => cards.open(item);

  const failed = error => error ? ['盲盒没能打开', error.message] : ['这次的盲盒是空的', '收藏过的句子都读得差不多了，再收藏几句新的试试。'];
  const setBusy = on => { for (const control of [stand.button, menuEntry]) control?.toggleAttribute('aria-busy', on); };
  // Hints point at the corner's box, where the moment happens, or at Kanshan when
  // the page is too narrow for it. Escape returns to where the reader came from.
  async function open(from = petButton()) {
    if (opening) return;
    hideHint();
    returnTo = from;
    if (!collection.list().length) {
      stand.shake();
      showHint('先收藏一句', '在书页上选中一句，点「收藏这句」，看山就照着它给你挑一篇知乎好文。', [
        ['在这页试试', () => { hideHint(); window.KanshanReaderSaved?.trySentence(); }],
        ['知道了', hideHint, 'ks-bb-dismiss'],
      ]);
      return;
    }
    const pending = recommendation();
    if (!pending) return;
    // Already known to be empty or failing: say so without the show.
    const settled = prefetched?.settled;
    if (settled && (settled.error || !settled.item)) {
      stand.shake();
      const [title, text] = failed(settled.error);
      showHint(title, text, [['知道了', hideHint, 'ks-bb-dismiss']]);
      return;
    }
    opening = true;
    setBusy(true);
    let leaving = false;
    try {
      await stand.play({
        pending,
        describe: item => { const post = cards.describe(item); return { title: post?.title || item.title, meta: post?.meta || '' }; },
        open: item => { leaving = true; prefetched = null; go(item); },
        fail: error => {
          const [title, text] = failed(error);
          showHint(title, text, [['知道了', hideHint, 'ks-bb-dismiss']]);
        },
        waiting: on => on ? showHint('看山在挑…', '正在知乎上找最合你心意的那一篇。') : hideHint(),
      });
    } finally {
      if (!leaving) {
        opening = false;
        setBusy(false);
      }
    }
  }
  stand.button.addEventListener('click', () => open(stand.button));
  hint.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    hideHint();
    (returnTo?.isConnected && !returnTo.hidden ? returnTo : petButton())?.focus({ preventScroll: true });
  });
  reader.addEventListener('pointerdown', event => {
    if (!hint.hidden && !hint.contains(event.target) && !stand.button.contains(event.target) && hint.querySelector('button')) hideHint();
  });
  // Coming back from the post restores this page from the cache as it was left.
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    stand.finish(true);
    opening = false;
    setBusy(false);
    hideHint();
    pack(300);
  });
  window.KanshanReadingBox = { open: () => open(petButton()), recommendation };
})();
