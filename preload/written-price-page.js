'use strict';
// Injected by the price alerts (main/features/price-watch.js) in an isolated world: finds the price written on a product
// page of a store that publishes none. The same rules for every store, never one store's class names.
// - the open page (it has a layout): the largest price near the buy button;
// - `path`, a page fetched from `url` in the background (no layout): the price in the place where the open page had it.
// Returns { prices, title, path }: `prices` are the texts in that place, one unless there is a doubt; null: not a product page.
globalThis.__konaWrittenPrice = (doc, path, url = doc.location.href) => {
  const view = path ? null : doc.defaultView;
  const NUM = '(?:\\d{1,3}(?:[., ]\\d{3})+|\\d+)(?:[.,]\\d{1,2})?(?![.,]?\\d)';
  const PRICE = new RegExp(`(?<![\\p{L}\\d$€])(?:R\\$|US\\$|\\$|(?<!\\d[ \\t]?)€|BRL|USD|EUR)\\s*${NUM}(?!\\x03)|(?<![\\p{L}\\d.,$€])${NUM}\\s*(?:€|EUR\\b|BRL\\b|USD\\b)(?![ \\t]?\\d)`, 'giu');
  const SIGN = /[$€]|\b(?:BRL|USD|EUR)\b/i;
  const BUY = new RegExp(`^(?:${[
    '(?:quero )?(?:comprar|compre|compra|comprá)(?: (?:agora|já|ahora|ya|produto|producto))?(?: (?:com|con) .{1,20})?', 'buy(?: it)?(?: now)?(?: with .{1,20})?', 'pre-?order(?: now)?', 'acheter(?: maintenant)?', 'jetzt kaufen', 'kaufen', 'acquista(?: ora)?',
    '(?:adicionar|colocar|pôr|por|incluir|añadir|agregar|add|ajouter|aggiungi)(?: \\p{L}+)?(?: (?:ao|à|a|no|na|al|a la|to|to my|to your|au|my))(?: \\p{L}+)? (?:carrinho|sacola|cesta|cesto|carrito|carro|bolsa|cart|bag|basket|trolley|panier|carrello)(?: .{1,20})?',
    'inserisci nel carrello', 'in den (?:warenkorb|einkaufswagen)(?: .{1,20})?',
  ].join('|')})$`, 'iu');
  const NOT_BEFORE = new RegExp(`(?:${[
    '\\d\\s?x(?: de| of)?', '(?:parcelas?|cuotas?|payments?|installments?|mensualidades)(?: de| of)?', // one of several payments
    '(?:^|[\\s(])(?:de|era|was|antes|before|list|list price|valor antigo|regular|orig\\.?|original|prix conseillé|typical price|regular price|original price|reg\\.|msrp|rrp|uvp|pvpr?|statt|compare at|preço (?:original|anterior|sugerido|de lista)|precio (?:original|anterior|recomendado|de lista))', // the old price
    '(?:^|\\s)(?:save|savings?|you save|economi[zs][ea]|economia|spend|gaste|ahorr[aeo]s?|off|desconto|descuento|cashback|coupon|cup[oó][mn]|over|above|under|from|up to|até|desde|hasta|más de|mais de|mínimo)(?: de| of)?', // a discount, a threshold
  ].join('|')})\\s*:?\\s*$`, 'iu');
  const FEE = /(?:frete|shipping|delivery|entrega|env[ií]o|versand|livraison|garant[ií]a|warranty|protection|proteção|seguro|insurance|import (?:fees|charges)|applecare|taxas?|trade-in|gift (?:card|wrap)|(?:sub)?total)[^$€\n]{0,30}\n?$/iu;
  const NOT_AFTER = /^\s*(?:[(/]?\s*(?:\/|(?:por|per|cada|each|al mes|an? (?:week|month|unit|unidade|ounce|kg|m[eê]s|litro))(?!\p{L}))|x\s*\d|mensa|(?:bi)?(?:weekly|monthly))|^[^\S\n]*(?:off\b|cashback|back\b|more\b|shipping|delivery|(?:de )?(?:desconto|descuento|frete|env[ií]o|garant[ií]a|economia)(?!\s*gr[aá]tis)|(?:protection|warranty|savings?|coupon|credit)\b)/iu; // the second part only on the price's own line
  const ELSEWHERE = 'CAD|AUD|NZD|MXN|COP|CLP|ARS|UYU|SGD|HKD|TWD'; // the other currencies written with a "$"
  const FOREIGN = [new RegExp(`(?:${ELSEWHERE})\\s*$`), new RegExp(`^\\s*(?:${ELSEWHERE})\\b`)];

  const BLOCK = 'div, p, li, ul, ol, dl, dt, dd, tr, td, table, section, article, form, h1, h2, h3, h4, h5, h6, button, label, body';
  /**
   * An element's text, a tab between its pieces and a line between its boxes: "R$ 189" + "90" is 189,90, but "$44.99" + "10% off" doesn't run together.
   * A lone number of two digits that may or may not be the cents leaves a \x03 after the price: a doubt. `mark`: the piece to split at.
   */
  const textOf = (el, mark) => {
    const walk = doc.createTreeWalker(el, 5), parts = []; // elements and texts
    let open = false, box = null, last = null;
    for (let n = walk.currentNode; n; n = walk.nextNode()) {
      if (mark && open && !mark.contains(n)) { parts.push('\x02'); open = false; }
      if (n === mark) { parts.push('\x02'); open = true; }
      if (n.nodeType !== 3 || !n.data.trim() || /^(?:SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(n.parentElement.tagName)) continue;
      const own = n.parentElement.closest(BLOCK);
      parts.push(last && last === n.previousSibling ? '' : box && own !== box ? '\n' : '\t', n.data.replace(/[\s\u200b]+/g, ' ')); // "15" and "% off" may be two texts of one element
      box = own; last = n;
    }
    return parts.join('')
      .replace(/(\d) ?[\t\n] ?([.,]) ?[\t\n]? ?(?=\d)/g, '$1$2').replace(/(\d[.,]) ?[\t\n] ?(?=\d)/g, '$1')
      .replace(/([$€] ?[\t\n]? ?\d{1,3}(?:[.,]?\d{3})*) ?\t ?(?=\d\d ?(?:[\n\x02]|$))/g, '$1,')
      .replace(/([$€] ?[\t\n]? ?\d{1,3}(?:[.,]?\d{3})*) ?(?=[\t\n] ?\d\d ?(?:[\t\n\x02]|$))/g, '$1\x03').replace(/(\d) ?[\t\n] ?(\d\d) ?[\t\n]? ?(?=€)/g, '$1,$2')
      .trim();
  };
  const near = (el, up) => { const list = []; for (let n = el; n && n !== doc.body && list.length < up; n = n.parentElement) list.push(n); return list; };
  const shown = (el, faded = true) => {
    if (!view) return true;
    if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: faded })) return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && r.right + view.scrollX > 0 && r.bottom + view.scrollY > 0
      && !near(el, 5).some((n) => (n.clientWidth === 1 || n.clientHeight === 1) && view.getComputedStyle(n).overflow !== 'visible'); // only for screen readers
  };
  const here = new URL(url);
  const site = (host) => host.split('.').slice(/\.[a-z]{2,3}\.[a-z]{2}$/.test(host) ? -3 : -2).join('.');
  const linkTo = (a) => { try { return new URL(a.getAttribute('href'), here); } catch { return null; } };

  /* the buy buttons: with none, this isn't a product page */
  if (doc.querySelector('meta[property="og:type"][content="article"]') || [...doc.querySelectorAll('script[type="application/ld+json"]')].some((x) => /"@type"\s*:\s*"(?:\w*Article|BlogPosting)"/.test(x.textContent))) return null;
  const buttons = [...doc.querySelectorAll('button, input[type="submit"], input[type="button"], a, [role="button"]')].filter((b) => {
    const named = [b.value, b.getAttribute('aria-label'), b.title, b.childElementCount < 12 && textOf(b)];
    if (!named.some((s) => typeof s === 'string' && s.length < 60 && BUY.test(s.replace(/[\s\u200b]+/g, ' ').replace(PRICE, '').replace(/ (?:por|for)? *$/, '').trim()))) return false;
    const to = b.hasAttribute('href') && linkTo(b);
    return shown(b, false) && !b.closest('nav, footer') && !(to && /^http/.test(to.protocol) && site(to.hostname) !== site(here.hostname)); // an article's link to a store
  });
  if (!buttons.length) return null;
  const titles = [...doc.querySelectorAll('h1')].filter((h) => textOf(h) && shown(h));
  const title = titles.find((h) => doc.title.toLowerCase().includes(textOf(h).replace(/\s+/g, ' ').slice(0, 15).toLowerCase())) || titles[0]; // some pages have others ("Follow the author")

  /** One product among others (a list, "related products"): a box with a photo or a heading that opens another page, before reaching the title (or the buy button, with no title). */
  const opens = (a) => {
    const to = linkTo(a);
    return to && /^http/.test(to.protocol) && to.pathname !== here.pathname && !/\.(?:jpe?g|png|webp|avif|gif)$/i.test(to.pathname);
  };
  const inCard = (el) => {
    if (el.closest('a[href]') && opens(el.closest('a[href]'))) return true;
    if (!view) { // it can't tell the links of closed menus: only the plain case, an item of a list
      const item = el.closest('li, article');
      return !!item && !(title && item.contains(title)) && [...item.querySelectorAll('a[href]')].some((a) => a.querySelector('img, h2, h3, h4') && opens(a));
    }
    for (let n = el.parentElement; n && n !== doc.body; n = n.parentElement) {
      if (title && n.contains(title)) return false;
      if ([...n.querySelectorAll('a[href]')].some((a) => (a.querySelector('h2, h3, h4') || a.closest('h2, h3, h4') || [...a.querySelectorAll('img')].some((i) => i.clientHeight > 80 && i.clientWidth > 80)) && opens(a) && shown(a))) return true;
      if (!title && buttons.some((b) => n.contains(b))) return false;
    }
    return false;
  };
  const drawn = (n) => ['::before', '::after'].some((which) => { // a line drawn over the price
    const line = view.getComputedStyle(n, which);
    return line.content !== 'none' && line.position === 'absolute' && parseFloat(line.height) + parseFloat(line.borderTopWidth) <= 3 && parseFloat(line.width) > n.clientWidth * 0.6;
  });
  const struck = (el) => el.closest('s, del, strike') || el.querySelector('s, del, strike')
    || (view && ([...near(el, 4), ...el.querySelectorAll('*')].some((n) => view.getComputedStyle(n).textDecorationLine.includes('line-through')) || [...near(el, 2), ...el.querySelectorAll('*')].some(drawn)));
  /** Is it something else: a payment, a unit's price, shipping, a warranty, an old price, a price told in a sentence? */
  const other = (el) => near(el.parentElement, 3).some((box) => {
    const [before = '', , after = ''] = textOf(box, el).split('\x02');
    if (/^(?:P|LI|TD|LABEL)$/.test(box.tagName) && before.length + after.length > 80) return true;
    const fee = FEE.exec(before.slice(-60));
    return NOT_BEFORE.test(before.slice(-40)) || NOT_AFTER.test(after.slice(0, 40)) || (fee && !/free|gr[aá]tis/i.test(fee[0]));
  });

  /* every price on the page: the smallest element with the whole of it */
  const found = new Map();
  const walk = doc.createTreeWalker(doc.body, 4);
  for (let n = walk.nextNode(); n && found.size < 400; n = walk.nextNode()) {
    if (!SIGN.test(n.data) || /^(?:SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TEXTAREA|OPTION)$/.test(n.parentElement.tagName)) continue;
    let el = null, texts = [];
    for (const up of near(n.parentElement, 6)) {
      const text = textOf(up), got = text.length <= 200 && text.match(PRICE);
      if (el && text.length <= 80 && text.includes('\x03')) { el = null; break; }
      if (el && (!got || got.length !== texts.length || text.length > 80)) break;
      if (got && (!el || got[0].length > texts[0].length)) { el = up; texts = got; } // the cents may only be in a box around it
      if (text.length > 200) break;
    }
    if (el) found.set(el, texts);
  }
  const place = (el) => [...new Set(near(el, 8).flatMap((n) => [n.id && `#${n.id}`, ...[...n.classList].map((c) => `.${c}`)]).filter((s) => s && s.length < 80))].slice(0, 80);
  // how much of the place `to` each price shares; the names closest to the price say more than those of the boxes around it
  const ranked = (list, to) => {
    const weigh = (names) => names.reduce((sum, s) => sum + 1 / (to.indexOf(s) + 1), 0);
    return list.map((c) => {
      const mine = new Set(place(c.el)), extra = [...c.el.classList].filter((s) => !to.includes(`.${s}`)).length; // "price was" isn't quite "price"
      return { ...c, rank: weigh(to.filter((s) => mine.has(s))) / weigh(to) - extra * 0.04 };
    }).filter((c) => c.rank >= 0.8);
  };
  const tied = (list, by) => { const top = Math.max(...list.map((c) => c.rank)); return list.filter((c) => c.rank >= top * by); };
  const all = [...found].map(([el, texts]) => ({ el, texts }));
  let list = all.filter(({ el }) => shown(el) && !el.closest('nav, footer, button, [role="button"]') && !struck(el) && !inCard(el));
  /** The prices of an element that aren't something else ("R$ 200 or 10x of R$ 20"). */
  const fitting = ({ el }) => {
    const text = textOf(el);
    if (text.length >= 80 || other(el)) return [];
    return [...text.matchAll(PRICE)].filter((m) => {
      const before = text.slice(0, m.index), after = text.slice(m.index + m[0].length);
      return !NOT_BEFORE.test(before) && !FEE.test(before) && !NOT_AFTER.test(after) && !FOREIGN[0].test(before) && !FOREIGN[1].test(after);
    }).map((m) => m[0]);
  };
  if (view) {
    const middle = (el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
    const size = (el) => Math.max(0, ...[el, ...el.querySelectorAll('*')].filter((n) => [...n.childNodes].some((c) => c.nodeType === 3 && /\d/.test(c.data))).map((n) => parseFloat(view.getComputedStyle(n).fontSize)));
    const follows = (b) => { for (let n = b; n; n = n.parentElement) if (view.getComputedStyle(n).position === 'fixed') return true; return false; }; // a bar that stays on screen has no place of its own
    const at = buttons.map((b) => (follows(b) ? null : middle(b)));
    list = list.filter(({ el }) => at.some((y) => y === null || Math.abs(y - middle(el)) < 800)).map((c) => ({ ...c, rank: size(c.el) }));
    const largest = Math.max(...list.map((c) => c.rank));
    list = list.filter((c) => c.rank >= Math.max(14, largest / 2)); // small print is no doubt solved
  } else {
    const nth = /^nth (\d+) of (\d+)$/.exec(path.at(-1)); // several prices were in that same place: this one, if they're still as many
    list = ranked(nth ? all : list, path.filter((s) => !s.startsWith('nth ')));
    if (nth) { const same = tied(list, 0.97); list = same.length === Number(nth[2]) ? [same[nth[1] - 1]] : []; }
  }
  const best = tied(list.map((c) => ({ ...c, texts: fitting(c) })).filter((c) => c.texts.length), view ? 0.9 : 0.97);
  if (!best.length) return null;
  const headings = new Set(view && best.map((c) => { const box = near(c.el, 99).find((n) => buttons.some((b) => n.contains(b))); return box && !(title && box.contains(title)) && box.querySelector('h2, h3, h4')?.textContent.trim(); }).filter(Boolean));
  if (headings.size > 1) return null; // a list of products at the same price
  // a "$" is the dollar of the United States, unless the page says it's from another country that writes it the same way
  if (best.some((c) => /^\$/.test(c.texts[0])) && (/\.(?:ca|au|nz|mx|ar|cl|uy|sg|hk|tw|com\.co)$/.test(here.hostname) || /-(?:CA|AU|NZ|MX|AR|CL|UY|CO|SG|HK|TW)$/i.test(doc.documentElement.lang))) return null;
  const at = place(best[0].el);
  if (!at.length) return null; // nothing to find it by again: it could be tracked, but never checked
  const same = view ? tied(ranked(all, at), 0.97) : [];
  if (same.some((c) => c.texts[0].replace(/\s/g, '') !== best[0].texts[0].replace(/\s/g, ''))) at.push(`nth ${same.findIndex((c) => c.el === best[0].el) + 1} of ${same.length}`);
  return { prices: [...new Set(best.flatMap((c) => c.texts))].slice(0, 9), title: title ? textOf(title).replace(/\s+/g, ' ').slice(0, 200) : '', path: at };
};
