// The features that depend on the outside world, against the real services and sites (no fake servers):
// address bar answers (Wikipedia with its picture, the weather with and without a place, flights) and the
// price of real product pages, published or only written. Needs internet. Screenshots go to the temp folder (kona-real-*.png).
const os = require('os'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-real-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow, webContents } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log('R', ok ? 'PASS' : 'FAIL', name, detail === '' ? '' : `· ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`); };
const wins = () => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('index.html'));

app.whenReady().then(async () => {
  let w; while (!(w = wins()[0])) await sleep(50);
  await sleep(3000);
  const js = (c) => w.webContents.executeJavaScript(c);
  const shot = async (name) => { const img = await w.webContents.capturePage(); require('fs').writeFileSync(path.join(os.tmpdir(), `kona-real-${name}.png`), img.toPNG()); };
  const type = async (text) => {
    if (!w.isFocused()) { w.focus(); await sleep(300); } // another window came to the front: the list closed, and stays closed until the field is focused again
    await js("(() => { const i = document.querySelector('#tabs .active input'); i.blur(); i.focus(); return 0; })()"); await sleep(100); // it selects its text a frame after the focus
    for (const ch of text) { w.webContents.sendInputEvent({ type: 'char', keyCode: ch }); await sleep(30); }
  };
  const rows = () => js("[...document.querySelectorAll('#omnibox .om-row')].map((r) => r.className.replace('om-row', '').trim() + ': ' + r.textContent.replace(/\\s+/g, ' ').trim())");
  try {
    await js('settings.sounds = false; 0');
    // Wikipedia: the summary inside the list, with its picture loaded
    await type('albert einstein'); await sleep(2500);
    const wiki = await js(`(() => { const r = document.querySelector('#omnibox .om-wiki'); const img = r?.querySelector('.om-thumb img');
      return r ? { text: r.textContent.replace(/\\s+/g, ' ').trim().slice(0, 90), img: img ? img.complete && img.naturalWidth : 'none' } : null; })()`);
    check('Wikipedia summary inside the list', !!wiki && wiki.text.includes('Albert Einstein'), wiki);
    check('its picture loads', !!wiki && wiki.img > 0, wiki?.img);
    await shot('wiki');
    // any subject, in whichever edition has it (Fabio Akita is only in Portuguese), and by a redirect name
    for (const [q, want] of [['fabio akita', 'Fabio Akita'], ['akitaonrails', 'Fabio Akita'], ['machado de assis', 'Machado de Assis'], ['taylor swift', 'Taylor Swift']]) {
      await type(q); await sleep(2500);
      const t = await js("document.querySelector('#omnibox .om-wiki')?.textContent.replace(/\\s+/g, ' ').trim().slice(0, 80) || null");
      check(`Wikipedia: "${q}"`, !!t && t.includes(want), t);
    }
    // the weather for a place, and with no place (the computer's city)
    for (const q of ['weather honolulu', 'clima em São Paulo', 'weather', 'clima']) {
      await type(q); await sleep(2500);
      const r = await rows();
      check(`weather: "${q}"`, r.some((x) => x.startsWith('om-answer') && /°[CF]/.test(x)), r.slice(0, 3));
      if (q === 'weather') await shot('weather');
    }
    await type('ha 11'); await sleep(800);
    const fl = await rows();
    check('flight: "ha 11"', fl.some((x) => x.includes('Track flight HA 11')), fl.slice(0, 3));
    await js("document.querySelector('#tabs .active input').blur(); 0");
    // the price tag on real product pages: stores that publish the price (IKEA, Adafruit) and that only write it (Amazon, Newegg)
    const stores = {
      IKEA: ['https://www.ikea.com/us/en/p/billy-bookcase-black-oak-effect-40477340/', false, 'USD'],
      Adafruit: ['https://www.adafruit.com/product/4313', false, 'USD'],
      'amazon.com.br': ['https://www.amazon.com.br/dp/B09B8VGCR8', true, 'BRL'],
      'amazon.com': ['https://www.amazon.com/dp/B00004OCNS', true], // one offer only: with several at different prices, none is offered; the currency follows the place it's visited from
      Newegg: ['https://www.newegg.com/p/N82E16819113877', true, 'USD'],
      'an Amazon search': ['https://www.amazon.com.br/s?k=liquidificador', null],
      'an Adafruit category': ['https://www.adafruit.com/category/105', null],
      'an IKEA list': ['https://www.ikea.com/us/en/cat/bookcases-10382/', null],
    };
    // a store that doesn't answer, with the internet working: couldn't be checked, which isn't being offline
    const silent = await js("api.price.check('https://kona-no-such-store.example/lamp')");
    check('a store that doesn’t answer isn’t taken for being offline', silent === null, silent);
    const ids = await js(`Object.entries(${JSON.stringify(stores)}).map(([name, [url]]) => { const t = makeTab(url); ensureWebview(t); return [name, t.id]; })`);
    const read = () => js('tabs.map((t) => [t.id, t.loading, t.product || null])');
    for (let i = 0; i < 40 && (await read()).some(([id, loading, p]) => ids.some((x) => x[1] === id && (loading || (!p && stores[x[0]][1] !== null)))); i++) await sleep(1000);
    await sleep(1500);
    const products = new Map((await read()).map(([id, , p]) => [id, p]));
    for (const [name, id] of ids) {
      const [url, written, currency] = stores[name], p = products.get(id);
      if (written === null) { check(`${name}: nothing offered`, !p, p); continue; }
      check(`price on a real product page (${name}, ${written ? 'only written' : 'published'})`, p?.price > 0 && !!p.written === written && (!currency || p.currency === currency), p && [p.price, p.currency, p.title]);
      const again = p && await js(`api.price.check(${JSON.stringify(url)}, ${JSON.stringify(p.written)}, ${JSON.stringify(p.title)})`);
      check(`and the background check reads the same (${name})`, !!again && again.price === p.price && again.currency === p.currency && again.title === p.title, again && [again.price, again.currency, again.title]);
      if (!p) continue;
      await js(`activate(${id}); 0`); await sleep(1200);
      const page = webContents.fromId(await js('active().wv.getWebContentsId()'));
      for (const type of ['mouseDown', 'mouseUp']) page.sendInputEvent({ type, x: 300, y: 300, button: 'right', clickCount: 1 });
      await sleep(600);
      const track = await js("[...document.querySelectorAll('#ctx-menu.show .ctx-label')].map((e) => e.textContent).find((x) => x.startsWith('Track price'))");
      check(`and “Track price” in its right-click menu (${name})`, /\d/.test(track || ''), track);
      await js('closeMenu(); 0');
      await shot(`price-${name.replace(/\W+/g, '-')}`);
    }
  } catch (e) { check('script', false, e.stack); }
  const fail = results.filter((x) => !x).length;
  console.log(`R ${results.length - fail}/${results.length} passed`);
  app.exit(fail ? 1 : 0);
});
