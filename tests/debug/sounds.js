// C2: UI sounds — which ones play on each action, cost per sound, and the toggle.
const os = require('os'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-sfx-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  let wc; while (!(wc = BrowserWindow.getAllWindows()[0]?.webContents)) await sleep(50);
  await sleep(3500);
  wc.on('console-message', (e) => { if (e.level === 'error' || /Uncaught/.test(e.message)) console.log('C error:', e.message); });
  const js = (c) => wc.executeJavaScript(c);
  await js('window.__sfxLog = []; 0');
  const take = async (label) => console.log('R', label.padEnd(34), JSON.stringify(await js('window.__sfxLog.splice(0)')));
  const key = async (keyCode, modifiers = []) => { wc.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); if (keyCode.length === 1 && !modifiers.length) wc.sendInputEvent({ type: 'char', keyCode }); wc.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); await sleep(350); };
  const center = (sel, i = 0) => js(`(() => { const r = document.querySelectorAll(${JSON.stringify(sel)})[${i}]?.getBoundingClientRect(); return r ? { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } : null })()`);
  const hover = async (sel, i = 0) => { const p = await center(sel, i); if (p) wc.sendInputEvent({ type: 'mouseMove', ...p }); await sleep(120); return p; };
  const click = async (sel, i = 0) => { const p = await hover(sel, i); if (!p) return; wc.sendInputEvent({ type: 'mouseDown', ...p, button: 'left', clickCount: 1 }); wc.sendInputEvent({ type: 'mouseUp', ...p, button: 'left', clickCount: 1 }); await sleep(400); };

  await js('wc = null; 0').catch(() => {});
  for (let i = 0; i < 3; i++) await js(`newTab('about:blank', false); 0`);
  await sleep(800);
  await js(`activate(tabs[0].id); 0`); await sleep(600); await take('(setup)');

  for (const b of ['#btn-sidebar', '#back', '#fwd', '#btn-new', '#btn-overview']) await hover(b);
  await take('hover over 5 toolbar buttons');
  await hover('#toolbar .addr'); await take('hover over search bar');
  await click('#toolbar .addr input'); await take('click search bar');
  for (const k of ['K', 'o', 'n', 'a']) await key(k);
  await take('type 4 letters');
  await key('Backspace'); await take('backspace');
  await sleep(1500);
  console.log('R suggestions on screen:', await js('[omnibox.isOpen(), omnibox.items.length, omnibox.sel, document.activeElement?.tagName]'));
  await key('Down'); await key('Down'); await take('↓ ↓ in suggestions');
  await key('Escape'); await key('Escape'); await sleep(300); await js('window.__sfxLog.splice(0); 0');
  await hover('.fav-item', 0); await js('window.__sfxLog.splice(0); 0');
  for (let i = 0; i < 4; i++) await hover('.fav-item', i);
  await take('hover over 4 bookmarks');
  await hover('.fav-item', 3); await take('move within same bookmark');
  await hover('#btn-customize'); await take('hover over Customize');
  await click('#btn-customize'); await take('open Customize');
  await click('#custom-pop .wp-swatch', 2); await take('change wallpaper');
  await key('Escape'); await take('Esc (closes Customize)');

  await key('Z', ['alt']); await sleep(300); await take('Alt+Z (opens sidebar)');
  await hover('#sidebar .sb-item', 0); await hover('#sidebar .sb-item', 1); await hover('#sidebar .sb-tab', 0);
  await take('hover over 3 sidebar items');
  await click('#sb-profile'); await take('open profile menu');
  await key('Escape'); await key('Escape'); await take('Esc, Esc');

  await key('V', ['alt']); await sleep(300); await take('Alt+V (overview)');
  await key('Right'); await key('Right'); await key('Left'); await take('→ → ←');
  await key('Return'); await take('Enter');

  const cost = await js(`(() => { const t = performance.now(); for (let i = 0; i < 50; i++) sfx.play('open'); return ((performance.now() - t) / 50).toFixed(3) })()`);
  await js('window.__sfxLog.splice(0); 0');
  console.log('R cost per sound (ms, on UI thread):', cost);

  await js(`settings.sounds = false; 0`);
  await key('V', ['alt']); await key('Right'); await key('Escape'); await hover('.fav-item', 0); await hover('.fav-item', 1);
  await take('sounds off');
  console.log('R AudioContext:', await js(`typeof sfx`));
  app.exit(0);
});
