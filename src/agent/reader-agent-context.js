// Read the canonical article once, before pagination or visual word emphasis.
(() => {
  'use strict';
  const blockTags = new Set('p div section figure figcaption blockquote h1 h2 h3 h4 h5 h6 ul ol li table caption pre'.split(' '));
  function articleText(node) {
    if (node.nodeType === Node.TEXT_NODE) return node.data;
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const tag = node.localName;
    if (tag === 'ks-math') return ' $' + node.dataset.tex + '$ ';
    // The original D-OPSD answer uses native MathML, including nested fractions.
    if (tag === 'math') return ' ' + node.outerHTML + ' ';
    if (tag === 'img') return node.alt ? '〔配图：' + node.alt + '〕' : '';
    if (tag === 'br' || tag === 'hr') return '\n';
    if (tag === 'script' || tag === 'style' || tag === 'button' || node.hidden) return '';
    const content = Array.from(node.childNodes, articleText).join('');
    if (tag === 'tr') return '\n' + content.trimEnd() + '\n';
    if (tag === 'th' || tag === 'td') return content + '\t';
    return blockTags.has(tag) ? '\n' + content + '\n' : content;
  }

  const body = document.getElementById('article-body');
  if (!body) return;
  const article = {
    id: body.dataset.sampleId,
    url: [...(window.READING_SAMPLES || []), ...(window.ZHIHU_OFFLINE_ARTICLES || [])]
      .find(sample => sample?.id === body.dataset.sampleId)?.url || '',
    title: document.getElementById('question-title').textContent.trim(),
    author: document.querySelector('[data-reader-author]')?.textContent.trim() || '',
    text: Array.from(body.children, articleText).join('\n').replace(/\n{3,}/g, '\n\n').trim(),
  };
  const leafSelector = '.ks-reader[open] .ks-leaf .ks-body';
  let selected = '';
  document.addEventListener('selectionchange', () => {
    const selection = window.getSelection();
    if (selection?.isCollapsed || !selection?.rangeCount) return;
    if (selection.anchorNode?.parentElement?.closest(leafSelector) &&
        selection.focusNode?.parentElement?.closest(leafSelector)) {
      selected = selection.toString().trim().slice(0, 1200);
    }
  });
  let spread = '';
  document.addEventListener('ks:reader', ({detail}) => {
    if (detail.type === 'turn' || detail.type === 'open' || detail.type === 'close') selected = '';
    if (typeof detail.text === 'string') spread = detail.text;
  });
  function read() {
    let anchor = selected;
    for (const key of ['ks-follow-sentence', 'ks-ruler-sentence']) {
      if (anchor) break;
      const highlight = window.CSS?.highlights?.get(key);
      if (highlight) anchor = Array.from(highlight, range => range.toString()).join('').trim();
    }
    return {...article, anchor: (anchor || spread).trim().slice(0, 1200)};
  }
  window.KanshanArticleContext = {read};
})();
