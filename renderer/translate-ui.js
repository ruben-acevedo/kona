'use strict';
// Page translation in the UI (like Chrome's): the icon in the address bar when the page is in another
// language, the panel with the languages, "Always translate" and "Never translate this site", and the
// page menu item. The work happens in main/features/translate.js (Google Translate).

// Languages offered as the target (names come from Intl, in the UI's language)
const TRANSLATE_TARGETS = ['ar', 'de', 'en', 'es', 'fr', 'hi', 'id', 'it', 'ja', 'ko', 'nl', 'pl', 'pt', 'ru', 'sv', 'th', 'tr', 'uk', 'vi', 'zh-CN'];
const trWcId = (t) => { try { return t?.wv?.getWebContentsId() ?? -1; } catch { return -1; } };
const trHost = (t) => { try { return new URL(t.url).hostname; } catch { return ''; } };
const neverTranslated = (host) => !!siteChoice('translate', host, settings.translate?.never?.[host]);
const trBase = (code) => String(code || '').toLowerCase().split('-')[0];
/** The language's name in the UI's language ("inglês", "English"…); cap = with a capital letter. */
function langName(code, cap = false) {
  let n = code;
  try { n = new Intl.DisplayNames([i18n.locale], { type: 'language' }).of(code === 'zh-CN' ? 'zh-Hans' : code); } catch {}
  return cap ? n.charAt(0).toLocaleUpperCase(i18n.locale) + n.slice(1) : n;
}
/** Target: the one chosen in the panel, or the UI's language. */
function translateTarget() {
  const s = settings.translate?.target;
  return TRANSLATE_TARGETS.includes(s) ? s : trBase(i18n.lang) === 'pt' ? 'pt' : trBase(i18n.lang);
}
/** The page is in another language (it declares one, and not the target). */
const trForeign = (t) => !!(t?.tr?.lang && trBase(t.tr.lang) !== trBase(translateTarget()));

async function translateTab(t = active(), to = translateTarget()) {
  const id = trWcId(t);
  if (id < 0 || !t.tr?.web) return;
  t.tr = { ...t.tr, busy: true, active: false, to };
  render(); renderTranslatePop();
  const r = await api?.translate.run(id, t.tr.lang || 'auto', to);
  if (!t.tr) return; // navigated meanwhile
  t.tr.busy = false;
  t.tr.active = !!r?.ok;
  if (r?.ok) sfx.play('select');
  else if (r?.error === 'network') toast(tl('Couldn’t translate this page. Check your connection.'));
  render(); renderTranslatePop();
}
async function showOriginal(t = active()) {
  await api?.translate.restore(trWcId(t));
  if (t.tr) { t.tr.active = false; t.tr.busy = false; }
  sfx.play('close');
  render(); renderTranslatePop();
}

api?.on('translate:state', ({ id, lang, web, active: on }) => {
  const t = tabs.find((x) => trWcId(x) === id);
  if (!t) return;
  t.tr = { lang, web, active: on };
  // "Always translate <language>" (not on sites marked "Never translate")
  const tr = settings.translate || {};
  if (web && trForeign(t) && tr.always?.[trBase(lang)] && !neverTranslated(trHost(t))) translateTab(t);
  render();
});

/** The address bar's icon (called by app.js's render for the tab). */
function renderTranslateButton(t, el, isActive) {
  const b = $('.trbtn', el);
  b.hidden = !(isActive && t.tr?.web && (trForeign(t) || t.tr.active || t.tr.busy));
  if (!b.hidden && !b.firstChild) b.innerHTML = icon('translate');
  b.classList.toggle('on', !!t.tr?.active);
  b.classList.toggle('busy', !!t.tr?.busy);
  b.title = t.tr?.active ? tl('Translated — show options') : tl('Translate this page');
}

/* ───────────── Panel ───────────── */
function renderTranslatePop() {
  const pop = $('#translate-pop');
  if (!pop.classList.contains('show')) return;
  const t = active();
  const tr = t?.tr || {};
  const to = tr.to || translateTarget();
  const from = tr.lang ? langName(trBase(tr.lang), true) : tl('Detect language');
  const host = trHost(t).replace(/^www\./, '');
  const always = !!settings.translate?.always?.[trBase(tr.lang)];
  const never = neverTranslated(trHost(t));
  const options = TRANSLATE_TARGETS.map((c) => [c, langName(c, true)]).sort((a, b) => a[1].localeCompare(b[1], i18n.locale))
    .map(([c, n]) => `<option value="${c}"${c === to ? ' selected' : ''}>${escapeHtml(n)}</option>`).join('');
  pop.innerHTML = `
    <div class="tp-head"><span class="tp-ic">${icon('translate')}</span><b>${tr.active ? tl('Page translated') : tl('Translate this page?')}</b></div>
    <div class="tp-langs">
      <span class="tp-from">${escapeHtml(from)}</span><span class="tp-arrow">→</span>
      <select class="tp-to" aria-label="${tl('Translate to')}">${options}</select>
    </div>
    <div class="tp-actions">
      ${tr.active
        ? `<button class="tp-btn" data-act="original">${tl('Show original')}</button>`
        : `<button class="tp-btn primary" data-act="translate"${tr.busy ? ' disabled' : ''}>${tr.busy ? tl('Translating…') : tl('Translate')}</button>`}
    </div>
    <div class="pop-sep"></div>
    ${tr.lang ? `<button class="rp-row rp-auto" data-act="always" role="switch" aria-checked="${always}">
      <span class="rp-auto-text">${tl('Always translate {lang}', { lang: escapeHtml(langName(trBase(tr.lang))) })}</span><span class="sw${always ? ' on' : ''}"><span></span></span></button>` : ''}
    <button class="rp-row rp-auto" data-act="never" role="switch" aria-checked="${never}"${host ? '' : ' disabled'}>
      <span class="rp-auto-text">${tl('Never translate {host}', { host: escapeHtml(host) })}</span><span class="sw${never ? ' on' : ''}"><span></span></span></button>
    <p class="tp-note">${tl('The page’s text is sent to Google Translate.')}</p>`;
}
function openTranslatePop(anchor) {
  const pop = $('#translate-pop');
  pop.classList.add('show');
  renderTranslatePop();
  const r = anchor.getBoundingClientRect();
  pop.style.top = `${r.bottom + 10}px`;
  pop.style.left = `${Math.max(12, Math.min(innerWidth - pop.offsetWidth - 12, r.left + r.width / 2 - pop.offsetWidth / 2))}px`;
  sfx.play('open');
  $('.tp-btn', pop)?.focus();
}
function closeTranslatePop() {
  const pop = $('#translate-pop');
  if (!pop.classList.contains('show')) return false;
  pop.classList.remove('show');
  return true;
}
function toggleTranslatePop(anchor) { if (closeTranslatePop()) sfx.play('close'); else openTranslatePop(anchor); }

function setTranslate(patch) {
  settings.translate = { target: null, always: {}, never: {}, ...(settings.translate || {}), ...patch };
  saveSettings();
}
$('#translate-pop').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  const t = active();
  const tr = settings.translate || {};
  switch (b.dataset.act) {
    case 'translate': translateTab(t); break;
    case 'original': showOriginal(t); break;
    case 'always': {
      const always = { ...(tr.always || {}) }, k = trBase(t.tr?.lang);
      if (always[k]) delete always[k]; else always[k] = true;
      setTranslate({ always }); sfx.play('tick'); renderTranslatePop();
      if (always[k] && !t.tr?.active) translateTab(t);
      break;
    }
    case 'never': {
      const never = { ...(tr.never || {}) }, k = trHost(t);
      if (!keepPrivateChoice('translate', k, !neverTranslated(k))) {
        if (never[k]) delete never[k]; else never[k] = true;
        setTranslate({ never });
      }
      sfx.play('tick'); renderTranslatePop();
      break;
    }
  }
});
$('#translate-pop').addEventListener('change', (e) => {
  if (!e.target.matches('.tp-to')) return;
  setTranslate({ target: e.target.value });
  sfx.play('select');
  const t = active();
  if (t.tr?.active || t.tr?.busy) translateTab(t, e.target.value); // already translated: switches language
  else renderTranslatePop();
});
document.addEventListener('mousedown', (e) => { if (!e.target.closest('#translate-pop, .trbtn')) closeTranslatePop(); }, true);
api?.on('page:mousedown', () => closeTranslatePop());
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && closeTranslatePop()) { sfx.play('close'); e.stopPropagation(); } }, true);

/** Page menu item: "Translate to Português" or "Show original". */
function translateMenuItems(t) {
  if (!t?.tr?.web) return [];
  if (t.tr.active) return [{ label: tl('Show original'), run: () => showOriginal(t) }];
  return [{ label: tl('Translate to {lang}', { lang: langName(translateTarget()) }), run: () => translateTab(t) }];
}
