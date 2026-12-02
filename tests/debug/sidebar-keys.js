// Sidebar via keyboard: Alt+Z opens on the 1st item; ↓/↑ one by one; Ctrl+↓/↑ 3 at a time; Enter opens
// (subview receives focus); Esc goes back; Delete closes the tab. Sounds: tick when moving, select when opening.
// Also: switching tabs by clicking plays "select"; Ctrl+Tab / Ctrl+1…9 play "tick".
const os = require('os'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-sbkeys-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('R', ...a);

app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
  await sleep(3000);
  const wc = w.webContents; wc.setAudioMuted(true);
  const js = (c) => wc.executeJavaScript(c);
  const key = async (keyCode, modifiers = []) => { wc.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); wc.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); await sleep(180); };
  const where = () => js("(() => { const a = document.activeElement; const t = (a.querySelector?.('.sb-label, .sb-tab-title') || a).textContent.replace(/\\s+/g, ' ').trim().slice(0, 22); return (a.id ? '#' + a.id : a.tagName.toLowerCase() + '.' + [...a.classList].slice(0, 2).join('.')) + ' “' + t + '”'; })()");
  await js("settings.sounds = true; setLanguage('pt-BR'); newTab('about:blank#1', false); newTab('about:blank#2', false); activate(tabs[0].id); window.__sfxLog = []; 0"); await sleep(800);

  await js("window.__f = []; document.addEventListener('focusin', (e) => __f.push('in:' + (e.target.id || e.target.className || e.target.tagName)), true); document.addEventListener('focusout', (e) => __f.push('out:' + (e.target.id || e.target.className || e.target.tagName)), true); document.querySelector('#back').focus(); 0");
  wc.sendInputEvent({ type: 'keyDown', keyCode: 'Z', modifiers: ['alt'] }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Z', modifiers: ['alt'] }); await sleep(60);
  const align = () => js("(() => { const c = document.querySelector('#sb-cursor'), a = document.activeElement; const sb = document.querySelector('#sidebar'); let y = 0; for (let n = a; n && n !== sb; n = n.offsetParent) y += n.offsetTop; return { cursor: c.style.transform, itemY: y, aligned: c.style.transform.includes(', ' + y + 'px') }; })()");
  log('right after Alt+Z (60 ms, sidebar still animating):', JSON.stringify(await align()));
  await sleep(440);
  log('Alt+Z → focus:', await where(), '· sounds:', await js("__sfxLog.splice(0).join(' ')"));
  log('   diag:', JSON.stringify(await js(`(() => { const a = document.activeElement; const sb = document.querySelector('#sidebar');
    const view = sb.classList.contains('sub-open') ? '#sbv-sub' : '#sbv-main';
    const all = [...sb.querySelectorAll('.sb-item, .sb-tab')];
    return { active: a.id || a.className, open: document.body.classList.contains('sidebar-open'), items: all.length,
      visible: all.filter((el) => el.checkVisibility({ checkVisibilityCSS: true })).length, height: all[0]?.getBoundingClientRect().height,
      inView: all.filter((el) => document.querySelector(view).contains(el)).length, fn: typeof sidebarFocusFirst, focuses: __f.join(' ') }; })()`)));
  await key('Down'); log('↓ →', await where());
  await sleep(400);
  log('   cursor:', JSON.stringify(await js("(() => { const c = document.querySelector('#sb-cursor'), a = document.activeElement.getBoundingClientRect(), r = c.getBoundingClientRect(); return { visible: c.classList.contains('on'), aligned: Math.abs(r.top - a.top) < 2 && Math.abs(r.height - a.height) < 2 }; })()")));
  require('fs').writeFileSync(require('path').join(os.tmpdir(), 'kona-sb-cursor.png'), (await wc.capturePage()).toPNG());
  await key('Down', ['control']); log('Ctrl+↓ (3) →', await where());
  await key('Up', ['control']); log('Ctrl+↑ (3) →', await where(), '· sounds:', await js("__sfxLog.splice(0).join(' ')"));
  await key('End'); log('End →', await where());
  await key('Home'); log('Home →', await where());
  // go to Bookmarks ("Favoritos") and open
  for (let i = 0; i < 12 && !(await where()).includes('“Favoritos'); i++) await key('Down');
  await js('__sfxLog.length = 0; 0');
  await key('Return'); await sleep(700);
  log('Enter on Bookmarks → subview open:', await js("document.querySelector('#sidebar').classList.contains('sub-open')"), '· focus:', await where(), '· sounds:', await js("__sfxLog.splice(0).join(' ')"));
  await key('Down'); log('↓ in subview →', await where());
  await key('Escape'); await sleep(700);
  log('Esc → subview closed:', !(await js("document.querySelector('#sidebar').classList.contains('sub-open')")), '· focus:', await where());
  // close tab with Delete
  await key('Home'); await key('Down'); await key('Down'); // 2nd tab in the list
  const n = await js('tabs.length');
  const target = await where();
  await key('Delete'); await sleep(500);
  log('Delete on', JSON.stringify(target), '→ tabs:', n, '→', await js('tabs.length'), '· focus:', await where());
  await key('Escape'); await sleep(500);
  log('Esc again → sidebar open:', await js("document.body.classList.contains('sidebar-open')"));

  // profiles menu: Enter on the profile button focuses it and the arrows walk it
  await key('Z', ['alt']); await sleep(500);
  await js("document.querySelector('#sb-profile').focus(); 0"); await key('Return'); await sleep(300);
  log('Enter on profile → focus:', await where());
  await key('Down'); log('↓ in profiles →', await where());
  await key('Escape'); await sleep(300);
  log('Esc → focus:', await where());
  const click = async (sel) => {
    const [x, y] = await js(`(() => { const b = document.querySelector('${sel}').getBoundingClientRect(); return [Math.round(b.left + b.width / 2), Math.round(b.top + b.height / 2)]; })()`);
    for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x, y, button: 'left', clickCount: 1 });
    await sleep(500);
  };
  await click('#sb-profile'); log('click on profile → focus:', await where());
  await key('Down'); log('↓ →', await where()); await key('Escape'); await sleep(300);
  // Settings: clicking the gear moves focus there, and the arrows navigate
  await click('#sb-settings');
  log('click on settings → focus:', await where(), '· sidebar open:', await js("document.body.classList.contains('sidebar-open')"));
  await key('Down'); log('↓ sections →', await where());
  await key('Right'); log('→ into section →', await where());
  await key('Down'); log('↓ controls →', await where());
  await key('Left'); await key('Left'); await key('Left'); log('← back →', await where());
  await js("activate(tabs[0].id); 0"); await sleep(300);
  await key('Z', ['alt']); await sleep(500);
  await js("document.querySelector('#sb-settings').focus(); 0"); await key('Return'); await sleep(500);
  log('Enter on settings → focus:', await where());
  await js("activate(tabs[0].id); 0"); await sleep(300);

  // switch tabs: click and keyboard
  await js('__sfxLog.length = 0; 0');
  const r = await js("(() => { const b = document.querySelectorAll('#tabs .tab:not(.active)')[0].getBoundingClientRect(); return [Math.round(b.left + 30), Math.round(b.top + b.height / 2)]; })()");
  wc.sendInputEvent({ type: 'mouseMove', x: r[0], y: r[1] }); await sleep(150);
  wc.sendInputEvent({ type: 'mouseDown', x: r[0], y: r[1], button: 'left', clickCount: 1 }); wc.sendInputEvent({ type: 'mouseUp', x: r[0], y: r[1], button: 'left', clickCount: 1 }); await sleep(400);
  log('click a tab → sounds:', await js("__sfxLog.splice(0).join(' ')"), '· sidebar open:', await js("document.body.classList.contains('sidebar-open')"), '· active tab now:', await js('tabs.indexOf(active())'));
  await js("shortcut('tab', false); 0"); await sleep(300);
  log('Ctrl+Tab → sounds:', await js("__sfxLog.splice(0).join(' ')"));
  await js("shortcut('1', false); 0"); await sleep(300);
  log('Ctrl+1 → sounds:', await js("__sfxLog.splice(0).join(' ')"));
  app.exit(0);
});
