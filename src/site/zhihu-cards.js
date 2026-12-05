// One look and one way in for every Zhihu post Kanshan finds: 找相关讨论,
// 延伸阅读 and the 阅读盲盒. A post our reader holds in full opens in the book;
// any other opens on Zhihu. Either way, Back returns to this article in the
// reader at the sentence last read.
(() => {
  'use strict';
  const articles = window.KanshanArticles;

  function zhihuUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && /(^|\.)zhihu\.com$/i.test(url.hostname) ? url : null;
    } catch { return null; }
  }
  const text = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  function kindOf(item, url) {
    if (text(item.kind)) return text(item.kind);
    if (url.pathname.includes('/answer/')) return '回答';
    if (url.pathname.startsWith('/p/')) return '文章';
    return url.pathname.startsWith('/question/') ? '问题' : '知乎';
  }

  // Title, kind and author, said the same way wherever the post appears.
  // Null for anything that is not a Zhihu post with a title.
  function describe(item) {
    const url = zhihuUrl(item?.url), title = text(item?.title);
    if (!url || !title) return null;
    const kind = kindOf(item, url), author = text(item.author), sample = articles?.sampleFor(url.href) || null;
    return {
      title, kind, author, url: url.href, sample, excerpt: text(item.excerpt),
      meta: [kind, author].filter(Boolean).join(' · '),
      where: sample ? '在书页里读全文' : '在知乎打开',
    };
  }
  const href = post => post.sample ? 'index.html?sample=' + encodeURIComponent(post.sample) + '&reader=1' : post.url;

  // Leave the way back first: this article, in the reader. The reader puts
  // its own place back from the sentence it remembers.
  function open(item) {
    const post = item?.where ? item : describe(item);
    if (!post) return false;
    articles?.markOpened(post.url);
    const here = new URL(location.href);
    const current = window.KanshanReaderSaved?.sampleId?.();
    if (current && !here.searchParams.has('sample')) here.searchParams.set('sample', current);
    here.searchParams.set('reader', '1');
    here.hash = '';
    history.replaceState(history.state, '', here);
    location.assign(href(post));
    return true;
  }

  // A link that also works with a middle click or Ctrl+click into a new tab.
  function card(item, { excerpt = false } = {}) {
    const post = describe(item);
    if (!post) return null;
    const link = document.createElement('a');
    link.className = 'ks-zh-card';
    link.href = href(post);
    link.dataset.where = post.sample ? 'book' : 'zhihu';
    const part = (tag, name, value) => {
      if (!value) return;
      const node = document.createElement(tag);
      node.className = name;
      node.textContent = value;
      link.append(node);
    };
    part('span', 'ks-zh-meta', post.meta);
    part('strong', 'ks-zh-title', post.title);
    if (excerpt) part('span', 'ks-zh-excerpt', post.excerpt);
    part('span', 'ks-zh-where', post.where);
    link.addEventListener('click', event => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      open(post);
    });
    return link;
  }

  window.KanshanZhihuCards = { describe, card, open };
})();
