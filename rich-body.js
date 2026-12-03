(() => {
  'use strict';

  function localImage(path) {
    if (typeof path !== 'string' || !path.startsWith('assets/')) return '';
    const resolved = new URL(path, location.href);
    return resolved.href.startsWith(new URL('assets/', location.href).href) ? resolved.href : '';
  }

  // MathML Core fonts contain mathematical alphabets as distinct Unicode characters.
  // KaTeX emits the legacy mathvariant attributes for these TeX commands.
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const variants = {
    'double-struck': Array.from('𝔸𝔹ℂ𝔻𝔼𝔽𝔾ℍ𝕀𝕁𝕂𝕃𝕄ℕ𝕆ℙℚℝ𝕊𝕋𝕌𝕍𝕎𝕏𝕐ℤ𝕒𝕓𝕔𝕕𝕖𝕗𝕘𝕙𝕚𝕛𝕜𝕝𝕞𝕟𝕠𝕡𝕢𝕣𝕤𝕥𝕦𝕧𝕨𝕩𝕪𝕫𝟘𝟙𝟚𝟛𝟜𝟝𝟞𝟟𝟠𝟡'),
    script: Array.from('𝒜ℬ𝒞𝒟ℰℱ𝒢ℋℐ𝒥𝒦ℒℳ𝒩𝒪𝒫𝒬ℛ𝒮𝒯𝒰𝒱𝒲𝒳𝒴𝒵𝒶𝒷𝒸𝒹ℯ𝒻ℊ𝒽𝒾𝒿𝓀𝓁𝓂𝓃ℴ𝓅𝓆𝓇𝓈𝓉𝓊𝓋𝓌𝓍𝓎𝓏'),
    fraktur: Array.from('𝔄𝔅ℭ𝔇𝔈𝔉𝔊ℌℑ𝔍𝔎𝔏𝔐𝔑𝔒𝔓𝔔ℜ𝔖𝔗𝔘𝔙𝔚𝔛𝔜ℨ𝔞𝔟𝔠𝔡𝔢𝔣𝔤𝔥𝔦𝔧𝔨𝔩𝔪𝔫𝔬𝔭𝔮𝔯𝔰𝔱𝔲𝔳𝔴𝔵𝔶𝔷'),
    bold: Array.from('𝐀𝐁𝐂𝐃𝐄𝐅𝐆𝐇𝐈𝐉𝐊𝐋𝐌𝐍𝐎𝐏𝐐𝐑𝐒𝐓𝐔𝐕𝐖𝐗𝐘𝐙𝐚𝐛𝐜𝐝𝐞𝐟𝐠𝐡𝐢𝐣𝐤𝐥𝐦𝐧𝐨𝐩𝐪𝐫𝐬𝐭𝐮𝐯𝐰𝐱𝐲𝐳𝟎𝟏𝟐𝟑𝟒𝟓𝟔𝟕𝟖𝟗'),
    'bold-italic': Array.from('𝑨𝑩𝑪𝑫𝑬𝑭𝑮𝑯𝑰𝑱𝑲𝑳𝑴𝑵𝑶𝑷𝑸𝑹𝑺𝑻𝑼𝑽𝑾𝑿𝒀𝒁𝒂𝒃𝒄𝒅𝒆𝒇𝒈𝒉𝒊𝒋𝒌𝒍𝒎𝒏𝒐𝒑𝒒𝒓𝒔𝒕𝒖𝒗𝒘𝒙𝒚𝒛'),
  };

  const formulas = new Map();
  function typeset(tex, displayMode) {
    const key = (displayMode ? 'block:' : 'inline:') + tex;
    if (formulas.has(key)) return formulas.get(key);
    const output = document.createElement('div');
    let formula;
    try {
      window.katex.render(tex, output, {
        output: 'mathml', displayMode, trust: false, strict: 'ignore', maxSize: 20,
      });
      formula = output.querySelector('math');
      for (const token of formula.querySelectorAll('mi[mathvariant],mn[mathvariant]')) {
        const glyphs = variants[token.getAttribute('mathvariant')];
        if (Array.isArray(glyphs)) {
          token.textContent = token.textContent.replace(/[A-Za-z0-9]/g, ch => glyphs[alphabet.indexOf(ch)] || ch);
        }
      }
      // Shadow trees isolate the formula from reader prose, mark styles and text walkers.
      formula.style.fontFamily = '"Kanshan Math", "Cambria Math", math';
      if (displayMode) {
        formula.style.width = 'max-content';
        formula.style.minWidth = '100%';
      }
    } catch {
      formula = document.createElement('span');
      formula.textContent = tex;
    }
    formulas.set(key, formula);
    return formula;
  }

  class ArticleMath extends HTMLElement {
    connectedCallback() {
      if (this.shadowRoot) return;
      const formula = typeset(this.dataset.tex, this.dataset.display === 'block');
      this.attachShadow({mode: 'open'}).append(formula.cloneNode(true));
    }
  }
  customElements.define('ks-math', ArticleMath);

  function renderZhihuBody(article, html, {toc, resolveLink} = {}) {
    const template = document.createElement('template');
    template.innerHTML = html;
    const content = template.content;
    content.querySelectorAll('script,style,iframe,object,embed,svg,template,annotation-xml').forEach(node => node.remove());
    // Read only the source and fallback text. Never insert captured renderer markup.
    // Keep the original light-DOM text so old annotations and bookmarks use the same offsets.
    for (const node of content.querySelectorAll('span[data-tex],img[data-tex],img.ee_img,img.ztext-math')) {
      const tex = node.getAttribute('data-tex') || node.getAttribute('alt');
      if (!tex?.trim() || tex.length > 16384) continue;
      const host = document.createElement('ks-math');
      host.dataset.formula = '';
      host.dataset.tex = tex;
      if (node.dataset.display === 'block' || /\\tag\*?\s*\{/.test(tex)) host.dataset.display = 'block';
      host.textContent = node.textContent;
      node.replaceWith(host);
    }
    const tags = new Set('p h1 h2 h3 h4 h5 h6 b strong i em u s del sub sup mark kbd small br hr figure figcaption img ul ol li blockquote pre code a table caption thead tbody tfoot tr th td math mrow mi mn mo mtext mspace ms mfrac msqrt mroot mstyle msub msup msubsup munder mover munderover mtable mtr mtd mfenced menclose mpadded mmultiscripts mprescripts none semantics annotation'.split(' '));
    for (const node of content.querySelectorAll('*')) {
      const tag = node.localName;
      if (node instanceof ArticleMath) continue;
      if (!tags.has(tag)) {
        node.replaceWith(...node.childNodes);
        continue;
      }
      for (const {name, value} of Array.from(node.attributes)) {
        if (tag === 'a' && name === 'href' && /^https?:\/\//i.test(value)) continue;
        if (tag === 'img' && (name === 'alt' || (name === 'src' && localImage(value)))) continue;
        if (tag === 'img' && name === 'class' && ['ee_img', 'ztext-math'].includes(value)) continue;
        if (tag === 'img' && ['width','height'].includes(name) && /^\d{1,5}$/.test(value)) continue;
        if (['td','th'].includes(tag) && ['colspan','rowspan'].includes(name) && /^\d{1,3}$/.test(value)) continue;
        if (tag === 'ol' && name === 'start' && /^\d+$/.test(value)) continue;
        if (node.namespaceURI === 'http://www.w3.org/1998/Math/MathML' && ['display','mathvariant','aria-label'].includes(name)) continue;
        node.removeAttribute(name);
      }
      if (tag === 'img' && !node.hasAttribute('src')) node.remove();
      if (tag === 'a' && node.hasAttribute('href')) {
        if (!node.host) node.removeAttribute('href');
        else {
          const localHref = resolveLink?.(node.origin + node.pathname);
          if (localHref) node.href = localHref;
          else { node.target = '_blank'; node.rel = 'noopener noreferrer'; }
        }
      }
      if (tag === 'table') node.className = 'sample-table';
    }
    // The paginator consumes top-level blocks. Preserve any loose text and inline runs.
    let paragraph;
    for (const node of Array.from(content.childNodes)) {
      if (node.nodeType === Node.COMMENT_NODE) continue;
      if (node.nodeType === Node.ELEMENT_NODE && node.matches('p,h1,h2,h3,h4,h5,h6,figure,ul,ol,blockquote,table,pre,hr')) {
        paragraph = null;
        article.append(node);
      } else if (paragraph || node.nodeType !== Node.TEXT_NODE || node.textContent.trim()) {
        if (!paragraph) { paragraph = document.createElement('p'); article.append(paragraph); }
        paragraph.append(node);
      }
    }
    if (!toc) return;
    for (const heading of article.querySelectorAll(':scope > :is(h1,h2,h3,h4,h5,h6)')) {
      heading.id = 'section-' + (toc.children.length + 1);
      const link = document.createElement('a');
      link.textContent = heading.textContent;
      link.href = '#' + heading.id;
      toc.append(link);
    }
  }

  window.zhihuLocalImageURL = localImage;
  window.renderZhihuBody = renderZhihuBody;
})();
