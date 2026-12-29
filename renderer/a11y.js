/* Accessibility (N20): focus in dialogs and keyboard on the tab strip.
   It lives in one place: windows keep opening/closing through the "show" class, and here
   that class is watched to move focus inside and give it back on close. */
(() => {
  const DIALOGS = '.sheet, .popover-pf, .panel-pop, #folder-pop, #ext-pop, #reader-pop, #pw-bubble, #af-bubble';
  // they appear on their own (without the user asking): they don't take focus from whoever is typing
  const PASSIVE = '#pw-bubble, #af-bubble, #media-pop';
  const FOCUSABLE = 'button, [href], input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])';

  const visible = (el) => el.checkVisibility({ checkVisibilityCSS: true });
  const focusables = (root) => $$(FOCUSABLE, root).filter((el) => !el.disabled && !el.closest('[hidden]') && visible(el));
  const isModal = (el) => el.classList.contains('sheet');

  // did the keyboard (and not the mouse) open the dialog? Only then do pop-overs get focus
  let keyboard = false;
  document.addEventListener('keydown', () => { keyboard = true; }, true);
  document.addEventListener('pointerdown', () => { keyboard = false; }, true);

  // last focused elements: whoever opened the dialog is the last one outside it
  const history = [];
  document.addEventListener('focusin', (e) => {
    history.push(e.target);
    if (history.length > 8) history.shift();
  });

  const open = []; // [{ el, opener }] in the order they opened
  const topModal = () => [...open].reverse().find((d) => isModal(d.el))?.el;

  /** First place for focus: [autofocus], a text field, the primary button or the first button. */
  function firstStop(el) {
    const list = focusables(el);
    return list.find((x) => x.hasAttribute('autofocus'))
      || list.find((x) => x.matches('input:not([type="checkbox"], [type="radio"], [type="range"]), textarea'))
      || list.find((x) => x.matches('.btn-primary'))
      || list[0];
  }

  function opened(el) {
    const opener = [...history].reverse().find((x) => x.isConnected && !el.contains(x)) || null;
    open.push({ el, opener });
    if (el.contains(document.activeElement)) return; // the code already put focus inside
    if (el.matches(PASSIVE) && !isModal(el)) return;
    if (!isModal(el) && !keyboard && el.id !== 'profile-pop') return; // the profiles menu takes focus from the mouse too
    // waits for the opener's code to finish (it may focus something specific right after);
    // setTimeout and not requestAnimationFrame: with the window covered, Windows pauses frames
    setTimeout(() => {
      if (!el.classList.contains('show') || el.contains(document.activeElement)) return;
      const target = firstStop(el);
      if (target) target.focus({ preventScroll: true });
      else if (isModal(el)) { el.tabIndex = -1; el.focus({ preventScroll: true }); }
    }, 20);
  }

  function closed(el) {
    const i = open.findIndex((d) => d.el === el);
    if (i < 0) return;
    const [{ opener }] = open.splice(i, 1);
    const a = document.activeElement;
    // only gives it back if focus was in the dialog (or got lost); clicking a page isn't undone
    if (a && a !== document.body && !el.contains(a)) return;
    if (opener?.isConnected && visible(opener)) opener.focus({ preventScroll: true });
  }

  for (const el of $$(DIALOGS)) {
    if (isModal(el)) el.setAttribute('aria-modal', 'true');
    let was = el.classList.contains('show');
    new MutationObserver(() => {
      const now = el.classList.contains('show');
      if (now === was) return;
      was = now;
      if (document.body.classList.contains('warming') && el.matches(WARMED)) return; // the warm-up's (app.js), not the user's: focus stays in the bar
      (now ? opened : closed)(el);
    }).observe(el, { attributes: true, attributeFilter: ['class'] });
  }

  // Tab doesn't leave a modal window
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || e.ctrlKey || e.altKey || e.metaKey) return;
    const modal = topModal();
    if (!modal) return;
    const list = focusables(modal);
    const a = document.activeElement;
    if (!list.length) { e.preventDefault(); modal.focus?.(); return; }
    const first = list[0], last = list[list.length - 1];
    if (!modal.contains(a)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    else if (e.shiftKey && a === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
  }, true);

  /* ───────────── Tab strip: arrows, Home/End, Enter, Delete ───────────── */
  const strip = $('#tabs');
  const tabEls = () => $$('#tabs .tab:not(.leaving)');
  const tabOf = (el) => tabs.find((t) => String(t.id) === el.dataset.id);

  /** Only one tab is in the Tab order (the focused or the active one); the others through the arrows. */
  function rove(target) {
    for (const el of tabEls()) el.tabIndex = el === target ? 0 : -1;
  }
  strip.addEventListener('focusin', (e) => { if (e.target.classList.contains('tab')) rove(e.target); });
  strip.addEventListener('focusout', (e) => {
    if (strip.contains(e.relatedTarget)) return;
    rove($('#tabs .tab.active:not(.leaving)'));
  });
  // new or closed tabs: keep exactly one in the Tab order
  new MutationObserver(() => {
    if (strip.contains(document.activeElement)) return;
    rove($('#tabs .tab.active:not(.leaving)'));
  }).observe(strip, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });

  strip.addEventListener('keydown', (e) => {
    const el = e.target;
    if (!el.classList?.contains('tab') || e.ctrlKey || e.altKey || e.metaKey) return;
    const list = tabEls(), i = list.indexOf(el);
    const t = tabOf(el);
    let to = null;
    if (e.key === 'ArrowRight') to = list[(i + 1) % list.length];
    else if (e.key === 'ArrowLeft') to = list[(i - 1 + list.length) % list.length];
    else if (e.key === 'Home') to = list[0];
    else if (e.key === 'End') to = list[list.length - 1];
    else if (e.key === 'Enter' || e.key === ' ') {
      if (!t) return;
      if (t.id !== activeId) { sfx.play('select'); activate(t.id); el.focus(); }
      else if (!APP_MODE) $('input', el).focus(); // the field already plays the sound when it gets focus
    } else if (e.key === 'Delete') {
      if (!t) return;
      const next = list[i + 1] || list[i - 1];
      closeTab(t.id);
      if (next?.isConnected) next.focus();
    } else return;
    e.preventDefault();
    to?.focus();
  });
})();

/* ───────────── Address bar: suggestions announced through the arrows ───────────── */
(() => {
  const list = $('#omnibox');
  function sync() {
    const input = omnibox.input;
    const shown = list.classList.contains('show');
    const rows = $$('.om-row', list);
    rows.forEach((row, i) => { row.id = `om-i${i}`; row.setAttribute('aria-selected', String(row.classList.contains('sel'))); });
    for (const el of $$('#tabs .addr input')) {
      if (el !== input || !shown) { el.setAttribute('aria-expanded', 'false'); el.removeAttribute('aria-activedescendant'); }
    }
    if (!input || !shown) return;
    input.setAttribute('aria-expanded', 'true');
    const sel = rows.find((r) => r.classList.contains('sel'));
    if (sel) input.setAttribute('aria-activedescendant', sel.id); else input.removeAttribute('aria-activedescendant');
  }
  new MutationObserver(sync).observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
})();

/* ───────────── Sidebar by keyboard ─────────────
   Alt+Z opens it on the first item. ↑/↓ move between items, Ctrl+↑/↓ jump 3, Home/End go to the ends,
   Enter/Space open, Delete closes the tab. In a subview (Favorites, History…) focus goes into it. */
(() => {
  const sbEl = $('#sidebar');
  const NAV = '.sb-item, .sb-tab, .sb-row, #sb-back, #sb-subaction, #sb-tools button, #rl-filter button, #sb-subfoot button, #sg button, .sb-search, #sb-profile, #sb-settings';
  // only the menu's current view (while switching, both are visible for a moment) + the footer (profile, settings);
  // without looking at opacity: when opening, the menu is still at the start of the animation
  const shown = (el) => el.checkVisibility({ checkVisibilityCSS: true }) && el.getBoundingClientRect().height > 0;
  const items = () => {
    const view = sbEl.classList.contains('sub-open') ? $('#sbv-sub') : $('#sbv-main');
    return $$(NAV, sbEl).filter((el) => (view.contains(el) || !el.closest('.sb-view')) && !el.disabled && !el.closest('[hidden]') && shown(el));
  };
  const go = (el) => {
    if (!el) return;
    if (!el.matches('button, input, select, textarea, a[href]') && !el.hasAttribute('tabindex')) el.tabIndex = -1;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest' });
  };
  /** Focus on the first item of the menu's visible view (when opening the menu and switching subviews). */
  window.sidebarFocusFirst = () => go(items()[0]);

  /* Selection cursor: a pill that slides (with a spring) to the keyboard-focused item, instead of
     the focus ring. Follows scrolling and subview switches; hides when focus leaves the menu. */
  const cursor = document.createElement('div');
  cursor.id = 'sb-cursor';
  cursor.setAttribute('aria-hidden', 'true');
  sbEl.prepend(cursor);
  let target = null;
  function place(el, animate = true) {
    target = el;
    if (!el || !el.isConnected) { cursor.classList.remove('on'); sbEl.classList.remove('kb-nav'); return; }
    // position from the layout (offsetTop…), not the on-screen rectangle: when the menu opens, the items are still
    // rising in the entrance animation, and the cursor would be born out of place
    let x = 0, y = 0;
    for (let n = el; n && n !== sbEl; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
    for (let n = el.parentElement; n && n !== sbEl; n = n.parentElement) { x -= n.scrollLeft; y -= n.scrollTop; }
    if (!animate || !cursor.classList.contains('on')) cursor.classList.add('instant');
    cursor.style.transform = `translate(${x}px, ${y}px)`;
    cursor.style.width = `${el.offsetWidth}px`;
    cursor.style.height = `${el.offsetHeight}px`;
    cursor.classList.add('on');
    sbEl.classList.add('kb-nav');
    if (cursor.classList.contains('instant')) requestAnimationFrame(() => requestAnimationFrame(() => cursor.classList.remove('instant')));
  }
  sbEl.addEventListener('focusin', (e) => {
    const el = e.target.closest?.(NAV);
    // keyboard only (the mouse has its own hover highlight)
    if (el && e.target.matches(':focus-visible')) {
      place(el);
      // when the menu opens the items are still coming in (animation): fixes the position once they settle
      setTimeout(() => { if (target === el) place(el); }, 460);
    } else place(null);
  });
  sbEl.addEventListener('focusout', (e) => { if (!e.relatedTarget || !sbEl.contains(e.relatedTarget)) requestAnimationFrame(() => { if (!sbEl.contains(document.activeElement)) place(null); }); });
  sbEl.addEventListener('scroll', () => { if (target) place(target, false); }, true);
  sbEl.addEventListener('pointerdown', () => place(null));
  // the subview slides in: the cursor follows the item until it settles
  sbEl.addEventListener('transitionend', (e) => { if (target && e.target.classList?.contains('sb-view')) place(target); });

  // The menu repaints on its own (a tab that finished loading, badges…): the focused item is
  // replaced by an identical new one. Focus goes back to the equivalent, instead of getting lost.
  const sig = (el) => el.id ? `#${el.id}` : ['data-set', 'data-tab', 'data-view', 'data-key', 'data-act', 'data-i']
    .map((a) => el.getAttribute(a)).filter((v) => v != null).join('|') + `|${el.className}`;
  let lastSig = null, lastIdx = -1;
  sbEl.addEventListener('focusin', (e) => {
    const el = e.target.closest?.(NAV);
    if (el) { lastSig = sig(el); lastIdx = items().indexOf(el); }
  });
  new MutationObserver(() => {
    if (!lastSig || !document.body.classList.contains('sidebar-open')) return;
    const a = document.activeElement;
    if (a && a !== document.body && a !== sbEl) return; // focus wasn't lost
    const list = items();
    go(list.find((el) => sig(el) === lastSig) || list[Math.min(lastIdx, list.length - 1)]);
  }).observe(sbEl, { childList: true, subtree: true });
  sbEl.addEventListener('focusout', (e) => { if (!sbEl.contains(e.relatedTarget) && e.relatedTarget) lastSig = null; });
  // nor is it lost after a click outside the menu, that stays open with the Style guide
  document.addEventListener('pointerdown', (e) => { if (!sbEl.contains(e.target)) lastSig = null; }, true);
  // after an Enter that switches the menu view (open/close a subview), focus isn't lost
  // (setTimeout and not requestAnimationFrame: with the window covered, Windows pauses frames)
  const keepFocus = () => setTimeout(() => {
    if (!document.body.classList.contains('sidebar-open')) return;
    const a = document.activeElement;
    if (a && a !== document.body && !sbEl.contains(a)) return; // Enter opened something outside the menu (profiles)
    if (!items().includes(document.activeElement) && !sbEl.querySelector('.sb-edit')) sidebarFocusFirst();
  }, 60);

  sbEl.addEventListener('keydown', (e) => {
    if (e.altKey || e.metaKey || e.target.classList.contains('sb-edit')) return;
    const list = items();
    const cur = e.target.closest?.(NAV);
    const i = list.indexOf(cur);
    const field = e.target.matches('input, textarea');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (field && e.key === 'ArrowUp') return; // in the search field, ↑ stays with the field
      const step = (e.ctrlKey ? 3 : 1) * (e.key === 'ArrowDown' ? 1 : -1);
      go(list[i < 0 ? 0 : Math.max(0, Math.min(list.length - 1, i + step))]);
    } else if ((e.key === 'Home' || e.key === 'End') && !field) {
      go(e.key === 'Home' ? list[0] : list[list.length - 1]);
    } else if ((e.key === 'Enter' || e.key === ' ') && cur && !field) {
      cur.click(); // items that are <div> (tabs, groups, rows) don't react to Enter on their own
      keepFocus();
    } else if (e.key === 'Delete' && cur?.matches('.sb-tab, .sb-row')) {
      const x = cur.querySelector('[data-act="close-tab"], [data-act="remove"], .sb-act');
      if (!x) return;
      const next = list[i + 1] || list[i - 1];
      x.click();
      setTimeout(() => (items().includes(next) ? go(next) : keepFocus()), 60);
    } else if (e.key === 'Escape') {
      keepFocus(); // Esc in a subview goes back to the main view (sidebar.js); focus goes along
      return;
    } else return;
    e.preventDefault();
    e.stopPropagation();
  });
})();

/* ───────────── Profiles menu and Settings by keyboard ─────────────
   Profiles: ↑/↓, Home/End. Settings: ↑/↓ on the sections, → or Enter goes into the section,
   ↑/↓ between its controls, ← back to the sections. */
(() => {
  const CONTROLS = 'button, input:not([type="hidden"]), select, textarea, a[href]';
  const usable = (root, sel) => $$(sel, root).filter((el) => !el.disabled && !el.closest('[hidden]') && el.checkVisibility({ checkVisibilityCSS: true }));
  const go = (el) => { el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: 'nearest' }); };
  /** The item an ↑/↓/Home/End key leads to; null for other keys. */
  const target = (list, cur, key) => {
    const i = list.indexOf(cur);
    if (key === 'ArrowDown') return list[Math.min(list.length - 1, i + 1)];
    if (key === 'ArrowUp') return list[Math.max(0, i - 1)];
    if (key === 'Home') return list[0];
    if (key === 'End') return list[list.length - 1];
    return null;
  };

  $('#profile-pop').addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const to = target(usable($('#profile-pop'), 'button'), e.target, e.key);
    if (!to) return;
    e.preventDefault();
    go(to);
  });

  $('#settings').addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const el = e.target, k = e.key;
    const main = $('#st-main');
    const text = el.matches('textarea, input:not([type="checkbox"], [type="radio"], [type="range"])');
    if (el.matches('.st-nav-item')) {
      const to = target($$('.st-nav-item'), el, k);
      // the nav is sticky: focus without scrolling, so the smooth scroll to the section isn't cancelled
      if (to) { to.focus({ preventScroll: true }); settingsPage.scrollTo(to.dataset.go); }
      else if (k === 'ArrowRight' || k === 'Enter') { settingsPage.scrollTo(el.dataset.go); usable($(`#st-${el.dataset.go}`), CONTROLS)[0]?.focus({ preventScroll: true }); }
      else return;
    } else if (main.contains(el)) {
      if (text && (k === 'Home' || k === 'End' || k === 'ArrowLeft' || k === 'ArrowRight')) return;
      const to = target(usable(main, CONTROLS), el, k);
      const side = k === 'ArrowLeft' ? el.previousElementSibling : k === 'ArrowRight' ? el.nextElementSibling : null;
      if (to) go(to); // on a list, the arrows move on instead of changing its value
      else if (side && el.closest('.seg')) go(side);
      else if (k === 'ArrowLeft') go($(`.st-nav-item[data-go="${el.closest('.st-sec').id.slice(3)}"]`));
      else if (k === 'Enter' && el.matches('select')) el.showPicker();
      else return;
    } else return;
    e.preventDefault();
  });

  /** Focus on the current section (when Settings is opened). */
  window.settingsFocus = (section) => setTimeout(() => {
    if (active()?.url !== SETTINGS) return;
    ($(`.st-nav-item[data-go="${section}"]`) || $('.st-nav-item.on') || $('.st-nav-item'))?.focus({ preventScroll: true });
  }, 30);
})();
