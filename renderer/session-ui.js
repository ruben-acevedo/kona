'use strict';
// Session recovery (N6), in the UI:
// - at startup after a crash: the "Kona didn't close properly · Restore tabs" bar
//   (with "Restore tabs" on, restores directly);
// - reopened window (or UI reloaded after crashing): its tabs come back;
// - a tab whose page crashed: a notice in place of the page, with "Reload";
// - a page that stopped responding: "Wait" or "Close page".

const restoreBar = { open: false, data: null };

/** Saved tabs → this window. A window with only the empty new tab is replaced; otherwise, the tabs go at the end. */
function openRecoveredTabs(snap) {
  const list = (snap?.tabs || []).filter((x) => x?.url);
  if (!list.length || library.isPrivate()) return;
  const own = tabs.filter((t) => !t.pinned);
  const fresh = own.length === 1 && own[0].url === START && !own[0].wv;
  if (fresh) { library.openSnapshot({ tabs: list, active: snap.active || 0 }); return; }
  const first = tabs.length;
  for (const s of list) makeTab(s.url, { title: s.title, lastSeen: s.lastSeen });
  activate(tabs[Math.min(first + (snap.active || 0), tabs.length - 1)].id);
  prewarmTabs();
}

async function restoreSession() {
  const data = restoreBar.data;
  closeRestoreBar();
  if (!data) return;
  const [mine] = data.windows;
  // the primary window: a group already came back on its own (it's saved), and with "Restore tabs" the
  // ungrouped tabs too; otherwise they come in here
  const own = mine?.primary && (!mine.partition || mine.partition === PROFILES.currentProfile().partition); // O7: only the profile's own; sessionRestore reopens any other in its own window
  if (own && mine.set === 'default' && settings.startup !== 'restore') openRecoveredTabs(mine);
  await api?.sessionRestore();
  sfx.play('select');
}

function closeRestoreBar() {
  if (!restoreBar.open) return;
  restoreBar.open = false;
  document.body.classList.remove('infobar-on');
  if (typeof checkDefault === 'function') setTimeout(checkDefault, 400);
}

function showRestoreBar() {
  restoreBar.open = true;
  $('#ib-text').textContent = tl('Kona didn’t close properly.');
  $('#ib-yes').textContent = tl('Restore tabs');
  document.body.classList.add('infobar-on');
}
$('#ib-yes').addEventListener('click', () => { if (restoreBar.open) restoreSession(); });
$('#ib-close').addEventListener('click', () => {
  if (!restoreBar.open) return;
  sfx.play('close');
  restoreBar.data = null;
  api?.sessionDismiss();
  closeRestoreBar();
});

// Startup: only the 1st window asks (the others are reopened by the main process), never an app's: it doesn't keep tabs
(async () => {
  if (APP_MODE || !library.primary || params.get('role') === 'secondary') return;
  const r = await api?.sessionRecovery?.();
  if (!r?.crashed || !r.windows?.length) return;
  restoreBar.data = r;
  if (settings.startup === 'restore') restoreSession();
  else showRestoreBar();
})();

// Window reopened after a crash, or UI reloaded: the tabs it had
api?.on('session:restore-tabs', (snap) => {
  // the primary in a group: the group already came back through the saved session
  if (library.primary && snap?.set && snap.set !== 'default') return;
  openRecoveredTabs(snap);
});

/* ───────────── Crashed tab ───────────── */
const tabByWcId = (id) => tabs.find((t) => { try { return t.wv?.getWebContentsId() === id; } catch { return false; } });
function paintCrash() {
  const a = active();
  $('#crash-pane').hidden = !a?.crashed;
}
api?.on('tab:crashed', ({ id }) => {
  const t = tabByWcId(id);
  if (!t) return;
  t.crashed = true;
  t.loading = false;
  render();
  paintCrash();
});
$('#crash-reload').addEventListener('click', () => {
  const t = active();
  if (!t?.crashed) return;
  t.crashed = false;
  paintCrash();
  // the page's process ended: the tab is reborn at the same address
  t.wv?.remove();
  t.wv = null;
  ensureWebview(t);
  render();
});
library.onChange((what) => { if (what === 'tabs') paintCrash(); });

/* ───────────── Page that stopped responding ───────────── */
let hungTab = null;
api?.on('tab:responsive', async ({ id, ok }) => {
  const t = tabByWcId(id);
  if (!t) return;
  if (ok) {
    // responding again: the notice goes away on its own
    if (hungTab === t && $('#ask-sheet').classList.contains('show')) answerAsk(false);
    return;
  }
  if (hungTab) return;
  hungTab = t;
  activate(t.id);
  const close = await ask({
    title: tl('The page isn’t responding'),
    text: tl('You can wait for {host} to respond or close the page.', { host: hostOf(t.url) }),
    ok: tl('Close page'),
    cancel: tl('Wait'),
    danger: true,
  });
  hungTab = null;
  if (!close || !tabs.includes(t)) return;
  try { await api?.tabKill(t.wv.getWebContentsId()); } catch { /* already closed */ }
  closeTab(t.id, { force: true });
});

hydrateIcons($('#crash-pane'));
