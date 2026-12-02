// Page preload for the password manager (runs in an isolated world: the site's scripts can't
// reach this code nor ipcRenderer). Reports when a sign-in field gets focus, fills when
// the person picks an account in the UI and notices a sign-in being submitted, to offer saving it.
// Never asks for passwords: only receives them from the main process after the person picks the account.
const { ipcRenderer } = require('electron');

if (/^https?:$/.test(location.protocol)) {
  const USER_HINT = /user|login|email|e-mail|account|conta|identifier|usuario|usuário|nome|phone|tel/i;
  const isVisible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const passwordFields = (root) => [...(root || document).querySelectorAll('input[type=password]')].filter((el) => !el.disabled && isVisible(el));
  const isUserField = (el) => el instanceof HTMLInputElement && ['text', 'email', 'tel', ''].includes(el.type)
    && (/username|email/.test(el.autocomplete) || el.type === 'email' || USER_HINT.test(`${el.name} ${el.id} ${el.placeholder} ${el.getAttribute('aria-label') || ''}`));
  const scopeOf = (el) => el.form || el.closest('[role=dialog], [role=form], main, section') || document;
  /** A form's username field: the last text/email field before the password. */
  function userFieldFor(pw) {
    const scope = scopeOf(pw);
    const inputs = [...scope.querySelectorAll('input')].filter((el) => !el.disabled && isVisible(el));
    const i = inputs.indexOf(pw);
    const before = (i >= 0 ? inputs.slice(0, i) : inputs).reverse();
    return before.find(isUserField) || before.find((el) => ['text', 'email', 'tel'].includes(el.type)) || null;
  }
  const isSignup = (el) => {
    const scope = scopeOf(el);
    return el.autocomplete === 'new-password' || passwordFields(scope).length >= 2
      || /sign ?up|register|create (an |your )?account|criar conta|cadastr/i.test(scope.textContent?.slice(0, 2000) || '');
  };

  /* focus: the UI shows the saved accounts (and the password generator on sign-ups) */
  let blurTimer = null;
  let lastField = null;
  // right after filling, Kona gives focus back to the page: that return doesn't reopen the list
  let quietUntil = 0;
  document.addEventListener('focusin', (e) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement)) return;
    if (Date.now() < quietUntil) return;
    const isPw = el.type === 'password';
    if (!isPw && !(isUserField(el) && (passwordFields(scopeOf(el)).length || passwordFields().length))) return;
    clearTimeout(blurTimer);
    lastField = el;
    const r = el.getBoundingClientRect();
    ipcRenderer.send('pw:focus', {
      fieldType: isPw ? 'password' : 'username',
      newPassword: isPw && isSignup(el),
      rect: { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) },
    });
  }, true);
  document.addEventListener('focusout', () => { clearTimeout(blurTimer); blurTimer = setTimeout(() => ipcRenderer.send('pw:blur'), 200); }, true);

  /* filling: native value + events, so sites with React/Vue notice */
  const setValue = (el, v) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  ipcRenderer.on('pw:fill', (_e, { username, password, generated }) => {
    quietUntil = Date.now() + 1000;
    const anchor = lastField && lastField.isConnected ? lastField : passwordFields()[0];
    if (!anchor) return;
    const scope = scopeOf(anchor);
    const pws = passwordFields(scope);
    if (generated) {
      // new password: in the focused field and the confirmation one
      for (const pw of pws.length ? pws : [anchor]) if (pw === anchor || !pw.value) setValue(pw, password);
      return;
    }
    const pw = anchor.type === 'password' ? anchor : pws[0];
    const user = anchor.type === 'password' ? userFieldFor(anchor) : anchor;
    if (user && username) setValue(user, username);
    if (pw && password) setValue(pw, password);
  });

  /* sign-in submission: password filled + (Enter | button | submit) */
  let sentAt = 0;
  function capture(from) {
    const scope = from ? scopeOf(from) : document;
    const pws = passwordFields(scope).filter((el) => el.value);
    if (pws.length) {
      if (Date.now() - sentAt < 800) return;
      sentAt = Date.now();
      // sign-up/password change: the new one is the last one filled
      const pw = pws.length >= 2 ? pws[pws.length - 1] : pws[0];
      const user = userFieldFor(pws[0]);
      ipcRenderer.send('pw:submit', { username: user?.value || '', password: pw.value });
      return;
    }
    // first step of two-screen sign-ins (e.g. Google): only the username
    const u = from && (isUserField(from) ? from : [...scope.querySelectorAll('input')].find((el) => isUserField(el) && el.value && isVisible(el)));
    if (u?.value) ipcRenderer.send('pw:username', u.value);
  }
  document.addEventListener('submit', (e) => capture(e.target), true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement && (e.target.type === 'password' || isUserField(e.target))) capture(e.target);
  }, true);
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('button, input[type=submit], [role=button]');
    if (!b) return;
    const near = b.form || scopeOf(b);
    if (passwordFields(near).some((el) => el.value) || (near !== document && [...near.querySelectorAll('input')].some((el) => isUserField(el) && el.value))) capture(b.form ? b.form.querySelector('input') : near.querySelector?.('input'));
  }, true);
}
