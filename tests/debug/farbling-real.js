// AC3b: fingerprinting protection on real pages. Probes what fingerprinting scripts read (canvas, audio, cores,
// plugins, a frame the page makes itself, whether the functions still look native) on two sites and with the
// protection off; then reads FingerprintJS's own demo (its visitor id). Run it twice: with the protection on the id
// must change from one Kona session to the next, and stay the same with it off (printed both ways).
const os = require('os'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-fp-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow, webContents } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log('R', ok ? 'PASS' : 'FAIL', name, detail === '' ? '' : `· ${detail}`); };
const PROBE = `(async () => {
  const h = (s) => { let x = 0; for (let i = 0; i < s.length; i++) x = (Math.imul(x, 31) + s.charCodeAt(i)) >>> 0; return x.toString(16); };
  const draw = (doc) => { const c = doc.createElement('canvas'); c.width = 240; c.height = 60; const x = c.getContext('2d');
    x.textBaseline = 'top'; x.font = '16px Arial'; x.fillStyle = '#f60'; x.fillRect(120, 1, 62, 20); x.fillStyle = '#069'; x.fillText('Kona fingerprint 😃 ¾', 2, 15);
    x.fillStyle = 'rgba(102, 204, 0, 0.7)'; x.fillText('Kona fingerprint 😃 ¾', 4, 17); return c; };
  const c = draw(document);
  const url = c.toDataURL();
  const px = c.getContext('2d').getImageData(0, 0, 240, 60).data;
  const real = document.createElement('canvas'); // what the picture really is, to count the changed values
  const ac = new OfflineAudioContext(1, 44100, 44100); const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.value = 10000;
  const comp = ac.createDynamicsCompressor(); o.connect(comp); comp.connect(ac.destination); o.start(0);
  const buf = await ac.startRendering(); const d = buf.getChannelData(0); let audio = 0; for (let i = 4500; i < 5000; i++) audio += Math.abs(d[i]);
  const f = document.createElement('iframe'); document.body.appendChild(f);
  const inFrame = draw(f.contentWindow.document).toDataURL();
  const blob = await new Promise((r) => c.toBlob(r)); const bb = new Uint8Array(await blob.arrayBuffer());
  return { canvas: h(url), again: h(c.toDataURL()), pixels: h(Array.from(px).join()), frame: h(inFrame), blob: h(Array.from(bb).join()), audio: audio.toFixed(9),
    cores: navigator.hardwareConcurrency, plugins: [...navigator.plugins].map((p) => p.name), pluginsLength: navigator.plugins.length,
    native: [HTMLCanvasElement.prototype.toDataURL, CanvasRenderingContext2D.prototype.getImageData, Function.prototype.toString,
      Object.getOwnPropertyDescriptor(Navigator.prototype, 'hardwareConcurrency').get].map((fn) => Function.prototype.toString.call(fn)).every((s) => /\\{ \\[native code\\] \\}$/.test(s)),
    lengths: [HTMLCanvasElement.prototype.toDataURL.length, CanvasRenderingContext2D.prototype.getImageData.length].join() };
})()`;
app.whenReady().then(async () => {
  try {
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    const js = (c) => w.webContents.executeJavaScript(c);
    await sleep(2500);
    await js('settings.sounds = false; 0');
    const tab = () => webContents.getAllWebContents().find((x) => x.getType() === 'webview');
    const probe = async (url) => { await js(`navigate(active(), ${JSON.stringify(url)}); 0`); await sleep(5000); return tab().executeJavaScript(PROBE); };
    const a = await probe('https://en.wikipedia.org/wiki/Pineapple');
    const a2 = await probe('https://en.wikipedia.org/wiki/Hawaii');
    const b = await probe('https://example.com/');
    console.log('R site A', JSON.stringify(a));
    console.log('R site B', JSON.stringify(b));
    await js("settings.fingerprinting = false; saveSettings(); 0"); await sleep(500);
    const off = await probe('https://example.com/');
    const off2 = await probe('https://en.wikipedia.org/wiki/Pineapple');
    console.log('R off', JSON.stringify(off));
    check('same site, same session: the same values', a.canvas === a2.canvas && a.audio === a2.audio && a.cores === a2.cores && a.canvas === a.again);
    check('another site: other canvas and audio', a.canvas !== b.canvas && a.pixels !== b.pixels && a.audio !== b.audio && a.blob !== b.blob);
    check('with the protection off, every site reads the real values', off.canvas === off2.canvas && off.audio === off2.audio && off.canvas !== a.canvas && off.canvas !== b.canvas);
    check('a frame the page makes itself is covered too', a.frame === a.canvas && off.frame === off.canvas, `${a.frame} ${a.canvas}`);
    check('cores between 2 and the real number; made-up plugins after the real ones', a.cores >= 2 && a.cores <= off.cores && a.pluginsLength > off.pluginsLength && a.plugins.length === a.pluginsLength,
      `${a.cores}/${off.cores} · ${a.plugins.slice(off.pluginsLength).join(', ')}`);
    check('the functions still read as native, with their own lengths', a.native && a.lengths === off.lengths, a.lengths);

    // FingerprintJS's own demo: its visitor id, with the protection on (it is on by default) and off
    const fpjs = async () => {
      await js("navigate(active(), 'https://fingerprintjs.github.io/fingerprintjs/'); 0"); await sleep(9000);
      return tab().executeJavaScript("(document.body.innerText.match(/Visitor identifier:?\\s*([0-9a-f]{20,})/i) || document.body.innerText.match(/\\b([0-9a-f]{32})\\b/) || [])[1] || document.body.innerText.slice(0, 300)");
    };
    const idOff = await fpjs();
    await js("settings.fingerprinting = true; saveSettings(); 0"); await sleep(500);
    const idOn = await fpjs();
    console.log('R FingerprintJS visitor id · on:', idOn, '· off:', idOff);
    check('FingerprintJS sees another browser with the protection on', idOn && idOff && idOn !== idOff);
    console.log('R', `${results.filter(Boolean).length}/${results.length} passed`);
  } catch (e) { console.log('R error', e.stack); }
  app.exit(0);
});
