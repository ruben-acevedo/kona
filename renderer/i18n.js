'use strict';
// UI languages (N5). The English text is the key itself: tl('Close tab') returns the translation
// for the current language, or the English if missing. Variables in braces: tl('{n} Tabs', { n: 3 }).
// The dictionaries live in renderer/i18n/<language>.js (the same ones serve the main process).
// The UI's static HTML is translated here, keeping the original so a switch applies right away.

const LANGUAGES = [
  ['en', 'English'],
  ['pt-BR', 'Português (Brasil)'],
  ['es', 'Español'],
];
const LANG_KEY = 'kona:language'; // 'auto' (follows Windows) or one of the codes above

/** Closest supported code for a system language (pt-PT → pt-BR, es-MX → es; the rest → en). */
function matchLanguage(code) {
  const c = String(code || '').toLowerCase();
  if (c.startsWith('pt')) return 'pt-BR';
  if (c.startsWith('es')) return 'es';
  return 'en';
}

const i18n = {
  choice: 'auto', // what the person chose
  lang: 'en', // the language in use
  dict: {},
  system: new URLSearchParams(location.search).get('syslang') || navigator.language,
  load() {
    try { this.choice = localStorage.getItem(LANG_KEY) || 'auto'; } catch { this.choice = 'auto'; }
    this.apply();
  },
  apply() {
    this.lang = this.choice === 'auto' ? matchLanguage(this.system) : (LANGUAGES.some(([c]) => c === this.choice) ? this.choice : 'en');
    this.dict = (window.KONA_LOCALES && window.KONA_LOCALES[this.lang]) || {};
    document.documentElement.lang = this.lang;
  },
  /** Date and number formatting in the UI language. */
  get locale() { return this.lang === 'en' ? 'en-US' : this.lang; },
};
i18n.load();

/** Translated text. vars: { name: value } for the text's {keys}. */
function tl(s, vars) {
  let r = i18n.dict[s];
  if (typeof r !== 'string' || !r) r = s;
  if (vars) r = r.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return r;
}
/** Singular/plural: tln(3, '{n} Tab', '{n} Tabs'). */
function tln(n, one, many, vars) { return tl(n === 1 ? one : many, { n, ...vars }); }

/* ── UI static HTML ──
   Only the HTML that comes in index.html (read once, before any script draws anything): what the
   scripts draw already goes through tl(). That way a site's title is never "translated" by mistake. */
const I18N_ATTRS = ['title', 'placeholder', 'aria-label', 'alt'];
const i18nTexts = []; // [text node, original]
const i18nAttrs = []; // [elemento, atributo, original]
function collectStatic() {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!/[A-Za-z]/.test(n.nodeValue) || n.parentElement?.closest('script, style, [data-no-i18n]')) continue;
    i18nTexts.push([n, n.nodeValue]);
  }
  for (const el of document.body.querySelectorAll(I18N_ATTRS.map((a) => `[${a}]`).join(','))) {
    if (el.closest('[data-no-i18n]')) continue;
    for (const a of I18N_ATTRS) if (el.hasAttribute(a)) i18nAttrs.push([el, a, el.getAttribute(a)]);
  }
}
/** Applies the current language to the static HTML. */
function translateDom() {
  for (const [n, src] of i18nTexts) {
    const core = src.trim();
    const tr = tl(core);
    n.nodeValue = tr === core ? src : src.replace(core, tr);
  }
  for (const [el, a, src] of i18nAttrs) el.setAttribute(a, tl(src));
}
collectStatic();
translateDom();

/** Switches the language: saves the choice, translates the HTML and notifies whoever draws the UI. */
function setLanguage(choice) {
  i18n.choice = choice;
  try { localStorage.setItem(LANG_KEY, choice); } catch { /* no space */ }
  i18n.apply();
  translateDom();
  window.kona?.setLanguage?.(i18n.lang);
  if (typeof library !== 'undefined') library.changed('language');
}
window.kona?.setLanguage?.(i18n.lang); // the main process stays in the same language
