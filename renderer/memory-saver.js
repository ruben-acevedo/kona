/* Memory saver (O1), like Chrome's: tabs idle for a while are suspended. The page leaves
   memory (the webview is closed), the back/forward history is kept in the main process
   (tab:stash) and, when the tab is clicked, it is reborn in the same place (ensureWebview + t.restore).
   Never suspends: the current tab, a tab playing sound, sharing the screen, with camera/microphone allowed,
   from a site with notifications allowed, with a filled-in form, or from a site in "always keep active".
   The same tick closes old tabs ("Close tabs"), with the saver on or off. */
const SAVER_MODES = { // idle minutes until suspending
  moderate: 120, // and before that only if Windows is almost out of memory
  balanced: 60,
  maximum: 15,
};
const AUTO_CLOSE = { day: 1440, week: 10080, month: 43200 }; // idle minutes until closing (settings.autoCloseTabs)
const LOW_MEMORY = 0.12; // free memory below this: suspends the longest-idle ones before the deadline
const LOW_MEMORY_MIN = 5; // ...but never a tab used less than 5 min ago

/** "Inactive to save memory · 120 MB freed" (the suspended tab's tooltip). */
function suspendedNote(t) {
  const mb = Math.round((t.suspended?.kb || 0) / 1024);
  return mb > 0 ? tl('Inactive to save memory · {mb} MB freed', { mb }) : tl('Inactive to save memory');
}

const saver = (() => {
  const started = Date.now();
  // tests shorten the deadlines: minutes become this many milliseconds
  const unit = () => settings.memorySaverTestMs || 60000;
  const idleOf = (t) => Date.now() - (t.lastSeen || started);
  const idleHere = (t) => Math.min(idleOf(t), Date.now() - t.created); // a restored tab brings its age, but its page has just loaded
  const hostIn = (t, list) => { const h = hostOf(t.url); return !!h && list.some((x) => h === x || h.endsWith(`.${x}`)); };
  const sharing = (t) => typeof share !== 'undefined' && [...share.active.values()].some((a) => a.wcId === t.wv?.getWebContentsId?.());

  // a form with something typed and not submitted (or text being edited): the tab stays alive
  const DIRTY = `(() => {
    const changed = (e) => e.type === 'checkbox' || e.type === 'radio' ? e.checked !== e.defaultChecked
      : e.tagName === 'SELECT' ? [...e.options].some((o) => o.selected !== o.defaultSelected)
      : e.type !== 'hidden' && e.value !== e.defaultValue;
    return [...document.querySelectorAll('input, textarea, select')].some(changed) || !!document.activeElement?.isContentEditable;
  })()`;
  const dirty = (wv) => Promise.race([wv.executeJavaScript(DIRTY).catch(() => true), new Promise((r) => setTimeout(() => r(true), 1500))]);

  /** The person may be using it now, or asked to keep it. */
  const inUse = (t) => t === active() || t.loading || t.audible || sharing(t) || hostIn(t, keepActiveList());

  /** Can it suspend now (without asking the main process)? */
  function candidate(t) {
    return t.wv && !t.suspended && !inUse(t) && !isInternal(t.url) && /^https?:/.test(t.url);
  }

  async function suspend(t) {
    const wv = t.wv;
    const id = wv.getWebContentsId();
    const info = await api?.tabSuspendInfo?.(id, t.partition);
    if (!info || info.keep) { t.keepAlive = info?.keep || 'unknown'; return false; }
    if (await dirty(wv)) return false;
    const token = await api.tabStash(id);
    if (!token) return false;
    // changed midway (the person went back to the tab, it started playing sound…): give up
    if (t.wv !== wv || !candidate(t)) { api.tabStashDrop(token); return false; }
    discardParked(t);
    wv.remove();
    Object.assign(t, { wv: null, restore: token, loading: false, suspended: { kb: info.kb, at: Date.now() } });
    render();
    if (typeof renderSidebar === 'function') renderSidebar();
    return true;
  }

  /** Can it close on its own? The active tab never closes, so the window always keeps one. */
  const closable = (t) => idleOf(t) / unit() >= (AUTO_CLOSE[settings.autoCloseTabs] ?? Infinity) && !t.pinned && !inUse(t);
  async function closeOld() {
    if (library.isPrivate()) return;
    for (const t of tabs.filter(closable)) {
      const wv = t.wv || t.parked?.wv;
      if (wv) {
        const info = await api?.tabSuspendInfo?.(wv.getWebContentsId(), t.partition);
        if (info?.keep === 'media' || await dirty(wv)) continue; // 'media': camera or microphone
      }
      if (tabs.includes(t) && closable(t)) closeTab(t.id, { silent: true }); // the person may have opened it meanwhile
    }
  }

  let busy = false;
  let lowMem = false;
  async function tick() {
    const a = active();
    if (a) a.lastSeen = Date.now();
    if (busy || APP_MODE) return;
    busy = true;
    try {
      await closeOld();
      if (!settings.memorySaver) return;
      const limit = SAVER_MODES[settings.memorySaverMode] ?? SAVER_MODES.balanced;
      const list = tabs.filter(candidate).sort((x, y) => idleHere(y) - idleHere(x)); // the longest-idle first
      for (const t of list) {
        const idle = idleHere(t) / unit();
        if (idle >= limit) await suspend(t);
        else if (lowMem && idle >= LOW_MEMORY_MIN) { await suspend(t); break; } // low memory: one at a time
      }
    } finally { busy = false; }
  }
  async function checkMemory() {
    const m = await api?.sysMemory?.().catch(() => null);
    lowMem = !!m && m.total > 0 && m.free / m.total < LOW_MEMORY;
  }

  // the tab that stops being the current one starts counting from now
  let lastActive = null;
  const watch = () => {
    const a = active();
    if (a !== lastActive) { if (lastActive) lastActive.lastSeen = Date.now(); if (a) a.lastSeen = Date.now(); lastActive = a; }
    // a tab that just appeared (opened in the background, coming from another window): counts from here
    for (const t of tabs) if (!t.lastSeen) t.lastSeen = Date.now();
  };
  setInterval(watch, 1000);
  let timer = null;
  const schedule = () => {
    clearInterval(timer);
    // every 30 s (in tests, every shortened "minute")
    timer = setInterval(() => { checkMemory().finally(tick); }, Math.min(30000, unit()));
  };
  schedule();
  return { tick, suspend, schedule, candidate };
})();
