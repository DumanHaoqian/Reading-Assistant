(() => {
  'use strict';

  // The sentences a reader has saved, kept in this browser, and the capsule
  // machine's rounds: within a round every saved sentence comes out once; when
  // they have all come out, the next turn starts a new round.
  const listKey = 'kanshan.collection.sentences';
  const roundKey = 'kanshan.collection.round';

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

  // Another tab saving or drawing keeps this page in step.
  window.addEventListener('storage', event => {
    if (event.key !== listKey && event.key !== roundKey && event.key !== null) return;
    items = read(listKey, []);
    round = read(roundKey, { number: 1, drawn: [] });
    changed({ type: 'sync' });
  });
})();
