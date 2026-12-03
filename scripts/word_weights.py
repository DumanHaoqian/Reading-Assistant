"""Select sparse, whole-word emphasis for the current reader sentence."""

import re

import jieba


# Keep the offsets used by the book: DOM Range and Intl.Segmenter count UTF-16
# code units. Ineligible inline content retains its original width in the mask.
EXTRACT_WORD_BLOCKS = r"""() => {
    const segmenter = new Intl.Segmenter('zh', {granularity: 'sentence'});
    const nodes = [...document.querySelector('#article-body').children].filter(
        el => !el.hidden && !el.matches('script,style,template,button') && el.getClientRects().length);
    let heading = '';
    return nodes.map(el => {
        const text = el.textContent, sentences = [];
        let hash = 2166136261, offset = 0, start = 0, group = null, run = '', mask = '';
        for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
        if (el.matches('h1,h2,h3,h4,h5,h6')) heading = text;
        function flush() {
            for (const part of segmenter.segment(run)) {
                const scored = mask.slice(part.index, part.index + part.segment.length);
                if (scored.replace(/[\s\uFFFC]/g, '')) sentences.push([start + part.index, scored]);
            }
            run = ''; mask = ''; group = null;
        }
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let node; (node = walker.nextNode());) {
            const p = node.parentElement, s = node.data;
            const next = p.closest('p,li,figcaption,h1,h2,h3,h4,h5,h6,blockquote') || el;
            if (p.closest('table,pre,svg,script,style,.equation,.formula,.katex-display,[data-formula][data-display="block"],math[display="block"]') ||
                (p.closest('figure') && !p.closest('figcaption'))) {
                if (run) flush();
            } else {
                if (next !== group) { if (run) flush(); group = next; start = offset; }
                const literal = p.closest('math,[data-formula],code,.katex,mjx-container') ||
                    (p.closest('a') && /^https?:\/\//i.test(p.closest('a').textContent.trim()));
                run += literal ? s.replace(/[^\s]/g,'x') : s;
                mask += p.closest('a,code,math,.katex,mjx-container,.transcription-gap,[data-formula]') ? '\uFFFC'.repeat(s.length) : s;
            }
            offset += s.length;
        }
        if (run) flush();
        return [text.length, (hash >>> 0).toString(16).padStart(8, '0'), heading, sentences];
    });
}"""


NUMBER = r'(?:\d{1,3}(?:[,，]\d{3})+|\d+)(?:\.\d+)?|[一二两三四五六七八九十百千万亿]+'
UNIT = (r'(?:个?百分点|百分比|小时|分钟|毫秒|秒钟|公里|千米|厘米|毫米|公斤|千克|'
        r'个月|周年|万元|亿元|万人|亿人|万字|万步|毫升|'
        r'[%％℃°倍步次秒天周岁元米吨克字份票页张人名年]|'
        r'(?:hours?|minutes?|seconds?|km|kg|GB|MB|KB|TB|ms|kWh|kW|Hz|fps)(?![A-Za-z]))')
QUANTITY = re.compile(
    rf'(?<![A-Za-z\d.])(?:不足|至少|至多|超过|不少于|不超过|低于|高于|仅有|仅需|仍需|约)?'
    rf'\s*(?:{NUMBER})(?:\s*[-–—~～至到]\s*(?:{NUMBER}))?\s*(?:[万亿千百]\s*)?(?:[+＋]\s*(?=[%％]))?{UNIT}'
    r'(?:\s*[/／]\s*(?:小时|分钟|秒钟|秒|天|h|min|s))?', re.I)
# Compound predicates are longest-first so "不需要" stays intact. Prefixes
# such as "不仅" express an additive relation and are not a negative result.
PREDICATE = (
    r'(?:显著|有效|明显|继续|完全|直接|真正|根本|简单|大幅|自动|顺利|稳定|进一步|再)*'
    r'(?:达到|提高|提升|增加|减少|降低|改善|下降|增长|超过|通过|改变|恢复|影响|'
    r'完成|支持|包含|理解|解决|出现|产生|获得|接受|实现|适合|允许|需要|具备|'
    r'使用|代表|说明|证明|意味着|等于|确定|存在|成功|采用|认可|看见|看到|同意|符合|奏效)')
NEGATED = re.compile(r'(?:并(?:没有|不能|不会|不曾|未能|不|未|非)|从未|不得不|不一定|'
                     r'不能|不会|未能|没有|尚未|并非|不再|无法|未曾|不曾|难以|未必|未|不)+' + PREDICATE)
NEG_PREFIX = re.compile(r'(?:不|无|没|未|非|并|不能|不会|未能|没有|无法|并未|并不|不足|未必|难以)'
                        r'(?:显著|明显|完全|继续|有效|直接|进一步)?$')
CONDITION = re.compile(r'(?:连续播放|相同条件|相同设置|低温环境|高温环境|空载状态|满载状态|'
                       r'断网时|离线时|训练阶段|推理阶段|默认设置|默认条件)')
ENGLISH_NEG = re.compile(r"\b(?:did not|does not|do not|cannot|could not|never|not)\s+"
                         r"(?:(?:significantly|necessarily|fully)\s+)?"
                         r"(?:improve|increase|decrease|reach|exceed|support|require|reduce|change|work|meet)\b", re.I)
LEXICAL = re.compile(r'[\u3400-\u9fff]{2,}|[A-Za-z][A-Za-z-]{2,}')
# Some imported articles store equations as plain TeX between Chinese phrases.
# Skip the whole formula, including tokens inside \mathrm{...} or a subscript.
PLAIN_TEX = re.compile(r'[\x20-\x7e]*\\[A-Za-z]+[\x20-\x7e]*')
SKIP_WORDS = set('''
    一个 一种 这个 这些 那个 那些 自己 我们 他们 你们 大家 人家 有人 一点 一些 这样 那样
    如果 如果说 因为 所以 但是 然而 于是 其实 比如 譬如 例如 举例 比方 总之 总体 总的来说
    不仅 不但 而且 即便 即使 尽管 虽然 仍然 依然 还是 只是 可能 也许 大概 未必 好像 似乎
    就是 可以 能够 需要 已经 正在 具有 认为 觉得 来说 说法 方面 时候 什么 怎么 为什么
    是否 也是 尤其 非常 特别 比较 一直 进行 对于 关于 当中 其中 作为 这样子 这里 前面 后面
    现在 原来 经常 有的 有些 确实 实际上 一般 其他 另外 然后 有点 有所 有关 相关 本文
    没有 并非 并未 并不 并无 不能 不会 不再 不曾 未能 无法 从未 尚未 未曾 并没有 不是
    the this that with and from for into have had has may was were would should could are can did does
    not never cannot without they them some than therefore however also only its which who what how
'''.split())


def sentence_weights(text, context, ranks):
    """Return non-overlapping [UTF-16 start, end, tier] intervals, relative to a sentence."""
    if '\\' in text:
        text = PLAIN_TEX.sub(lambda m: '\uFFFC' * len(m.group()), text)
    candidates = []
    protected = []
    def add(start, end, score, tier):
        candidates.append((score, tier, start, end))

    for pattern, score in ((NEGATED, 10), (ENGLISH_NEG, 10), (QUANTITY, 8), (CONDITION, 6)):
        for match in pattern.finditer(text):
            start = match.start() + len(match.group()) - len(match.group().lstrip())
            weight = score
            if pattern is QUANTITY:
                if re.fullmatch(r'[一两几](?:次|步|份|张|天|年|名|人)', match.group().strip()):
                    continue
                # "超过 8 小时" can overlap the predicate in "并未超过 8 小时".
                for a, b in protected:
                    if a <= start < b < match.end():
                        start, weight = a, 11
                        break
            add(start, match.end(), weight, 1 if pattern is CONDITION else 2)
            protected.append((start, match.end()))

    for word, start, end in jieba.tokenize(text):
        key = word.lower()
        if (key in SKIP_WORDS or not LEXICAL.fullmatch(word)
                or NEG_PREFIX.fullmatch(word) or NEG_PREFIX.search(text[max(0, start - 10):start])
                or any(start < b and a < end for a, b in protected)):
            continue
        rank = ranks.get(key, 0)
        in_context = key in context
        if in_context or rank >= .15:
            add(start, end, 2 + 2 * in_context + rank, 2 if in_context or rank >= .55 else 1)

    picked, used = [], set()
    counts = {1: 0, 2: 0}
    for score, tier, start, end in sorted(candidates, key=lambda row: (-row[0], row[2], -row[3])):
        word = text[start:end].lower()
        if word in used or counts[tier] >= tier or any(start < b and a < end for a, b, _ in picked):
            continue
        picked.append((start, end, tier))
        counts[tier] += 1
        used.add(word)
        if len(picked) == 3:
            break
    # Only non-BMP characters change when Python positions become JS positions.
    units = [0]
    for char in text:
        units.append(units[-1] + (2 if ord(char) > 0xffff else 1))
    return [[units[a], units[b], tier] for a, b, tier in sorted(picked)]


def article_weights(blocks, title, ranks, terms):
    result = {}
    for index, (length, fingerprint, heading, sentences) in enumerate(blocks):
        spans = []
        context = terms(title) | terms(heading)
        for base, sentence in sentences:
            for start, end, tier in sentence_weights(sentence, context, ranks):
                spans.append([base + start, base + end, tier])
        if spans:
            result[index] = [length, fingerprint, spans]
    return result
