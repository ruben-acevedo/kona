// Page-side doubles. The renderer uses the same API surface exposed by Kona's preload.
const fixture = {
  messages: new Map(), calls: [],
  emit(channel, data) { for (const fn of this.messages.get(channel) || []) fn(data); },
};
const defaults = {
  extList: [], suggest: [], sitesList: [], otherWindows: [], otherTabs: [], importSources: [],
  'apps.list': [], 'print.printers': [], 'pw.list': { entries: [], never: [], encryption: true },
  'af.list': { addresses: [], cards: [], encryption: true }, appInfo: { version: 'test' },
  sessionRecovery: { crashed: false }, 'apps.check': {}, profileUse: true, mediaList: [],
  defaultStatus: { isDefault: true }, dlExists: [], siteInfo: {}, safeStatus: {},
  'hide.start': true, 'hide.apply': 1, 'hide.undo': '#banner', 'price.detect': { price: 199.9, currency: 'BRL', title: 'Fixture blender' }, 'price.check': { price: 149.9, currency: 'BRL' }, 'price.notify': true,
  smartWiki: { title: 'Albert Einstein', description: 'physicist', extract: 'Theoretical physicist.', thumb: '', url: 'https://en.wikipedia.org/wiki/Albert_Einstein' },
  smartWeather: { place: 'Lisboa', region: 'Lisboa', country: 'Portugal', temp: 22, feels: 20, code: 0, wind: 11, high: 24, low: 16, unit: 'C', day: true },
};
function apiGroup(prefix = '') {
  return new Proxy({}, { get(_target, prop) {
    if (['apps', 'pw', 'af', 'print', 'reader', 'notes', 'hide', 'price'].includes(prop)) return apiGroup(prop + '.');
    if (prop === 'on') return (key, fn) => {
      if (!fixture.messages.has(key)) fixture.messages.set(key, []);
      fixture.messages.get(key).push(fn);
    };
    return async (...args) => {
      const key = prefix + prop;
      fixture.calls.push([key, ...args]);
      return defaults[key];
    };
  } });
}
window.kona = apiGroup();
localStorage.setItem('kona:profiles', JSON.stringify({current:'default',list:[{id:'default',name:'Personal',partition:'persist:kona'}]}));
let nextWebId = 0;
const createElement = document.createElement.bind(document);
document.createElement = function(tag, options) {
  const el = createElement(tag, options);
  if (tag === 'webview') {
    const id = ++nextWebId;
    Object.assign(el, {
      getWebContentsId: () => id, getURL: () => el.getAttribute('src'),
      getTitle: () => 'Fixture page', loadURL: async url => el.setAttribute('src', url),
      canGoBack: () => false, canGoForward: () => false, setZoomFactor() {}, setAudioMuted() {},
      getZoomFactor: () => 1, isAudioMuted: () => false, executeJavaScript: async () => null,
      findInPage() {}, stopFindInPage() {}, reload() {}, stop() {}, goBack() {}, goForward() {}, openDevTools() {}, print() {},
    });
  }
  return el;
};
// Bulk driver for panels: activates every control under root (twice, since panels re-render) and reports uncaught errors.
window.__errors = [];
addEventListener('error', e => window.__errors.push(String(e.message) + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno));
addEventListener('unhandledrejection', e => window.__errors.push(String(e.reason)));
// Only what a person could use: not hidden, not display:none, not behind a closed sheet (pointer-events: none).
const reachable = el => { if (el.closest('[hidden]')) return false; const c = getComputedStyle(el); return c.display !== 'none' && c.visibility !== 'hidden' && c.pointerEvents !== 'none'; };
window.sweep = (root = document.body, passes = 2, force = false) => {
  let n = 0;
  const key = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  for (let pass = 0; pass < passes; pass++) {
    for (const el of [...root.querySelectorAll('button, [data-act], [role=button], [role^=menuitem], [role=tab], summary, input, select, textarea, li, .row, .item')]) {
      if (force && tabs.length > 40) library.openSnapshot(null); // controls of the toolbar open a tab each: hundreds of them made every click slower
      if (!el.isConnected || el.disabled || (!force && !reachable(el))) continue;
      try {
        if (el.matches('input[type=file]')) continue;
        if (el.matches('input[type=checkbox], input[type=radio], input[type=range]')) el.click();
        else if (el.matches('input, textarea')) {
          el.focus(); el.value = pass ? '' : 'x'; el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true })); key(el, 'ArrowDown'); key(el, 'Enter'); key(el, 'Escape'); el.blur();
        } else if (el.tagName === 'SELECT') {
          el.selectedIndex = Math.min(pass + 1, el.options.length - 1); el.dispatchEvent(new Event('change', { bubbles: true }));
        } else el.click();
        for (const type of ['contextmenu', 'dblclick', 'mouseenter', 'mouseover', 'mousemove', 'mouseleave', 'focus', 'blur']) el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 8, clientY: 8 }));
        const dt = new DataTransfer(); dt.setData('text/plain', 'https://dragged.test');
        for (const type of ['dragstart', 'dragenter', 'dragover', 'drop', 'dragend', 'dragleave']) el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: 8, clientY: 8 }));
        n++;
      } catch (e) { window.__errors.push((el.id || el.className || el.tagName) + ': ' + e.message); }
      key(document, 'Escape');
    }
  }
  return n;
};
