// Renames a group 20 times with the harness timings and logs where the focus is when typing starts.
const os = require('os'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-grn-${process.pid}`);
const startServer = require('../fixtures/server');
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('R', ...a);
app.whenReady().then(async () => {
  try {
    const { base } = await startServer();
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    const wc = w.webContents; await sleep(3000);
    wc.on('console-message', (e) => { if (e.level === 'error' || e.level === 3) log('console:', e.message); });
    const js = (c) => wc.executeJavaScript(c, true);
    const center = (sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]; })()`);
    const hover = async (sel) => { const p = await center(sel); if (p) wc.sendInputEvent({ type: 'mouseMove', x: p[0], y: p[1] }); };
    const click = async (sel) => {
      const p = await center(sel); if (!p) return false;
      wc.sendInputEvent({ type: 'mouseMove', x: p[0], y: p[1] }); wc.sendInputEvent({ type: 'mouseDown', x: p[0], y: p[1], button: 'left', clickCount: 1 }); wc.sendInputEvent({ type: 'mouseUp', x: p[0], y: p[1], button: 'left', clickCount: 1 });
      return true;
    };
    const enter = () => { wc.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' }); wc.sendInputEvent({ type: 'char', keyCode: '\r' }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' }); };
    // same state as the suite: a group with a loaded page in it, menu open
    await js(`navigate(active(), '${base}/text'); 0`); await sleep(1500);
    await js(`const g = tabSets.createGroup('Trip'); library.switchTo(g.id); 0`); await sleep(800);
    await js(`navigate(active(), '${base}/fixed'); 0`); await sleep(1500);
    await js('toggleSidebar(true); 0'); await sleep(600);
    let fails = 0;
    await js(`window.__ev = []; const _rm = renderMainNow; renderMainNow = function () { window.__ev.push('repaint'); return _rm.apply(this, arguments); };
      document.getElementById('sidebar').addEventListener('focusout', (e) => window.__ev.push('focusout:' + e.target.className + (sb.rendering ? '(rendering)' : '')), true);
      document.getElementById('sidebar').addEventListener('keydown', (e) => window.__ev.push('key:' + e.key + '@' + e.target.className), true); 0`);
    for (let i = 0; i < 40; i++) {
      const name = `Name${i}`;
      await hover('#sb-groups .sb-item.set'); await sleep(150);
      const clicked = await click('#sb-groups [data-act="rename-group"]'); await sleep(200);
      const before = await js(`({ editing: JSON.stringify(sb.editing), hasInput: !!document.querySelector('#sidebar .sb-edit'), focus: document.activeElement?.className || document.activeElement?.tagName, docFocus: document.hasFocus() })`);
      await js(`document.querySelector('#sidebar .sb-edit')?.select(); 0`);
      await js(`window.__ev = []; 0`);
      wc.insertText(name); await sleep(30);
      const typed = await js(`document.querySelector('#sidebar .sb-edit')?.value`);
      enter(); await sleep(300);
      const ev = await js(`window.__ev.join(' ')`);
      const got = await js(`tabSets.data.groups[0]?.name`);
      if (got !== name) fails++;
      log(i, got === name ? 'ok  ' : 'FAIL', 'clicked', clicked, JSON.stringify(before), '→', got, '| typed', typed, '| events', ev);
      if (got !== name) { await js(`sb.editing = null; renderMain(); 0`); await sleep(200); }
    }
    log('fails', fails, 'of 40');
  } catch (e) { log('error', e.stack); }
  app.exit(0);
});
