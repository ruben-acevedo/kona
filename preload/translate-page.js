// Runs in the page's isolated world (see main/features/translate.js): the site's scripts can't reach it.
// window.__konaTranslate: lang() — the language the page declares; collect() — the next pieces of text to
// translate, as HTML; apply(results) — puts the translations in place; restore() — the original, without reloading.
// A piece is a block of text with its links and bold inside, sent as HTML (the tags come back in the right
// place in the translated sentence). The original nodes go back in: links keep their address and listeners.
(() => {
  if (window.__konaTranslate) return;
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'CODE', 'PRE', 'KBD', 'SAMP', 'VAR', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION', 'SVG', 'MATH', 'CANVAS', 'IFRAME', 'OBJECT', 'VIDEO', 'AUDIO']);
  const INLINE = new Set(['A', 'ABBR', 'B', 'BDI', 'BDO', 'CITE', 'DFN', 'EM', 'I', 'LABEL', 'MARK', 'Q', 'S', 'SMALL', 'SPAN', 'STRONG', 'SUB', 'SUP', 'TIME', 'U', 'FONT', 'DEL', 'INS']);
  const ATTRS = ['title', 'alt', 'placeholder', 'aria-label'];
  const MAX_PIECES = 400; // per pass; the rest comes in the next pass
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const hasWords = (s) => /\p{L}/u.test(s);

  let on = false; // translated (also translates what the page adds later)
  let done = new WeakSet(); // elements already sent
  const saved = []; // [element, original child nodes] and [element, attribute, original value]
  let titleSaved = null;
  let pending = []; // pieces handed out by collect(), waiting for apply()
  let observer = null;

  const skip = (el) => SKIP.has(el.tagName) || el.isContentEditable || el.getAttribute('translate') === 'no' || el.classList.contains('notranslate');
  const directText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && hasWords(n.nodeValue));

  /** The block's content as HTML: text escaped, inline tags as <x id=n>, anything else as an empty <x id=n>. */
  function serialize(el, nodes) {
    let html = '';
    for (const n of el.childNodes) {
      if (n.nodeType === 3) html += esc(n.nodeValue);
      else if (n.nodeType === 1) {
        nodes.push(n);
        const id = nodes.length - 1;
        if (INLINE.has(n.tagName) && !skip(n)) { done.add(n); html += `<x id="${id}">${serialize(n, nodes)}</x>`; }
        else html += `<x id="${id}"></x>`;
      }
    }
    return html;
  }

  function walk(el, out) {
    if (out.length >= MAX_PIECES || skip(el)) return;
    if (!done.has(el) && directText(el)) {
      done.add(el);
      const nodes = [];
      const html = serialize(el, nodes);
      out.push({ kind: 'block', el, nodes, html });
      // the non-inline children (a list inside a paragraph, an image) have their own text
      for (const n of nodes) if (n.nodeType === 1 && !done.has(n)) walk(n, out);
      return;
    }
    for (const c of el.children) walk(c, out);
  }

  function collect() {
    const out = [];
    if (document.body) walk(document.body, out);
    for (const el of document.querySelectorAll(ATTRS.map((a) => `[${a}]`).join(','))) {
      if (out.length >= MAX_PIECES) break;
      if (skip(el) || el.closest('[translate="no"], .notranslate')) continue;
      for (const a of ATTRS) {
        const v = el.getAttribute(a);
        const key = `kona-tr-${a}`;
        if (v && hasWords(v) && !el.hasAttribute(`data-${key}`)) {
          el.setAttribute(`data-${key}`, ''); // marks it sent (the original lives in `saved`)
          out.push({ kind: 'attr', el, attr: a, html: esc(v) });
        }
      }
    }
    if (titleSaved === null && hasWords(document.title)) out.push({ kind: 'title', html: esc(document.title) });
    pending = out;
    return out.map((p) => p.html);
  }

  /** Rebuilds `el` from the translated HTML, reusing the original nodes. */
  function rebuild(el, tpl, nodes) {
    const kids = [];
    for (const n of tpl.childNodes) {
      if (n.nodeType === 3) kids.push(document.createTextNode(n.nodeValue));
      else if (n.nodeType === 1) {
        const orig = nodes[Number(n.getAttribute('id'))];
        if (!orig || kids.includes(orig)) { kids.push(document.createTextNode(n.textContent)); continue; }
        if (done.has(orig) && INLINE.has(orig.tagName) && orig.parentNode === el) {
          saved.push([orig, [...orig.childNodes]]);
          rebuild(orig, n, nodes);
        }
        kids.push(orig);
      }
    }
    // a placeholder the translation dropped (an image, a line break) goes back at the end
    for (const n of nodes) if (n.parentNode === el && !kids.includes(n)) kids.push(n);
    el.replaceChildren(...kids);
  }

  // Google moves the space before a tag to inside it, and adds one between a tag and punctuation:
  // "into a<x> small celebration</x> ." → "into a <x>small celebration</x>."
  const fixSpaces = (html) => html
    .replace(/<x id="(\d+)">(\s+)/g, '$2<x id="$1">')
    .replace(/(\s+)<\/x>/g, '</x>$1')
    .replace(/<\/x>\s+(?=[.,;:!?)\]»”])/g, '</x>')
    .replace(/([(\[«“])\s+<x/g, '$1<x');

  function apply(results) {
    const parse = (html) => { const t = document.createElement('template'); t.innerHTML = html; return t.content; };
    pending.forEach((p, i) => {
      const r = results[i];
      if (typeof r !== 'string') return;
      try {
        if (p.kind === 'block') {
          if (!p.el.isConnected) return;
          saved.push([p.el, [...p.el.childNodes]]);
          rebuild(p.el, parse(fixSpaces(r)), p.nodes);
        } else if (p.kind === 'attr') {
          saved.push([p.el, p.attr, p.el.getAttribute(p.attr)]);
          p.el.setAttribute(p.attr, parse(r).textContent);
        } else {
          titleSaved = document.title;
          document.title = parse(r).textContent;
        }
      } catch { /* a piece that no longer fits the page stays as it was */ }
    });
    pending = [];
    on = true;
    watch();
    return true;
  }

  // content the page adds while translated (infinite scroll, opened menus): asks main for another pass
  function watch() {
    if (observer) return;
    let timer = 0;
    observer = new MutationObserver((list) => {
      if (!on || !list.some((m) => [...m.addedNodes].some((n) => n.nodeType === 1 ? n.textContent && hasWords(n.textContent) : n.nodeType === 3 && hasWords(n.nodeValue)))) return;
      clearTimeout(timer);
      timer = setTimeout(() => console.log('__kona_translate_more__'), 700);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  function restore() {
    observer?.disconnect();
    observer = null;
    on = false;
    for (let i = saved.length - 1; i >= 0; i--) {
      const s = saved[i];
      try { if (s.length === 2) s[0].replaceChildren(...s[1]); else s[0].setAttribute(s[1], s[2]); } catch {}
    }
    for (const el of document.querySelectorAll(ATTRS.map((a) => `[data-kona-tr-${a}]`).join(','))) for (const a of ATTRS) el.removeAttribute(`data-kona-tr-${a}`);
    if (titleSaved !== null) document.title = titleSaved;
    saved.length = 0; titleSaved = null; pending = [];
    done = new WeakSet(); // everything can be sent again (another language)
    return true;
  }

  function lang() {
    const l = document.documentElement.getAttribute('lang') || document.querySelector('meta[http-equiv="content-language" i]')?.content || '';
    return l.trim().split(/[,\s]/)[0].toLowerCase();
  }

  window.__konaTranslate = { lang, collect, apply, restore, isOn: () => on };
})();
