(() => {
  'use strict';

  // The sentences a reader has saved, kept in this browser. The capsule machine
  // draws them back in rounds: within a round every saved sentence comes out
  // once; when they have all come out, the next turn starts a new round. The
  // 阅读盲盒 picks a Zhihu post from the newest ones.
  const listKey = 'kanshan.collection.sentences';
  const roundKey = 'kanshan.collection.round';
  // 「喜欢这句」 kept a list of its own until it merged into 收藏.
  const oldLikesKey = 'kanshan.likes.v1';

  function read(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value ?? fallback;
    } catch { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Keep this session's copy. */ }
  }

  let items = read(listKey, []).filter(item => item && typeof item.id === 'string' && typeof item.text === 'string');
  let round = read(roundKey, { number: 1, drawn: [] });
  if (!Array.isArray(round.drawn)) round = { number: 1, drawn: [] };

  // Sentences liked before the merge move in once, by when they were liked, and
  // join the current round as not yet drawn. Doing it twice changes nothing.
  function adoptLikes() {
    const liked = read(oldLikesKey, null);
    if (!Array.isArray(liked)) return false;
    const known = new Set(items.map(item => item.id));
    const adopted = [];
    for (const like of liked.slice().reverse()) {
      if (!like || typeof like.id !== 'string' || typeof like.text !== 'string' || !like.text.trim() || known.has(like.id)) continue;
      known.add(like.id);
      const { at, ...record } = like;
      adopted.push({ ...record, text: like.text.trim(), savedAt: Number(at) || Date.now() });
    }
    if (adopted.length) {
      items = [...items, ...adopted].sort((a, b) => (a.savedAt || 0) - (b.savedAt || 0));
      persist();
    }
    try { localStorage.removeItem(oldLikesKey); } catch { /* Adopted again next time, to the same result. */ }
    return adopted.length > 0;
  }
  adoptLikes();

  function changed(detail) {
    document.dispatchEvent(new CustomEvent('ks:collection', { detail }));
  }
  function persist() {
    write(listKey, items);
    write(roundKey, round);
  }
  // Ids of sentences still waiting in this round, oldest first.
  function waiting() {
    const drawn = new Set(round.drawn);
    return items.filter(item => !drawn.has(item.id));
  }

  window.KanshanCollection = {
    idFor: (sample, block, start) => sample + ':' + block + ':' + start,
    list: () => items.slice(),
    has: id => items.some(item => item.id === id),
    save(item) {
      if (!item?.id || !item.text?.trim() || this.has(item.id)) return false;
      items.push({ ...item, text: item.text.trim(), savedAt: Date.now() });
      persist();
      changed({ type: 'save', id: item.id });
      return true;
    },
    remove(id) {
      const before = items.length;
      items = items.filter(item => item.id !== id);
      if (items.length === before) return false;
      round.drawn = round.drawn.filter(drawn => drawn !== id);
      persist();
      changed({ type: 'remove', id });
      return true;
    },
    // How the machine should look right now.
    status() {
      return { total: items.length, remaining: waiting().length, round: round.number };
    },
    // Takes one sentence out of the round. When the round is used up, this
    // first starts the next round, so `fresh` tells the machine to refill.
    draw(random = Math.random) {
      if (!items.length) return null;
      let fresh = false;
      if (!waiting().length) {
        round = { number: round.number + 1, drawn: [] };
        fresh = true;
      }
      const pool = waiting();
      const item = pool[Math.floor(random() * pool.length)];
      round.drawn.push(item.id);
      persist();
      changed({ type: 'draw', id: item.id, fresh });
      return { item, fresh, ...this.status() };
    },
  };

  // Another tab saving or drawing keeps this page in step; an older tab that
  // still likes sentences hands them over.
  window.addEventListener('storage', event => {
    if (event.key === oldLikesKey) {
      if (adoptLikes()) changed({ type: 'sync' });
      return;
    }
    if (event.key !== listKey && event.key !== roundKey && event.key !== null) return;
    items = read(listKey, []);
    round = read(roundKey, { number: 1, drawn: [] });
    changed({ type: 'sync' });
  });
})();
