(() => {
  'use strict';

  const wordBreaker = window.Intl?.Segmenter && new Intl.Segmenter('zh', {granularity: 'word'});
  const sentenceBreaker = window.Intl?.Segmenter && new Intl.Segmenter('zh', {granularity: 'sentence'});
  const graphemeBreaker = window.Intl?.Segmenter && new Intl.Segmenter('zh', {granularity: 'grapheme'});
  const excluded = 'a,code,pre,kbd,samp,math,ks-math,mjx-container,[data-formula],.formula,.equation,.katex,svg,canvas,table,script,style,button,textarea,[hidden],.transcription-gap';
  const paragraphs = 'p,li,figcaption,h1,h2,h3,h4,h5,h6,blockquote,dt,dd,div';
  const latin = /\p{Script=Latin}/u;
  const han = /\p{Script=Han}/u;
  const common = new Set(('一个 一种 自己 我们 他们 她们 你们 这些 那些 这里 那里 什么 怎么 为什么 时候 这个 那个 这样 那样 就是 ' +
    '所以 因为 已经 正在 非常 可能 没有 还是 如果 因此 可以 只是 对于 而且 但是 其实 有些 看看 一些 觉得 一下 ' +
    '哪个 几个 何以 知道 便是 以为 人家 有人 提出 怎样 譬如 总而言之 另外 于是 突然 当时 出现 继续 众所周知 事情 大家 做点 ' +
    '的 地 得 了 着 在 为 是 有 就 也 到 和 与 及 而 但 从 由 或 跟 向 把 都 给 说 被 这 那 ' +
    'the a an is are was were be been being and or to of at in on that this these those how what we our your they for with have has').split(' '));

  // A cue and its following words stay together. The extent is clipped at a clause
  // boundary or a complete word, so "不能提高" is never presented as a positive claim.
  const caveats = /除非|只有|只要|如果|即使|尽管|否则|取决于|并(?:没有|不能|不一定|不|未|非)|不一定|不代表|不等于|不意味着|不需要|不能|不会|不再|不必|不是|不愿|无法|未能|尚未|未必|没有|只能|至少|至多|仅限|前提是|[不未](?=提高|提升|改善|降低|增加|减少|增长|下降|导致|解决|支持|符合|达[成到]|成立)|\b(?:only if|unless|cannot|never|not(?!\s+only\b)|without|provided that|at least|at most|if)\b/gi;
  const results = /意味着|(?:结果|实验|研究|数据)(?:表明|显示|证明)|可见|因此|由此|所以|关键在于|结论是|原因是|症结在于|导致|使得|压缩到|转向|减少|增加|下降|上升|提高|改善|降低|实现|解决|\b(?:therefore|results? (?:show|indicate)s?|leads? to|results? in|means|increases?|reduces?|improves?)\b/gi;
  const quantity = /\d+(?:[.,]\d+)*(?:\s*[-–~～至]\s*\d+(?:\.\d+)?)?\s*(?:[+＋]?[%％]|℃|倍|分钟|小时|毫秒|公斤|千米|公里|亿元|万元|人次|个百分点|步|GB\b|MB\b|ms\b|hours?\b)/gi;

  function wordsOf(text) {
    const parts = wordBreaker ? wordBreaker.segment(text) : text.matchAll(/[\p{Script=Latin}\p{M}]+|\p{Script=Han}|\d+/gu);
    const words = [];
    for (const part of parts) {
      if (part.isWordLike === false) continue;
      const word = part.segment ?? part[0];
      words.push({word, start:part.index, end:part.index + word.length});
    }
    return words;
  }

  function scopedPhrases(candidates, text, words, pattern, role) {
    for (const match of text.matchAll(pattern)) {
      const start = match.index;
      const cue = match[0], english = latin.test(cue);
      let end = start + cue.length;
      const tail = text.slice(end);
      const boundary = tail.search(/[，。！？；：、（）()“”「」《》\n,;:!?]|\.(?=\s|$)/u);
      const clause = text.slice(start, boundary < 0 ? text.length : end + boundary).trimEnd();
      const complete = clause.length <= (english ? 60 : 20);
      if (complete) {
        end = start + clause.length;
      } else if (/^(?:因此|由此|所以|therefore)$/i.test(cue)) {
        continue;
      } else {
        // For long clauses keep a complete cue, or a short modal + verb.
        // Cutting after a fixed character count can hide the actual predicate.
        const next = words.find(w => w.end > end && w.start <= end + 1);
        if (next && /^(?:不|未|并不|并未|不能|不会|并不能|无法|不再|不愿|未能|尚未|not|never|cannot)$/i.test(cue))
          end = next.end;
      }
      if (/^(?:所以说?|因此|由此)$/u.test(text.slice(start,end)) ||
          (/^(?:所以|因此|由此)$/u.test(cue) && /(?:下|期间|之中|之后)$/u.test(clause))) continue;
      let score = role === 'limit' ? 110 : 85;
      if (/^(?:不是说|不愿)/u.test(clause)) score -= 12;
      candidates.push({start, end, scopeEnd:start + clause.length, role, score:score + (complete ? 2 : 0)});
    }
  }

  function sentencePhrases(text, words, hints) {
    const limits = [];
    scopedPhrases(limits, text, words, caveats, 'limit');
    const candidates = [...limits];
    scopedPhrases(candidates, text, words, results, 'claim');
    for (const match of text.matchAll(quantity))
      candidates.push({start:match.index, end:match.index + match[0].length, role:'claim', score:80});
    for (const [start, end, tier] of hints) {
      const phrase = text.slice(start,end);
      if (common.has(phrase.toLowerCase())) continue;
      candidates.push({start, end, role:/^(?:[约近]?\d|[一二两三四五六七八九十百千万]+.*(?:步|人|天|年|次)$)/.test(phrase) ? 'claim' : 'term', score:42 + 10 * tier});
    }
    for (const {word, start, end} of words) {
      if (common.has(word.toLowerCase()) || !(han.test(word) || latin.test(word))) continue;
      const length = Array.from(word).length;
      // Proper names, technical names and multi-character words supply anchors in
      // prose with no explicit result or condition, including locally imported text.
      const score = (length === 1 ? 0 : Math.min(length, 5) * 3) +
        (/^[A-Z]{2,}/.test(word) ? 12 : 0);
      candidates.push({start, end, role:'term', score});
    }
    if (!candidates.length) {
      const fallback = words.find(w => w.word.length > 1);
      if (fallback) candidates.push({...fallback, role:'term', score:0});
    }
    candidates.sort((a,b) => b.score - a.score || a.start - b.start);
    const chosen = [];
    const maxCount = text.length < 20 ? 1 : text.length < 44 ? 2 : 3;
    for (const item of candidates) {
      // Even when two caveats compete for a single marker, never extract the
      // positive predicate from the second one as a separate claim.
      if (item.role !== 'limit' && limits.some(x => x.start < item.end && item.start < (item.role === 'claim' ? x.scopeEnd : x.end))) continue;
      if (chosen.some(x => x.role === item.role || (x.start < item.end && item.start < x.end))) continue;
      chosen.push(item);
      if (chosen.length === maxCount) break;
    }
    return chosen.sort((a,b) => a.start - b.start);
  }

  function prefixEnd(word, ratio) {
    const chars = graphemeBreaker && /\p{M}/u.test(word)
      ? Array.from(graphemeBreaker.segment(word), part => part.segment) : Array.from(word);
    if (chars.length < 2) return 0;
    const count = Math.ceil(chars.length * Math.min(80, Math.max(10, ratio)) / 100);
    return chars.slice(0, count).join('').length;
  }

  // All intervals use DOM Range's UTF-16 offsets. Intersect them with each
  // existing text node to preserve inline emphasis, links, and original text.
  function decorateRun(nodes, text, base, prefs, hints) {
    const phrases = [], prefixes = [];
    const segments = sentenceBreaker ? sentenceBreaker.segment(text) : text.matchAll(/[^。！？!?.\n]+[。！？!?.\n]*/gu);
    for (const segment of segments) {
      const sentence = segment.segment ?? segment[0];
      const words = wordsOf(sentence);
      if (!words.length) continue;
      const start = segment.index;
      if (prefs.mode === 'ink' || prefs.color !== false) {
        const offset = base + start;
        const local = hints.filter(([a,b]) => a >= offset && b <= offset + sentence.length)
          .map(([a,b,tier]) => [a - offset,b - offset,tier]);
        for (const phrase of sentencePhrases(sentence, words, local)) {
          phrases.push({...phrase, start:start + phrase.start, end:start + phrase.end});
        }
      }
      if (prefs.mode === 'paper' && prefs.bold !== false) {
        for (const {word, start:wordStart} of words) {
          const zh = han.test(word);
          if (!zh && !latin.test(word)) continue;
          const length = prefixEnd(word, zh ? (prefs.zh ?? 50) : (prefs.en ?? 30));
          if (length) prefixes.push({start:start + wordStart, end:start + wordStart + length});
        }
      }
    }
    let offset = 0, phraseIndex = 0, prefixIndex = 0;
    for (const node of nodes) {
      const limit = offset + node.length;
      let cursor = offset;
      const fragment = document.createDocumentFragment();
      let activePhrase, parent;
      while (cursor < limit) {
        while (phrases[phraseIndex]?.end <= cursor) phraseIndex++;
        while (prefixes[prefixIndex]?.end <= cursor) prefixIndex++;
        const phrase = phrases[phraseIndex], prefix = prefixes[prefixIndex];
        const role = phrase?.start <= cursor ? phrase : null;
        const bold = prefix?.start <= cursor;
        const end = Math.min(limit, (role ? phrase.end : phrase?.start) ?? limit,
          (bold ? prefix.end : prefix?.start) ?? limit);
        if (cursor === offset && end === limit && !role && !bold) break;
        if (activePhrase !== role) {
          activePhrase = role;
          parent = fragment;
          if (role) {
            parent = document.createElement('span');
            parent.className = 'rps-phrase';
            parent.dataset.role = role.role;
            fragment.append(parent);
          }
        }
        const content = text.slice(cursor, end);
        if (bold) {
          const anchor = document.createElement('span');
          anchor.className = 'rps-prefix';
          anchor.textContent = content;
          parent.append(anchor);
        } else parent.append(content);
        cursor = end;
      }
      if (fragment.hasChildNodes()) node.replaceWith(fragment);
      offset = limit;
    }
  }

  // The caller supplies a fresh clone of a complete article block, before
  // pagination. Never apply markup to the source used to resume scroll position.
  function apply(root, prefs, weightRow) {
    if (!['ink','paper'].includes(prefs?.mode) || (prefs.mode === 'paper' && prefs.bold === false && prefs.color === false)) return;
    const hints = window.KanshanRulerView?.checkedWeights?.(root.textContent, weightRow) || [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const runs = [];
    let run = null, offset = 0;
    for (let node; (node = walker.nextNode()); offset += node.length) {
      const parent = node.parentElement;
      const group = parent.closest(paragraphs) || root;
      if (parent.closest(excluded) || (parent.closest('figure') && !parent.closest('figcaption'))) {
        run = null;
        continue;
      }
      if (!run || group !== run.group) {
        run = {nodes:[], text:'', start:offset, group};
        runs.push(run);
      }
      run.nodes.push(node);
      run.text += node.data;
    }
    for (const r of runs) decorateRun(r.nodes, r.text, r.start, prefs, hints);
  }

  window.ReadingPageStyles = {apply};
})();
