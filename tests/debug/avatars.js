// Profile avatars: 10 groups in the grid, the row with 4 options for the selected group, switching
// option, saving, legacy (removed) avatar becomes the pineapple with sunglasses, hover effect, sounds.
const os = require('os'); const path = require('path'); const fs = require('fs');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-avatars-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('R', ...a);
const OUT = path.join(os.tmpdir(), 'kona-avatars-shots');
fs.mkdirSync(OUT, { recursive: true });

app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
  await sleep(3000);
  const wc = w.webContents; wc.setAudioMuted(true);
  const js = (c) => wc.executeJavaScript(c);
  const shot = async (n) => fs.writeFileSync(path.join(OUT, `${n}.png`), (await wc.capturePage()).toPNG());
  await js("settings.sounds = true; setLanguage('pt-BR'); 0"); await sleep(300);

  // legacy profile with an avatar that no longer exists
  await js("PROFILES.update(PROFILES.current, { avatar: { type: 'preset', id: 'montanha' } }); renderProfileButton?.(); 0").catch(() => {});
  log('legacy avatar "montanha" → shows:', await js("avatarHtml({ type: 'preset', id: 'montanha' }).includes('svg') ? 'new art' : 'other'"));

  await js("openProfileSheet('new'); 0"); await sleep(900);
  const st = () => js(`({ groups: document.querySelectorAll('#pf-grid [data-group]').length, options: document.querySelectorAll('#pf-variants [data-av]').length,
    row: !document.querySelector('#pf-variants').hidden, selected: draft.avatar.id, title: document.querySelector('#pf-variants .pf-var-label')?.textContent })`);
  log('new profile →', JSON.stringify(await st()));
  await shot('sheet');

  await js("window.__sfxLog = []; document.querySelector('#pf-grid [data-group=\"cat\"]').click(); 0"); await sleep(500);
  log('click Cats →', JSON.stringify(await st()), '· sounds:', await js('__sfxLog.join(" ")'));
  await js("window.__sfxLog = []; document.querySelector('#pf-variants [data-av=\"cat-siamese\"]').click(); 0"); await sleep(400);
  log('choose Siamese →', JSON.stringify(await st()), '· grid shows siamese in group:', await js("document.querySelector('#pf-grid [data-group=\"cat\"] img').src === AVATARS.find((a) => a.id === 'cat-siamese').src"), '· sounds:', await js('__sfxLog.join(" ")'));
  await js("document.querySelector('#pf-grid [data-group=\"cat\"]').click(); 0"); await sleep(300);
  log('clicking Cats again keeps siamese:', await js('draft.avatar.id'));

  // hover effect (real mouse over an avatar in the row)
  const r = await js("(() => { const b = document.querySelector('#pf-variants [data-av=\"cat-black\"]').getBoundingClientRect(); return [Math.round(b.left + b.width / 2), Math.round(b.top + b.height / 2)]; })()");
  await js('window.__sfxLog = []; 0');
  wc.sendInputEvent({ type: 'mouseMove', x: r[0], y: r[1] }); await sleep(250);
  log('hover → icon transform:', await js("getComputedStyle(document.querySelector('#pf-variants [data-av=\"cat-black\"] .avatar')).transform"),
    '· reflection animating:', await js("getComputedStyle(document.querySelector('#pf-variants [data-av=\"cat-black\"] .avatar'), '::after').animationName"), '· sounds:', await js('__sfxLog.join(" ")'));
  await shot('hover');

  for (const g of ['pine', 'dog', 'soccer', 'flower', 'woman', 'man', 'halloween', 'music', 'games']) {
    await js(`document.querySelector('#pf-grid [data-group="${g}"]').click(); 0`); await sleep(120);
  }
  log('all groups open 4 options:', await js("AVATAR_GROUPS.every((g) => g.items.length === 4)"), '· images that failed to load:',
    await js("[...document.querySelectorAll('#profile-sheet img')].filter((i) => !i.complete || !i.naturalWidth).length"));
  await js("document.querySelector('#pf-variants [data-av=\"games-headset\"]').click(); document.getElementById('pf-name').value = 'Jogos'; saveProfile(); 0"); await sleep(900);
  log('saved and switched to new profile:', JSON.stringify(await js('({ name: PROFILES.currentProfile().name, avatar: PROFILES.currentProfile().avatar.id })')));
  await js('toggleSidebar(true); 0'); await sleep(700);
  await js('toggleProfilePop(true); 0'); await sleep(700);
  await shot('sidebar');
  log('screenshots at:', OUT);
  app.exit(0);
});
