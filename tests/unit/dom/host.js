'use strict';
// Blink supplies the DOM in an unattached view. No BrowserWindow or guest webview is created.
const { app, WebContentsView } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const cases = require('./scenarios');
const root = path.resolve(__dirname, '../../..');
const renderer = path.join(root, 'renderer');
const pageFixture = fs.readFileSync(path.join(__dirname, 'page-fixture.js'), 'utf8');
const fixture = fs.readFileSync(path.join(__dirname, 'fixture.js'), 'utf8');
app.disableHardwareAcceleration();
app.on('window-all-closed', () => {});

async function run() {
  await app.whenReady();
  const [part, parts] = process.env.KONA_DOM_PART.split('/').map(Number);
  for (const [i, [name, scenario, expected, preload, query]] of cases.entries()) {
    if (i % parts !== part) continue;
    const view = new WebContentsView({ webPreferences: { partition: 'case-' + i, sandbox: true, webviewTag: false, backgroundThrottling: false } });
    const wc = view.webContents;
    const origin = 'https://fixture.test/';
    if (preload) {
      const script = fs.readFileSync(path.join(root, 'preload', preload), 'utf8');
      wc.session.protocol.handle('https', req => req.url === origin + preload
        ? new Response(script, {headers:{'Content-Type':'text/javascript; charset=utf-8'}})
        : new Response('<!doctype html><body><script src="/' + preload + '"></script></body>', {headers:{'Content-Type':'text/html; charset=utf-8'}}));
    }
    wc.session.webRequest.onBeforeRequest(({url}, reply) => reply({ cancel: !/^(file|data|blob|about):/.test(url) && !(preload && url.startsWith(origin)) }));
    await wc.loadURL('about:blank');
    const debug = wc.debugger;
    debug.attach();
    const send = (method, options) => debug.sendCommand(method, options);
    try {
      await send('Page.enable');
      await send('Page.addScriptToEvaluateOnNewDocument', { source: preload ? pageFixture : fixture });
      if (process.env.KONA_COVERAGE) {
        await send('Profiler.enable');
        await send('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
      }
      if (preload) await wc.loadURL(origin);
      else await wc.loadFile(path.join(renderer, 'index.html'), { query });
      const {result, exceptionDetails} = await send('Runtime.evaluate', {
        expression: '(' + scenario.toString() + ')()', awaitPromise: true, returnByValue: true,
      });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
      assert.deepEqual(result.value, expected);
      if (process.env.KONA_COVERAGE) {
        const { result } = await send('Profiler.takePreciseCoverage');
        // The synthetic HTTPS origin lets form preloads use their normal secure-page path.
        // V8 offsets refer to the exact unmodified script bytes served above.
        for (const s of result) if (preload && s.url === origin + preload) s.url = pathToFileURL(path.join(root, 'preload', preload)).href;
        const dir = preload ? path.join(root, 'preload') : renderer;
        const scripts = result.filter(s => s.url.startsWith(pathToFileURL(dir).href + '/') && s.url.endsWith('.js'));
        assert.ok(scripts.length > 0, 'Missing renderer coverage');
        fs.writeFileSync(path.join(process.env.KONA_COVERAGE, 'coverage-' + process.pid + '-' + Date.now() + '-' + i + '.json'), JSON.stringify({ result: scripts }));
      }
      process.send({ name });
    } catch (error) { process.send({ name, error: error.stack }); }
    finally { wc.close(); }
  }
}
run().then(() => app.exit(), err => { console.error(err); app.exit(1); });
