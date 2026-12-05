(() => {
  'use strict';

  const source = document.getElementById('open-reader');
  const reader = document.querySelector('.ks-reader');
  if (!source || !reader) return;

  const prefix = 'kanshan.pet.';
  function preference(name) {
    try { return localStorage.getItem(prefix + name); } catch { return null; }
  }
  function save(name, value) {
    try { localStorage.setItem(prefix + name, String(value)); } catch { /* Keep this session's choice. */ }
  }

  source.innerHTML = '<span class="ks-pet-sprite" aria-hidden="true"></span><b class="ks-pet-label" aria-hidden="true">陪读</b>';

  const pet = document.createElement('div');
  pet.className = 'ks-pet';
  pet.innerHTML = `
    <button type="button" class="ks-pet-button" aria-label="刘看山陪读设置" title="刘看山陪读设置"
      aria-expanded="false" aria-controls="ks-pet-panel"><span class="ks-pet-sprite" aria-hidden="true"></span></button>
    <section class="ks-pet-panel" id="ks-pet-panel" aria-labelledby="ks-pet-heading" hidden>
      <h2 class="ks-pet-heading" id="ks-pet-heading">刘看山陪读</h2>
      <div class="ks-pet-menu">
      <div class="ks-pet-group" role="group" aria-label="读书">
      <button type="button" class="ks-pet-resume">接着读</button>
      <button type="button" class="ks-pet-checkin" aria-controls="ks-pet-recall">考考我<span aria-hidden="true">›</span></button>
      <button type="button" class="ks-pet-box" title="看山按你收藏的句子，挑一篇知乎文章装进盲盒" hidden>打开阅读盲盒</button>
      </div>
      <div class="ks-pet-group" role="group" aria-label="对话">
      <button type="button" class="ks-pet-chat" aria-controls="ks-agent-chat" hidden>和看山聊聊<span aria-hidden="true">›</span></button>
      </div>
      <div class="ks-pet-group" role="group" aria-label="陪伴">
      <button type="button" class="ks-pet-break">陪我歇一下</button>
      <button type="button" class="ks-pet-nuzzle">摸摸头</button>
      <button type="button" class="ks-pet-reminders" aria-pressed="false" title="超过本页预计阅读时间两分钟时提醒一次">
        <span class="ks-pet-option-label">专注提醒</span><span class="ks-pet-option-value" aria-hidden="true"></span></button>
      </div>
      <div class="ks-pet-group" role="group" aria-label="设置">
      <button type="button" class="ks-pet-customize" aria-controls="ks-pet-appearance">设置刘看山<span aria-hidden="true">›</span></button>
      </div>
      </div>
      <div class="ks-pet-recall" id="ks-pet-recall" hidden>
        <p class="ks-pet-question" tabindex="-1" aria-live="polite"></p>
        <p class="ks-pet-checkin-hint">可以在心里回答，也可以直接跳过。</p>
        <button type="button" class="ks-pet-checkin-done">继续阅读</button>
      </div>
      <div class="ks-pet-appearance" id="ks-pet-appearance" hidden>
        <div class="ks-pet-look" aria-hidden="true"><span><img src="assets/kanshan/official-idle-poster.webp" alt=""></span></div>
        <fieldset class="ks-pet-outfits">
          <legend>换装</legend>
          <div class="ks-pet-outfit-options">
            <label><input type="radio" name="ks-outfit" value="original" checked>原样</label>
            <label><input type="radio" name="ks-outfit" value="scarf">围巾</label>
            <label><input type="radio" name="ks-outfit" value="vest">马甲</label>
          </div>
        </fieldset>
        <div class="ks-pet-sizing" role="group" aria-label="刘看山大小">
          <span>大小</span>
          <button type="button" class="ks-pet-smaller" aria-label="缩小刘看山">−</button>
          <output aria-label="刘看山大小"></output>
          <button type="button" class="ks-pet-larger" aria-label="放大刘看山">+</button>
        </div>
        <button type="button" class="ks-pet-mirror" aria-pressed="false">左右镜像<span class="ks-pet-option-value" aria-hidden="true"></span></button>
        <button type="button" class="ks-pet-back">返回陪读菜单</button>
      </div>
    </section>
    <div class="ks-pet-bubble" hidden><span role="status"></span>
      <button type="button" class="ks-pet-dismiss" aria-label="收起气泡" title="收起气泡">×</button></div>
    <span class="ks-pet-pop" aria-hidden="true" hidden></span>`;
  reader.querySelector('.ks-footer').append(pet);
  const find = name => pet.querySelector('.ks-pet-' + name);
  const button = find('button'), panel = find('panel'), bubble = find('bubble'), pop = find('pop');
  const remindersButton = find('reminders');
  const appearance = find('appearance'), customize = find('customize');
  const menu = find('menu'), recall = find('recall'), checkin = find('checkin'), question = find('question');
  const outfits = find('outfits'), previewImage = find('look').querySelector('img');
  let requestedPoster = previewImage.getAttribute('src');
  const smaller = find('smaller'), larger = find('larger'), mirror = find('mirror');
  const status = bubble.querySelector('[role="status"]');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  let reminders = preference('reminders') === 'true';
  const petAppearance = window.KanshanAppearance;
  let reading = false, contentsOpen = false, agentOpen = false, turnSerial = 0;
  let signature = null, elapsed = 0, startedAt = null, notified = false, blowing = false;
  let clockTimer, blowTimer, promptTimer, poseTimer, blinkTimer, position;
  let roaming, stillBreak = false;
  const dismiss = find('dismiss');
  // Foreground time on one spread. After a few settled seconds Kanshan lowers
  // the book and blows a bubble; at the deadline it pops and he looks back at
  // the page. With 专注提醒 on he then suggests picking up the sentence again.
  const blowAfter = 5000, deadline = 180000;
  const promptDelay = window.KanshanCharacter.timing?.promptAt ?? 700;
  pet.dataset.lively = '';

  function rest() {
    clearTimeout(poseTimer);
    clearTimeout(blinkTimer);
    pop.hidden = true;
    pet.dataset.pose = reading ? 'read' : 'idle';
    source.dataset.pose = 'idle';
    delete pet.dataset.action;
    delete source.dataset.action;
    if (!document.hidden && !reduceMotion.matches && !reading) {
      blinkTimer = setTimeout(() => play('blink', 160), 14000);
    }
  }
  function play(pose, duration, action = pose) {
    rest();
    if (reduceMotion.matches || document.hidden) return;
    clearTimeout(blinkTimer);
    const target = reading ? pet : source;
    target.dataset.pose = pose;
    target.dataset.action = action;
    if (action === 'turn') target.dataset.turnSerial = String(++turnSerial);
    if (pose === 'hop') pop.hidden = false;
    poseTimer = setTimeout(rest, duration);
  }
  function renderReminderPreference() {
    remindersButton.setAttribute('aria-pressed', String(reminders));
    remindersButton.querySelector('.ks-pet-option-value').textContent = reminders ? '开' : '关';
  }

  function renderAppearance() {
    const { size: petSize, mirrored, sizes, outfit, poster } = petAppearance;
    for (const option of outfits.elements) option.checked = option.value === outfit;
    if (requestedPoster !== poster) {
      requestedPoster = poster;
      if (previewImage.getAttribute('src') !== poster) {
        // Keep showing the previous outfit while the selected poster decodes.
        const next = new Image();
        next.src = poster;
        next.decode().then(() => {
          if (requestedPoster === poster) previewImage.src = poster;
        }).catch(() => {
          if (requestedPoster === poster) requestedPoster = previewImage.getAttribute('src');
        });
      }
    }
    pet.toggleAttribute('data-enlarged', petSize > 100);
    pet.toggleAttribute('data-large', petSize > 150);
    smaller.disabled = petSize === sizes[0];
    larger.disabled = petSize === sizes[sizes.length - 1];
    appearance.querySelector('output').textContent = petSize + '%';
    mirror.setAttribute('aria-pressed', String(mirrored));
    mirror.querySelector('.ks-pet-option-value').textContent = mirrored ? '朝左 ←' : '朝右 →';
    updateGaze();
  }
  function showPanelView(view) {
    delete panel.dataset.pinned;
    menu.hidden = view !== menu;
    appearance.hidden = view !== appearance;
    recall.hidden = view !== recall;
    panel.scrollTop = 0;
    find('heading').textContent = view === appearance ? '设置刘看山' : view === recall ? '考考我' : '刘看山陪读';
    position?.refresh();
    if (view === appearance) {
      // Keep repeated +/- clicks under the pointer as the character changes size.
      const box = panel.getBoundingClientRect();
      const face = button.getBoundingClientRect();
      const gap = 8, inset = 6;
      const above = face.top - gap - inset, below = innerHeight - face.bottom - gap - inset;
      const left = face.left - gap - inset, right = innerWidth - face.right - gap - inset;
      let height = Math.min(panel.scrollHeight + panel.offsetHeight - panel.clientHeight, innerHeight - 2 * inset);
      let x = box.left, y;
      if (Math.max(above, below) < height && Math.max(left, right) >= box.width) {
        x = left >= right ? face.left - gap - box.width : face.right + gap;
        y = face.bottom - height;
      } else {
        height = Math.min(height, Math.max(above, below));
        y = above >= below ? face.top - gap - height : face.bottom + gap;
      }
      panel.style.setProperty('--ks-appearance-x', x + 'px');
      panel.style.setProperty('--ks-appearance-y', y + 'px');
      panel.style.setProperty('--ks-appearance-height', height + 'px');
      panel.dataset.pinned = 'true';
    }
  }
  customize.addEventListener('click', () => {
    showPanelView(appearance);
    (smaller.disabled ? larger : smaller).focus();
  });
  function backToMenu() {
    const opener = recall.hidden ? customize : checkin;
    showPanelView(menu);
    opener.focus();
  }
  find('back').addEventListener('click', backToMenu);
  // 考考我: Kanshan writes a question about the section just read when the chat
  // service is on; otherwise, or if he cannot, the question follows the chapter title.
  let recallTicket = 0;
  checkin.addEventListener('click', async () => {
    const heading = reader.querySelector('.ks-contents-list [aria-current="location"]')?.textContent.trim();
    const fallback = heading ? `读完「${heading}」，你会怎样用一句话概括这一节？` : '刚才读到的内容里，你记住了哪一个要点？';
    const agent = window.KanshanReaderAgent, section = window.KanshanReaderSection?.read();
    const ticket = ++recallTicket, asking = !!(agent?.canAsk?.() && section);
    question.textContent = asking ? '看山在想一个问题…' : fallback;
    question.toggleAttribute('aria-busy', asking);
    showPanelView(recall);
    question.focus({preventScroll: true});
    if (!asking) return;
    const asked = await agent.recallQuestion(section);
    if (ticket !== recallTicket) return;
    question.removeAttribute('aria-busy');
    question.textContent = asked || fallback;
    position?.refresh();
  });
  find('checkin-done').addEventListener('click', () => setPanel(false));
  outfits.addEventListener('change', event => petAppearance.setOutfit(event.target.value));
  for (const [control, direction] of [[smaller, -1], [larger, 1]]) {
    control.addEventListener('click', () => {
      const { sizes, size } = petAppearance;
      petAppearance.setSize(sizes[sizes.indexOf(size) + direction]);
      if (control.disabled) (control === smaller ? larger : smaller).focus();
    });
  }
  const previewFigure = find('look').firstElementChild;
  function stopPreviewHop() {
    for (const animation of previewFigure.getAnimations()) animation.cancel();
  }
  mirror.addEventListener('click', () => {
    petAppearance.flip();
    stopPreviewHop();
    if (reduceMotion.matches) return;
    const distance = petAppearance.mirrored ? -18 : 18;
    previewFigure.animate([
      { transform: 'translate(0, 0)' },
      { transform: 'translate(' + distance + 'px, -7px)', offset: .42 },
      { transform: 'translate(0, 0)' },
    ], { duration: 420, easing: 'ease-in-out' });
  });

  // Charge only active reading time. Opening the menu, the contents or another
  // tab pauses it; only an actual navigation starts the clock from zero.
  function stopClock() {
    clearTimeout(clockTimer);
    clearTimeout(blowTimer);
    if (startedAt !== null) elapsed += performance.now() - startedAt;
    startedAt = null;
  }
  // Both timers are set together, so a long stretch of reading reaches the
  // deadline even when the bubble only started part-way through it.
  function syncClock() {
    stopClock();
    if (!reading || notified || document.hidden || !panel.hidden || contentsOpen || agentOpen || pet.hasAttribute('data-resting')) {
      settleBubble();
      return;
    }
    startedAt = performance.now();
    if (elapsed >= blowAfter) startBlowing();
    else blowTimer = setTimeout(startBlowing, blowAfter - elapsed);
    clockTimer = setTimeout(reachDeadline, Math.max(0, deadline - elapsed));
  }
  function readingTime() {
    return elapsed + (startedAt === null ? 0 : performance.now() - startedAt);
  }
  function startBlowing() {
    if (blowing) return;
    blowing = true;
    // The character paces the bubble so it is nearly full when the time is up.
    pet.dataset.dwellUntil = String(performance.now() + Math.max(0, deadline - readingTime()));
    pet.dataset.dwell = 'blow';
  }
  // A pause interrupts the blowing: the bubble deflates back into the mouth.
  function settleBubble() {
    if (!blowing) return;
    blowing = false;
    delete pet.dataset.dwell;
  }
  function reachDeadline() {
    stopClock();
    notified = true;
    blowing = false;
    pet.dataset.dwell = 'pop';
    // Wait for the pop and the glance down at the book before speaking.
    clearTimeout(promptTimer);
    promptTimer = setTimeout(() => {
      if (reading && reminders && notified && !document.hidden && panel.hidden && !contentsOpen && !agentOpen && !pet.hasAttribute('data-resting')) showReminder();
    }, reduceMotion.matches ? 0 : promptDelay);
  }
  // A new page, or a fresh start after changing the reminder setting.
  function restartClock() {
    stopClock();
    clearTimeout(promptTimer);
    elapsed = 0;
    notified = false;
    blowing = false;
    delete pet.dataset.dwell;
  }
  function setPage(detail) {
    signature = detail.signature;
  }
  function hideReminder() {
    const returnFocus = bubble.contains(document.activeElement) && reading && reader.open;
    bubble.hidden = true;
    status.textContent = '';
    if (returnFocus) button.focus({preventScroll: true});
  }
  function showReminder() {
    bubble.hidden = false;
    status.textContent = '我们接着这句读吧';
    position?.refresh();
  }
  function setResting(active) {
    pet.toggleAttribute('data-resting', active);
    syncClock();
  }
  function endBreak() {
    roaming?.cancel();
    if (!stillBreak) return;
    stillBreak = false;
    hideReminder();
    delete bubble.dataset.break;
    dismiss.textContent = '×';
    dismiss.title = '收起气泡';
    dismiss.setAttribute('aria-label', dismiss.title);
    setResting(false);
  }
  find('break').addEventListener('click', () => {
    setPanel(false);
    if (roaming?.start('break')) return;
    // Reduced motion or a crowded screen can use a stationary reading break.
    stillBreak = true;
    setResting(true);
    bubble.dataset.break = '';
    status.textContent = '歇一会儿';
    dismiss.textContent = '继续阅读';
    dismiss.title = '继续阅读';
    dismiss.setAttribute('aria-label', dismiss.title);
    bubble.hidden = false;
    position?.refresh();
    dismiss.focus({preventScroll: true});
  });
  // The capsule machine asks Kanshan to run over and turn its knob. On success
  // detail.runner steers him there; otherwise the machine turns by itself.
  pet.addEventListener('ks:errand', ({detail}) => {
    if (!reading || document.hidden || contentsOpen || agentOpen) return;
    if (!panel.hidden) setPanel(false, false);
    endBreak();
    hideReminder();
    if (roaming?.start('errand', detail)) detail.runner = roaming.errand;
  });
  document.addEventListener('ks:source-located', ({detail}) => {
    if (!reading || document.hidden || !panel.hidden || contentsOpen || agentOpen) return;
    endBreak();
    roaming?.start('source', detail?.side);
  });
  function setPanel(open, returnFocus = true) {
    panel.hidden = !open;
    if (open) endBreak();
    showPanelView(menu);
    button.setAttribute('aria-expanded', String(open));
    if (open) {
      hideReminder();
      play('wave', 700);
      // 接着读 goes back to the reading ruler's bookmark; its title quotes the sentence.
      const saved = reader.querySelector('.ks-ruler-resume');
      find('resume').title = saved && !saved.disabled ? saved.title : '还没有书签：打开阅读尺，点一句正文就能记住读到哪';
      panel.querySelector('button:enabled').focus({preventScroll: true});
    } else {
      if (returnFocus) button.focus({preventScroll: true});
      rest();
    }
    syncClock();
  }

  button.addEventListener('click', () => {
    endBreak();
    if (panel.hidden && window.KanshanReaderAgent?.activatePet()) return;
    setPanel(panel.hidden);
  });
  find('chat').addEventListener('click', () => {
    setPanel(false, false);
    window.KanshanReaderAgent?.openChat();
  });
  pet.addEventListener('ks:pet-menu', () => setPanel(true));
  pet.addEventListener('ks:agent-panel', event => {
    agentOpen = event.detail.open;
    if (agentOpen) { endBreak(); hideReminder(); }
    syncClock();
  });
  remindersButton.addEventListener('click', () => {
    reminders = !reminders;
    save('reminders', reminders);
    restartClock();
    hideReminder();
    renderReminderPreference();
    syncClock();
  });
  // The same as the reading ruler's 接着读: back to the bookmarked sentence, marked.
  // Without a bookmark the ruler's own panel shows how to leave one.
  find('resume').addEventListener('click', () => {
    setPanel(false, false);
    const saved = reader.querySelector('.ks-ruler-resume');
    if (saved && !saved.disabled) {
      saved.click();
      button.focus({preventScroll: true});
      return;
    }
    const ruler = reader.querySelector('.ks-ruler-toggle');
    if (ruler.getAttribute('aria-expanded') !== 'true') ruler.click();
    ruler.focus({preventScroll: true});
  });
  find('box').addEventListener('click', () => {
    setPanel(false, false);
    window.KanshanReadingBox?.open();
  });
  find('nuzzle').addEventListener('click', () => {
    setPanel(false);
    if (reduceMotion.matches) {
      pet.dataset.pose = 'nuzzle';
      poseTimer = setTimeout(rest, 1150);
    } else play('nuzzle', 1150);
  });
  dismiss.addEventListener('click', () => {
    if (stillBreak) { endBreak(); return; }
    hideReminder();
    rest();
  });
  pet.addEventListener('keydown', event => {
    if (panel.hidden || event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!menu.hidden) setPanel(false);
      else backToMenu();
    } else if (event.key === 'Home' || event.key === 'End' ||
               (['ArrowDown', 'ArrowUp'].includes(event.key) && !outfits.contains(event.target))) {
      event.preventDefault();
      const options = Array.from(panel.querySelectorAll(':scope > div:not([hidden]) :is(button:enabled, input:checked)'));
      let next = options.indexOf(document.activeElement) + (event.key === 'ArrowUp' ? -1 : 1);
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = options.length - 1;
      options[Math.max(0, Math.min(next, options.length - 1))].focus();
    }
    // Do not send menu keystrokes to pagination, font sizing or sentence tracking.
    event.stopPropagation();
  });
  reader.addEventListener('cancel', event => {
    if (pet.hasAttribute('data-resting')) {
      event.preventDefault();
      endBreak();
    } else if (!panel.hidden) {
      event.preventDefault();
      if (!menu.hidden) setPanel(false);
      else backToMenu();
    }
  });
  for (const eventName of ['pointerdown', 'focusin']) {
    reader.addEventListener(eventName, event => {
      if (!panel.hidden && !pet.contains(event.target)) setPanel(false, false);
    });
  }

  document.addEventListener('ks:reader', event => {
    const detail = event.detail;
    switch (detail.type) {
      case 'open':
        restartClock();
        reading = true;
        contentsOpen = false;
        setPage(detail);
        syncClock();
        rest();
        break;
      case 'close':
        reading = false;
        endBreak();
        restartClock();
        hideReminder();
        setPanel(false, false);
        break;
      case 'turn': {
        if (!reading) break;
        endBreak();
        const hadBubble = !bubble.hidden;
        hideReminder();
        // Removing the bubble in the same task as the turn lets it deflate as the paw moves in.
        restartClock();
        setPage(detail);
        pet.dataset.direction = detail.direction < 0 ? 'left' : 'right';
        if (hadBubble) play('hop', 680);
        else play('read', window.KanshanBook?.turnDuration ?? 980, 'turn');
        syncClock();
        break;
      }
      case 'page':
        if (reading && signature !== detail.signature) { endBreak(); setPage(detail); syncClock(); }
        break;
      case 'contents':
        contentsOpen = detail.open;
        if (contentsOpen) endBreak();
        syncClock();
        break;
    }
  });
  reduceMotion.addEventListener('change', () => { stopPreviewHop(); rest(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) endBreak();
    syncClock();
    rest();
  });
  let lastGreeting = -Infinity;
  function greet() {
    if (reading || performance.now() - lastGreeting < 4000) return;
    lastGreeting = performance.now();
    play('wave', 700);
  }
  source.addEventListener('pointerenter', greet);
  source.addEventListener('focus', greet);

  // A single pass across the face is ordinary pointing. Wait for two deliberate reversals.
  for (const handle of [source, button]) {
    let stroke = null, lastRub = -Infinity;
    handle.addEventListener('pointerleave', () => { stroke = null; });
    handle.addEventListener('pointermove', event => {
      if (event.buttons || event.pointerType === 'touch' || reduceMotion.matches || !panel.hidden || !bubble.hidden || pet.hasAttribute('data-resting')) {
        stroke = null;
        return;
      }
      const time = performance.now();
      if (time - lastRub < 2500) return;
      const face = handle.querySelector('.ks-pet-sprite').getBoundingClientRect();
      const physicalX = (event.clientX - face.left) / face.width;
      const x = petAppearance.mirrored ? 1 - physicalX : physicalX;
      const y = (event.clientY - face.top) / face.height;
      if (x < .32 || x > .76 || y < .17 || y > .50) { stroke = null; return; }
      if (!stroke || time - stroke.time > 700) stroke = { edge: x, direction: 0, turns: 0 };
      stroke.time = time;
      const delta = x - stroke.edge;
      if (stroke.direction && Math.sign(delta) === stroke.direction) stroke.edge = x;
      else if (Math.abs(delta) >= .13) {
        if (stroke.direction) stroke.turns++;
        stroke.direction = Math.sign(delta);
        stroke.edge = x;
        if (stroke.turns === 2) {
          lastRub = time;
          stroke = null;
          play('nuzzle', 1150);
        }
      }
    }, { passive: true });
  }

  const updateGaze = window.KanshanCharacter.attach({ source, pet, reduceMotion });
  roaming = window.KanshanReaderRun?.attach({pet, button, onChange: setResting});
  position = window.KanshanPosition.attach({
    source, pet, button, onMove: updateGaze,
    onDragStart(host) {
      if (host === pet) {
        endBreak();
        if (!panel.hidden) setPanel(false, false);
      }
    },
  });
  renderReminderPreference();
  document.addEventListener('ks:appearance', renderAppearance);
  renderAppearance();
  rest();
})();
