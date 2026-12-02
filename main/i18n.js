// Languages in the main process (N5): dialogs, Windows Hello, reader mode, import.
// Uses the same dictionaries as the UI (renderer/i18n/<language>.js); the UI reports the language
// in use, and it's saved for the next startup (Chromium's pages depend on it: --lang).
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const { writeJSON } = require('./data/store');

const DICTS = { 'pt-BR': require('../renderer/i18n/pt-BR.js'), es: require('../renderer/i18n/es.js') };
const SUPPORTED = ['en', 'pt-BR', 'es'];
let lang = 'en';

const file = () => path.join(app.getPath('userData'), 'language.json');
/** The saved language (before the app is ready), so Chromium opens in it right away. */
function startupLanguage() {
  try {
    const l = JSON.parse(fs.readFileSync(file(), 'utf8')).lang;
    if (SUPPORTED.includes(l)) lang = l;
  } catch { /* 1st startup: follows the system, the UI confirms later */
    const sys = String(app.getPreferredSystemLanguages?.()[0] || '').toLowerCase();
    lang = sys.startsWith('pt') ? 'pt-BR' : sys.startsWith('es') ? 'es' : 'en';
  }
  return lang;
}
function setLanguage(l) {
  if (!SUPPORTED.includes(l) || l === lang) return;
  lang = l;
  try { writeJSON(file(), { lang }); } catch { /* no disk: valid until closing */ }
}
function tl(s, vars) {
  let r = DICTS[lang]?.[s];
  if (typeof r !== 'string' || !r) r = s;
  if (vars) r = r.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return r;
}
const currentLanguage = () => lang;

module.exports = { startupLanguage, setLanguage, tl, currentLanguage };
