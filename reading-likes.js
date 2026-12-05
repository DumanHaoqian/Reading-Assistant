// 阅读盲盒: the sentences a reader likes, the article each came from, and the
// recommendations already opened. Kept in this browser only.
(() => {
  'use strict';
  const likesKey = 'kanshan.likes.v1', openedKey = 'kanshan.blindbox.opened.v1';
  const maxLikes = 60, maxOpened = 300;
  // The original answer behind the built-in D-OPSD sample, which has no source link of its own.
  const builtIn = [{ id: 'd-opsd', url: 'https://www.zhihu.com/question/2085744191334893522/answer/2105616239120880195' }];
  const memory = new Map();

  function read(key) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return Array.isArray(value) ? value : [];
    } catch { return memory.get(key) || []; }
  }
  function write(key, value) {
    memory.set(key, value);
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Keep it for this page. */ }
  }
  const valid = like => like && typeof like.id === 'string' && typeof like.text === 'string' && like.text.trim();
  const changed = () => document.dispatchEvent(new CustomEvent('ks:likes'));

  // Zhihu pages compare by host and path: tracking parameters and "www." do not matter.
  function page(url) {
    try {
      const parts = new URL(url);
      if (!/(^|\.)zhihu\.com$/i.test(parts.hostname)) return '';
      return parts.hostname.replace(/^www\./i, '').toLowerCase() + parts.pathname.replace(/\/+$/, '');
    } catch { return ''; }
  }
  // Every article our reader holds in full: samples, offline Zhihu articles and the built-in answer.
  function catalogue() {
    return [...builtIn, ...(window.READING_SAMPLES || []), ...(window.ZHIHU_OFFLINE_ARTICLES || [])]
      .filter(entry => entry?.id && entry.url);
  }
  const articleUrl = sampleId => catalogue().find(entry => entry.id === sampleId)?.url || '';
  function sampleFor(url) {
    const target = page(url);
    return target ? catalogue().find(entry => page(entry.url) === target)?.id || null : null;
  }

  window.KanshanLikes = {
    list: () => read(likesKey).filter(valid),
    has: id => read(likesKey).some(like => like?.id === id),
    like(record) {
      const rest = read(likesKey).filter(like => valid(like) && like.id !== record.id);
      write(likesKey, [{ ...record, at: Date.now() }, ...rest].slice(0, maxLikes));
      changed();
    },
    unlike(id) {
      write(likesKey, read(likesKey).filter(like => valid(like) && like.id !== id));
      changed();
    },
    opened: () => read(openedKey).filter(url => typeof url === 'string'),
    markOpened(url) {
      const target = page(url);
      write(openedKey, [url, ...read(openedKey).filter(old => typeof old === 'string' && page(old) !== target)].slice(0, maxOpened));
    },
    page, articleUrl, sampleFor,
  };
  window.addEventListener('storage', event => {
    if (event.key === likesKey || event.key === null) changed();
  });
})();
