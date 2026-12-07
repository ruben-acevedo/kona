// Survey of ad blocking on real sites that carry ads of every kind (banners, sticky bars, video, "recommended"
// widgets, sponsored results and listings, promoted posts, anti-adblock walls, download-site decoys).
// Each site is opened twice in the same tab: with blocking (what is left) and without (what there was to
// block: the proof that the site has ads). Needs internet; the tab is muted.
//   KONA_SURVEY=1-10   which sites of the list (1-based, inclusive); default: all
//   KONA_SURVEY_KEEP=1 keeps the profile of the previous run (the built engine, the sites' cookies)
// Results in %TEMP%/kona-adsurvey-out: results.jsonl (one line per site), <n>-<site>-{on,off}-{top,mid}.jpg
// and sheet-<n>.jpg (two sites each: without | with, top of the page and further down).
// What counts as an ad here is judged apart from the filter lists (ad servers' names, the usual markup of ad
// slots, "Advertisement" labels in several languages): the lists are what is being tested.
const os = require('os'); const path = require('path'); const fs = require('fs');
const DATA = path.join(os.tmpdir(), 'kona-adsurvey');
const OUT = path.join(os.tmpdir(), 'kona-adsurvey-out');
if (!process.env.KONA_SURVEY_KEEP) fs.rmSync(DATA, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
process.env.KONA_USER_DATA = DATA;

// an address, or [address, what to click once it has loaded] (a video site's first video)
const SITES = [
  // 1–50
  'https://www.marca.com/', 'https://www.vagalume.com.br/legiao-urbana/tempo-perdido.html', 'https://www.letras.mus.br/legiao-urbana/',
  'https://g1.globo.com/', 'https://www.terra.com.br/', 'https://www.r7.com/', 'https://www.metropoles.com/', 'https://www.tecmundo.com.br/',
  'https://www.cifraclub.com.br/legiao-urbana/tempo-perdido/', 'https://www.climatempo.com.br/previsao-do-tempo/cidade/558/saopaulo-sp',
  'https://www.tudogostoso.com.br/receita/23-bolo-de-cenoura.html', 'https://www.lance.com.br/', 'https://www.adorocinema.com/',
  'https://lista.mercadolivre.com.br/fone-de-ouvido-bluetooth', 'https://as.com/', 'https://elpais.com/', 'https://www.infobae.com/',
  'https://www.dailymail.co.uk/home/index.html', 'https://nypost.com/', 'https://www.foxnews.com/', 'https://edition.cnn.com/', 'https://www.forbes.com/',
  'https://www.businessinsider.com/', 'https://www.independent.co.uk/', 'https://timesofindia.indiatimes.com/', 'https://www.bild.de/',
  'https://www.repubblica.it/', 'https://www.theguardian.com/international', 'https://www.msn.com/', 'https://weather.com/', 'https://www.accuweather.com/',
  'https://www.speedtest.net/', 'https://www.w3schools.com/html/', 'https://www.geeksforgeeks.org/quick-sort/', 'https://www.thesaurus.com/browse/happy',
  'https://www.wikihow.com/Tie-a-Tie', 'https://www.imdb.com/title/tt0111161/', 'https://starwars.fandom.com/wiki/Luke_Skywalker', 'https://screenrant.com/',
  'https://www.ign.com/', 'https://genius.com/Queen-bohemian-rhapsody-lyrics', 'https://www.reddit.com/r/popular/', 'https://www.amazon.com/s?k=wireless+headphones',
  'https://stackoverflow.com/questions/11227809/why-is-processing-a-sorted-array-faster-than-processing-an-unsorted-array', 'https://www.bing.com/search?q=car+insurance+quotes', ['https://www.dailymotion.com/', 'a[href*="/video/"]'],
  ['https://www.twitch.tv/directory/all', 'a[data-a-target="preview-card-image-link"]'], 'https://www.crazygames.com/', 'https://sourceforge.net/projects/sevenzip/', 'https://www.goal.com/br',
  // 51–100
  'https://www.ig.com.br/', 'https://www.correiobraziliense.com.br/', 'https://www.cnnbrasil.com.br/', 'https://www.techtudo.com.br/', 'https://olhardigital.com.br/',
  'https://canaltech.com.br/', 'https://tecnoblog.net/', 'https://www.dicio.com.br/casa/', 'https://www.todamateria.com.br/', 'https://www.tuasaude.com/',
  'https://www.torcedores.com/', 'https://www.sapo.pt/', 'https://www.elmundo.es/', 'https://www.mundodeportivo.com/', 'https://www.20minutos.es/',
  'https://www.clarin.com/', 'https://www.ole.com.ar/', 'https://www.eluniversal.com.mx/', 'https://www.xataka.com/', 'https://www.filmaffinity.com/es/main.html',
  'https://www.bbc.com/', 'https://www.usatoday.com/', 'https://www.mirror.co.uk/', 'https://www.newsweek.com/', 'https://www.ndtv.com/',
  'https://www.tmz.com/', 'https://www.cnet.com/', 'https://www.techradar.com/', 'https://gizmodo.com/', 'https://www.espn.com/',
  'https://www.merriam-webster.com/dictionary/test', 'https://www.britannica.com/animal/cat', 'https://www.healthline.com/', 'https://www.tutorialspoint.com/python/index.htm',
  'https://www.calculator.net/bmi-calculator.html', 'https://www.timeanddate.com/worldclock/', 'https://www.azlyrics.com/lyrics/queen/bohemianrhapsody.html',
  'https://www.urbandictionary.com/define.php?term=yeet', 'https://www.rottentomatoes.com/', 'https://www.gamespot.com/', 'https://www.pcgamer.com/', 'https://poki.com/',
  'https://en.softonic.com/', 'https://www.wunderground.com/', 'https://myanimelist.net/topanime.php', 'https://www.ultimate-guitar.com/explore',
  'https://duckduckgo.com/?q=car+insurance+quotes', 'https://www.dexerto.com/', 'https://www.gsmarena.com/', 'https://www.allmusic.com/',
];
const [FROM, TO] = (process.env.KONA_SURVEY || `1-${SITES.length}`).split('-').map(Number);

// ad servers, by name (requests and frames)
const AD_HOST = /(^|\.)(doubleclick\.net|googlesyndication\.com|googleadservices\.com|googletagservices\.com|amazon-adsystem\.com|adnxs\.com|adsrvr\.org|criteo\.(com|net)|taboola\.com|outbrain\.com|teads\.tv|smartadserver\.com|rubiconproject\.com|pubmatic\.com|openx\.net|casalemedia\.com|adform\.net|yieldmo\.com|sharethrough\.com|3lift\.com|media\.net|mgid\.com|revcontent\.com|zergnet\.com|seedtag\.com|flashtalking\.com|sascdn\.com|moatads\.com|innovid\.com|springserve\.com|connatix\.com|primis\.tech|vidazoo\.com|aniview\.com|adsafeprotected\.com|imasdk\.googleapis\.com|2mdn\.net|advertising\.com|bidswitch\.net|indexww\.com|lijit\.com|gumgum\.com|kargo\.com|richaudience\.com|adition\.com|yieldlab\.net|plista\.com|exoclick\.com|popads\.net|propellerads\.com|adsterra\.com|juicyads\.com|html-load\.com|content-loader\.com)$/;

/** Runs in the page (a world of its own: a page that hooks its DOM functions can't lie here). */
function measure(adHostSource) {
  const AD = new RegExp(adHostSource);
  // the document and every open shadow tree (portals and feeds made of web components keep their ads there)
  const roots = [document];
  for (let i = 0; i < roots.length; i++) for (const e of roots[i].querySelectorAll('*')) if (e.shadowRoot) roots.push(e.shadowRoot);
  const all = (sel) => roots.flatMap((r) => [...r.querySelectorAll(sel)]);
  const box = (e, w = 50, h = 30) => {
    const r = e.getBoundingClientRect();
    if (r.width < w || r.height < h) return null;
    const s = getComputedStyle(e);
    return s.display === 'none' || s.visibility !== 'visible' || +s.opacity === 0 ? null : r;
  };
  const host = (u) => { try { return new URL(u, location.href).hostname; } catch { return ''; } };
  const name = (e, r) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id.slice(0, 28)}` : ''}${typeof e.className === 'string' && e.className.trim() ? `.${e.className.trim().split(/\s+/).slice(0, 2).join('.').slice(0, 36)}` : ''} ${Math.round(r.width)}x${Math.round(r.height)}`;
  // frames that show an ad: from an ad server, or named the way ad frames are
  const frames = []; const adElements = [];
  const walk = (list, top) => {
    for (const f of list) {
      const r = box(f); const h = host(f.getAttribute('src') || '');
      if (r && (AD.test(h) || /google_ads_iframe|aswift_|adsbygoogle|\bad[-_]?(frame|iframe|unit|slot)|advertis|sponsor|taboola|outbrain|teads/i.test(`${f.id} ${f.name} ${f.title} ${f.className}`))) { frames.push(`${name(f, r)} ${h}`); adElements.push(top || f); }
      try { if (f.contentDocument) walk(f.contentDocument.querySelectorAll('iframe'), top || f); } catch { /* another origin */ }
    }
  };
  walk(all('iframe'));
  // the usual markup of ad slots: the outermost visible ones, and whether something shows inside
  const SLOT = '[id^="div-gpt-ad"],[id*="gpt-ad" i],[class*="gpt-ad" i],[id^="google_ads_iframe"],ins.adsbygoogle,[data-google-query-id],[id^="taboola-"],[class*="trc_related"],.OUTBRAIN,[class*="ob-widget"],'
    + '[data-ad-unit],[data-ad-slot],[data-adunit],[data-ad-client],[class*="ad-slot" i],[class*="adslot" i],[class*="ad-container" i],[class*="adcontainer" i],[class*="ad-wrapper" i],[class*="adwrapper" i],'
    + '[class*="ad-unit" i],[class*="adunit" i],[class*="advert" i],[id*="advert" i],[class*="publicidad" i],[id*="publicidad" i],[id^="ad-"],[id^="ad_"],[id^="ads-"],[id^="ads_"],[class^="ad-"],[class^="ads-"],'
    + '[class*=" ad-"],[class*=" ads-"],[class~="ad"],[class~="ads"],[class~="adv"],[id="ad"],[id="ads"],[aria-label*="advert" i],[aria-label*="anúncio" i],[aria-label*="publicidad" i],[class*="sponsor" i],'
    + '[id*="sponsor" i],[class*="banner-ad" i],[class*="ad-banner" i],[class*="dfp" i],[id*="dfp" i],[class*="patrocin" i],[class*="promoted" i]';
  const slots = [];
  const NAMED = /(^|[^a-z0-9])(ad|ads|adv|advert\w*|adslot|adunit|adcontainer|adwrapper|adsbygoogle|dfp|gpt|taboola|outbrain|trc_related\w*|sponsor\w*|patrocin\w*|publicidad\w*|promoted)([^a-z0-9]|$)/i;
  const isSlot = (e) => e.matches('[data-ad-unit],[data-ad-slot],[data-adunit],[data-ad-client],[data-google-query-id],[aria-label]') || NAMED.test(`${e.id} ${typeof e.className === 'string' ? e.className : ''}`.replace(/([a-z])([A-Z])/g, '$1 $2'));
  for (const e of all(SLOT)) {
    if (!isSlot(e) || [...(function* up() { for (let a = e.parentElement; a; a = a.parentElement) yield a; }())].some((a) => a.matches(SLOT) && isSlot(a))) continue;
    const r = box(e);
    if (!r || r.width < 100 || r.height < 40) continue;
    const inside = [...e.querySelectorAll('iframe, img, video, canvas, svg')].find((x) => box(x, 40, 30));
    if (inside) adElements.push(e);
    const text = (e.innerText || '').trim().replace(/\s+/g, ' ');
    slots.push(`${name(e, r)} @${Math.round(r.top + scrollY)} ${inside ? `FILLED:${inside.tagName.toLowerCase()}` : text.length > 25 ? `TEXT:"${text.slice(0, 50)}"` : 'empty'}`);
  }
  // labels left beside an ad
  const LABEL = /^\s*(ad|ads|advertisement|advertising|publicidad|publicidade|anuncio|anúncio|anúncios|propaganda|werbung|anzeige|publicité|pubblicità|sponsored|sponsorizzato|patrocinado|patrocinada|promoted|promovido|continua (após|depois d)a publicidade|continúa después de la publicidad|advertisement - scroll to continue|story continues below( advertisement)?)\s*$/i;
  const labels = []; let videoAds = 0; const walls = [];
  const vw = innerWidth; const vh = innerHeight;
  for (const e of all('*')) {
    if (!e.isConnected || e === document.documentElement || e === document.body) continue;
    if (e.childElementCount === 0 && e.textContent.length < 60 && LABEL.test(e.textContent)) { const r = e.getBoundingClientRect(); if (r.width > 0 && r.height > 0 && getComputedStyle(e).visibility === 'visible') labels.push(e.textContent.trim().slice(0, 30)); }
    if (typeof e.className === 'string' && /jw-flag-ads|vjs-ad-playing|ima-ad-container|ad-playing|ad-showing|video-ad|videoAd|preroll/i.test(e.className) && box(e)) videoAds++;
    const s = getComputedStyle(e);
    if (s.position === 'fixed' && s.display !== 'none' && s.visibility === 'visible') { const r = e.getBoundingClientRect(); if (r.width * r.height > vw * vh * 0.2) walls.push(`${name(e, r)} "${(e.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 70)}"`); }
  }
  // what holds each ad: its ancestors, while they aren't much bigger than it
  const sig = (e) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${typeof e.className === 'string' && e.className.trim() ? `.${e.className.trim().split(/\s+/).slice(0, 3).join('.')}` : ''}`.slice(0, 90);
  const holders = new Set();
  for (const f of adElements) {
    const fr = f.getBoundingClientRect(); holders.add(sig(f));
    for (let a = f.parentElement, i = 0; a && a !== document.body && i < 8; i++, a = a.parentElement) {
      const r = a.getBoundingClientRect();
      if (r.height > fr.height * 2 + 200 || r.width * r.height > fr.width * fr.height * 4 + 150000) break;
      holders.add(sig(a));
    }
  }
  // boxes that take room and show nothing (no text beyond a title, no picture, frame or control): the outermost ones
  const MEDIA = 'img, picture, video, canvas, svg, iframe, object, embed, input, select, textarea, button';
  const shown = new Map();
  const content = (e) => { // → [characters of text shown, shows a picture?]
    const s = getComputedStyle(e);
    if (s.display === 'none') return [0, false];
    const seen = s.visibility === 'visible';
    let chars = 0; let pics = seen && s.backgroundImage !== 'none';
    if (seen && e.matches(MEDIA)) { const r = e.getBoundingClientRect(); if (r.width >= 8 && r.height >= 8) pics = true; }
    for (const n of e.shadowRoot ? [...e.childNodes, ...e.shadowRoot.childNodes] : e.childNodes) {
      if (n.nodeType === 3) { if (seen) chars += n.nodeValue.trim().length; } else if (n.nodeType === 1 && !/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(n.nodeName)) { const c = content(n); chars += c[0]; pics ||= c[1]; }
    }
    shown.set(e, [chars, pics]);
    return [chars, pics];
  };
  if (document.body) content(document.body);
  const isBlank = (e) => { const c = shown.get(e); if (!c || c[0] > 40 || c[1]) return null; const r = e.getBoundingClientRect(); return r.width >= 120 && r.height >= 50 ? r : null; };
  const blank = [];
  for (const [e] of shown) {
    const r = isBlank(e);
    if (!r || e === document.body || (e.parentElement && e.parentElement !== document.body && isBlank(e.parentElement))) continue;
    blank.push(`${sig(e)} | ${Math.round(r.width)}x${Math.round(r.height)} @${Math.round(r.top + scrollY)} "${(e.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`);
  }
  const text = document.body ? document.body.innerText : '';
  const nag = text.match(/.{0,50}(ad[\s-]?block|adblocker|bloqueador de (an[uú]ncios|publicidad|propaganda)|desactiva\w* (tu|el|su) bloqueador|desativ\w* (o|seu) bloqueador|disable your ad|turn off your ad|whitelist (us|this site|our site)|allow ads|werbeblocker|bloqueur de pub).{0,60}/i);
  return { title: document.title.slice(0, 60), text: text.length, height: document.documentElement.scrollHeight, frames, slots: slots.slice(0, 30), slotCount: slots.length, holders: [...holders].slice(0, 150), blank: blank.slice(0, 60), labels: labels.slice(0, 20), videoAds, walls: walls.slice(0, 4),
    nag: nag ? nag[0].replace(/\s+/g, ' ') : '', broken: [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.offsetHeight > 20 && i.currentSrc).length };
}

/** Runs in every frame: clicks "accept" on a cookie wall, so the site shows what an ordinary visitor sees. */
function consent() {
  const YES = /^(accept|agree|allow|i agree|i accept|ok|okay|got it|yes|aceitar|aceito|concordo|concordar|prosseguir|entendi|aceptar|acepto|de acuerdo|estoy de acuerdo|alle akzeptieren|akzeptieren|zustimmen|einverstanden|ich stimme zu|accetta|accetto|tout accepter|j'accepte|accepter|autoriser|consent|continue|continuar|fechar|permitir)(?![a-zà-ú])/i;
  const NO = /necess|essential|required|only|apenas|solo |sólo|nur |rifiuta|reject|rechaz|recus|settings|configur|preferenc|manage|gerenciar|options|opções|opciones|einstellungen|more|mais|más|sem aceitar|sin aceptar|without|subscri|suscri|assin|abbon|login|sign|purchase|pay|abo\b/i;
  const cmp = /consent|cmp|privacy|sp_message|sourcepoint|trustarc|cookie|didomi|onetrust|quantcast/i.test(location.href) && (window.top !== window || /^consent\./.test(location.hostname));
  const AROUND = '[id*="cookie" i],[class*="cookie" i],[id*="consent" i],[class*="consent" i],[id*="gdpr" i],[class*="gdpr" i],[id*="lgpd" i],[class*="lgpd" i],[id*="privacy" i],[class*="privacy" i],[id*="didomi" i],[id*="onetrust" i],'
    + '[class*="cmp" i],[id*="cmp" i],[id*="sp_message" i],[class*="message-container"],[aria-label*="cookie" i],[aria-label*="consent" i],[class*="fc-consent"],[class*="qc-cmp"],[id*="usercentrics" i]';
  const roots = [document];
  for (let i = 0; i < roots.length; i++) for (const e of roots[i].querySelectorAll('*')) if (e.shadowRoot) roots.push(e.shadowRoot);
  for (const root of roots) {
    for (const b of root.querySelectorAll('button, [role="button"], input[type="button"], input[type="submit"], a[class*="btn" i], a[class*="button" i]')) {
      const t = (b.innerText || b.value || '').trim().replace(/\s+/g, ' ');
      if (t.length < 40 && YES.test(t) && !NO.test(t) && b.offsetHeight > 0 && (cmp || b.closest(AROUND))) { b.click(); return t; }
    }
  }
  return '';
}

require('../../main/main.js');
const { app, BrowserWindow, webContents } = require('electron');
const { FiltersEngine, Request } = require('@ghostery/adblocker');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wins = () => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('index.html'));
app.on('web-contents-created', (_e, wc) => { if (wc.getType() === 'webview') wc.setAudioMuted(true); });
const TYPES = { Script: 'script', Image: 'image', Stylesheet: 'stylesheet', XHR: 'xhr', Fetch: 'xhr', Media: 'media', Font: 'font', WebSocket: 'websocket', Ping: 'ping' };

app.whenReady().then(async () => {
  const deadline = setTimeout(() => { console.log('S timed out'); app.exit(1); }, (TO - FROM + 1) * 80000 + 240000);
  try {
    let w; while (!(w = wins()[0])) await sleep(50);
    const js = (c) => w.webContents.executeJavaScript(c);
    await sleep(2000);
    await js('settings.sounds = false; 0');
    const bin = path.join(DATA, 'adblock', 'engine.bin');
    const t0 = Date.now(); while (!fs.existsSync(`${bin}.key`) && Date.now() - t0 < 200000) await sleep(500);
    await sleep(1500);
    // the same engine, to say what the lists would block in a visit made without blocking
    const lists = FiltersEngine.deserialize(new Uint8Array(fs.readFileSync(bin)));
    lists.updateEnv(new Map([['ext_ublock', true], ['env_chromium', true], ['cap_user_stylesheet', true]]));
    const made = lists.getFilters();
    console.log(`S engine: ${made.networkFilters.length} network + ${made.cosmeticFilters.length} cosmetic filters; system languages ${app.getPreferredSystemLanguages()}`);

    await js("navigate(active(), 'about:blank'); 0"); await sleep(1200);
    const id = await js('active().id');
    const tab = webContents.getAllWebContents().find((x) => x.getType() === 'webview');
    const go = (url) => js(`navigate(tabs.find((t) => t.id === ${JSON.stringify(id)}), ${JSON.stringify(url)}); 0`);
    // tabs a page opened by itself: counted and closed
    const tidy = () => js(`(() => { const extra = tabs.filter((t) => t.id !== ${JSON.stringify(id)}); for (const t of extra) closeTab(t.id, { force: true }); return extra.length; })()`);
    const dbg = tab.debugger; dbg.attach('1.3');
    let cur = null;
    dbg.on('message', (_e, m, p) => {
      if (!cur) return;
      if (m === 'Network.requestWillBeSent') { const old = cur.reqs.get(p.requestId); cur.reqs.set(p.requestId, { url: old?.url || p.request.url, type: p.type, stub: p.request.url.startsWith('kona-stub:') }); }
      if (m === 'Network.loadingFailed') { const r = cur.reqs.get(p.requestId); if (r) r.failed = p.errorText; }
      if (m === 'Network.responseReceived') { const r = cur.reqs.get(p.requestId); if (r) r.answered = true; } // a request kept for later (fetchLater) never is
      if (m === 'Page.javascriptDialogOpening') { cur.dialogs.push(`${p.type}: ${p.message.slice(0, 140)}`); dbg.sendCommand('Page.handleJavaScriptDialog', { accept: false }).catch(() => {}); }
    });
    await dbg.sendCommand('Network.enable'); await dbg.sendCommand('Page.enable');
    // alert() and confirm() would open a window of the system's and hold the tab: they are recorded instead
    await dbg.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: "(() => { const said = []; const note = (k, v) => (m) => { said.push(k + ': ' + String(m).slice(0, 140)); return v; }; window.alert = note('alert'); window.confirm = note('confirm', false); window.prompt = note('prompt', null); Object.defineProperty(window, '__konaSaid', { value: said }); })()" });
    const shot = async (file) => { try { fs.writeFileSync(path.join(OUT, file), (await tab.capturePage()).resize({ width: 1280 }).toJPEG(72)); } catch { /* tab busy */ } };
    const inPage = (fn, ...args) => tab.executeJavaScriptInIsolatedWorld(1717, [{ code: `(${fn})(${args.map((a) => JSON.stringify(a)).join(',')})` }]).catch((e) => ({ error: e.message }));
    const hostOf = (u) => { try { return new URL(u).hostname; } catch { return ''; } };

    const visit = async (url, click, mode, tag) => {
      await js(`settings.adblock = ${mode === 'on'}; saveSettings(); 0`); await sleep(400);
      cur = { reqs: new Map(), dialogs: [] };
      await go(url);
      await sleep(8000);
      const clicked = [];
      for (const f of tab.mainFrame.framesInSubtree) { try { const t = await f.executeJavaScript(`(${consent})()`); if (t) clicked.push(t); } catch { /* frame gone */ } }
      await sleep(clicked.length ? 6000 : 2500);
      if (click) { await tab.executeJavaScript(`document.querySelector(${JSON.stringify(click)})?.click(); 0`).catch(() => {}); await sleep(14000); }
      let popups = await tidy();
      await shot(`${tag}-${mode}-top.jpg`);
      for (let i = 0; i < 6; i++) { await inPage('() => scrollBy(0, innerHeight * 0.9)'); await sleep(700); }
      await inPage('() => scrollTo(0, innerHeight * 1.3)'); await sleep(1800);
      await shot(`${tag}-${mode}-mid.jpg`);
      const m = await inPage(measure, AD_HOST.source);
      const said = await tab.executeJavaScript('window.__konaSaid ? [...window.__konaSaid] : []').catch(() => []);
      popups += await tidy();
      const here = tab.getURL();
      const reqs = [...cur.reqs.values()].filter((r) => /^(https?|wss?):/.test(r.url));
      const would = (r) => TYPES[r.type] && lists.match(Request.fromRawDetails({ url: r.url, type: TYPES[r.type], sourceUrl: here })).match;
      const gone = (r) => r.stub || r.failed === 'net::ERR_BLOCKED_BY_CLIENT';
      const adServer = reqs.filter((r) => AD_HOST.test(hostOf(r.url)));
      return { ...m, url: here.slice(0, 90), consent: clicked.join('|'), requests: reqs.length, listed: reqs.filter(would).length, blocked: reqs.filter(gone).length,
        missed: reqs.filter((r) => would(r) && r.answered && !gone(r)).slice(0, 5).map((r) => `${r.type} ${r.url.slice(0, 90)}`), adServer: adServer.length,
        through: adServer.filter((r) => r.answered && !gone(r)).map((r) => `${r.type} ${r.url.slice(0, 80)}`).slice(0, 8), adServerThrough: adServer.filter((r) => r.answered && !gone(r)).length,
        adFramesTree: tab.mainFrame.framesInSubtree.filter((f) => AD_HOST.test(hostOf(f.url))).length, dialogs: [...cur.dialogs, ...said], popups };
    };

    const rows = [];
    for (let n = FROM; n <= Math.min(TO, SITES.length); n++) {
      const [url, click] = [SITES[n - 1]].flat();
      const site = new URL(url).hostname.replace(/^(www|edition|lista|en)\./, '');
      const tag = `${String(n).padStart(3, '0')}-${site.replace(/\..*$/, '')}`;
      const on = await visit(url, click, 'on', tag);
      const off = await visit(url, click, 'off', tag);
      fs.appendFileSync(path.join(OUT, 'results.jsonl'), `${JSON.stringify({ n, site, url, on, off })}\n`);
      const filled = (r) => (r.slots || []).filter((s) => / FILLED:/.test(s)).length;
      const brief = (r) => `frames ${r.frames?.length} tree ${r.adFramesTree} slots ${r.slotCount} (filled ${filled(r)}) labels ${r.labels?.length} | req ${r.requests} listed ${r.listed} blocked ${r.blocked} adsrv ${r.adServerThrough}/${r.adServer} | text ${r.text}${r.consent ? ` [${r.consent}]` : ''}${r.nag ? ' NAG' : ''}${r.dialogs.length ? ' DIALOG' : ''}${r.popups ? ` POPUP ${r.popups}` : ''}${r.error ? ` ERROR ${r.error}` : ''}`;
      console.log(`S ${n} ${site}\n S   off: ${brief(off)}\n S   on : ${brief(on)}`);
      rows.push({ tag, title: `${n}. ${site}`, caption: `sem bloqueio: ${off.frames?.length} frames de anúncio, ${filled(off)} espaços preenchidos, ${off.listed} pedidos listados · com bloqueio: ${on.frames?.length} frames, ${filled(on)} preenchidos, ${on.slotCount} espaços, ${on.blocked} bloqueados` });
    }
    cur = null; dbg.detach();
    await js('settings.adblock = true; saveSettings(); 0');

    // contact sheets: without | with, the top of the page and further down, two sites each
    for (let i = 0; i < rows.length; i += 2) {
      const part = rows.slice(i, i + 2);
      const pair = (r, where) => `<div style="display:flex;gap:4px;margin-bottom:4px"><img src="${r.tag}-off-${where}.jpg" width="778"><img src="${r.tag}-on-${where}.jpg" width="778"></div>`;
      const html = `<body style="margin:0;background:#111;color:#eee;font:15px system-ui">${part.map((r) => `<div style="padding:5px 8px"><b>${r.title}</b> — ${r.caption}</div>${pair(r, 'top')}${pair(r, 'mid')}`).join('')}</body>`;
      const file = path.join(OUT, `sheet-${part[0].tag.slice(0, 3)}.html`);
      fs.writeFileSync(file, html);
      const sw = new BrowserWindow({ show: false, width: 1560, height: 900, webPreferences: { offscreen: true } });
      try {
        await sw.loadFile(file); await sleep(700);
        const height = await sw.webContents.executeJavaScript('document.documentElement.scrollHeight');
        sw.webContents.debugger.attach('1.3');
        const { data } = await Promise.race([sw.webContents.debugger.sendCommand('Page.captureScreenshot', { format: 'jpeg', quality: 78, captureBeyondViewport: true, clip: { x: 0, y: 0, width: 1560, height, scale: 1 } }),
          sleep(15000).then(() => { throw new Error('sheet timed out'); })]);
        fs.writeFileSync(file.replace('.html', '.jpg'), Buffer.from(data, 'base64'));
      } catch (e) { console.log('S sheet failed', e.message); }
      sw.destroy();
    }
    console.log('S done', OUT);
  } catch (e) { console.log('S error', e.stack); }
  clearTimeout(deadline);
  app.exit(0);
});
