// The articles behind saved sentences: where each one lives on Zhihu, which ones
// our reader holds in full, and the 阅读盲盒 posts already opened. Kept in this
// browser only. The sentences themselves are in reading-collection.js.
(() => {
  'use strict';
  const openedKey = 'kanshan.blindbox.opened.v1', maxOpened = 300;
  // The original answer behind the built-in D-OPSD sample, which has no source link of its own.
  const builtIn = [{ id: 'd-opsd', url: 'https://www.zhihu.com/question/2085744191334893522/answer/2105616239120880195' }];
  let memory = [];

  function readOpened() {
    try {
      const value = JSON.parse(localStorage.getItem(openedKey));
      return Array.isArray(value) ? value.filter(url => typeof url === 'string') : [];
    } catch { return memory; }
  }
  function writeOpened(list) {
    memory = list;
    try { localStorage.setItem(openedKey, JSON.stringify(list)); } catch { /* Keep it for this page. */ }
  }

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

  window.KanshanArticles = {
    opened: readOpened,
    markOpened(url) {
      const target = page(url);
      writeOpened([url, ...readOpened().filter(old => page(old) !== target)].slice(0, maxOpened));
    },
    page, articleUrl, sampleFor,
  };
})();
