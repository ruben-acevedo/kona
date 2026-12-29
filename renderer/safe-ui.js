/* Scam and malware protection (O2): the main process cancels the navigation to a site on the
   lists and reports it; here the warning shows over the tab (like Chrome's red screen), with
   "Back to safety" and, discreetly, "Open anyway". Download from a malware address: a notice. */
const SAFE_TEXT = {
  phishing: {
    title: /*i18n*/'Deceptive site ahead',
    text: /*i18n*/'Attackers on {host} may try to trick you into doing something dangerous, like revealing your passwords, phone number or card details.',
  },
  malware: {
    title: /*i18n*/'Dangerous site ahead',
    text: /*i18n*/'{host} may try to install harmful programs on your computer that steal or delete your information.',
  },
};

function paintSafe() {
  const b = active()?.blocked;
  const pane = $('#safe-pane');
  const was = !pane.hidden;
  pane.hidden = !b;
  if (!b) return;
  const s = SAFE_TEXT[b.threat] || SAFE_TEXT.phishing;
  pane.classList.toggle('malware', b.threat === 'malware');
  $('#safe-title').textContent = tl(s.title);
  $('#safe-text').textContent = tl(s.text, { host: hostOf(b.url) || b.url });
  $('#safe-url').textContent = b.url;
  if (!was) requestAnimationFrame(() => $('#safe-back').focus({ preventScroll: true }));
}

api?.on('safe:blocked', ({ wcId, url, threat }) => {
  const t = tabByWcId(wcId);
  if (!t) return;
  t.blocked = { url, threat };
  t.loading = false;
  render();
  if (t === active()) sfx.play('open');
});

$('#safe-back').addEventListener('click', () => {
  const t = active();
  if (!t?.blocked) return;
  const { url } = t.blocked;
  t.blocked = null;
  // the tab already had a page before (the dangerous site never opened): it stays on it; otherwise, the start page
  let cur = '';
  try { cur = t.wv?.getURL() || ''; } catch { /* no page yet */ }
  if (!/^https?:/.test(cur) || cur === url) {
    discardParked(t);
    t.wv?.remove();
    Object.assign(t, { wv: null, url: START, title: tl('New Tab'), favicon: null, canBack: false, canFwd: false, loading: false });
  } else {
    // the bar shows again the page that is still open (not the dangerous address that was requested)
    t.url = cur;
    try { t.title = t.wv.getTitle() || hostOf(cur); } catch { t.title = hostOf(cur); }
    if (typeof guidePage !== 'undefined') guidePage(t, { moved: true }); // the Style guide read nothing under the warning
    if (typeof detectPrice === 'function') detectPrice(t); // forgotten when the dangerous address was asked for
  }
  sfx.play('close');
  render();
});

$('#safe-go').addEventListener('click', async () => {
  const t = active();
  if (!t?.blocked || !t.wv) return;
  const { url } = t.blocked;
  if (!(await api?.safeAllow(t.wv.getWebContentsId(), url))) return;
  t.blocked = null;
  render();
  navigate(t, url);
});

api?.on('safe:download-blocked', ({ name, threat }) => {
  sfx.play('close');
  toast(threat === 'malware'
    ? tl('Download blocked: “{name}” comes from a site known to spread malware', { name })
    : tl('Download blocked: “{name}” comes from a deceptive site', { name }));
});
