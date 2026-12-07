// A short clip of Sintel (Blender Foundation, CC BY 3.0) for the website's 4K section: plays the film from the
// Internet Archive in a hidden window, draws it scaled on a canvas and records that. No Kona, no personal data.
// Run: node scripts/windows.js --run=tests/debug/site-clip.js
// Then copy tests/output-windows/sintel.webm (in the Windows app-test folder) to site/img/film/.
const fs = require('fs'); const path = require('path');
const { app, BrowserWindow } = require('electron');
const SRC = 'https://archive.org/download/Sintel/sintel-2048-stereo.mp4';
const FROM = Number(process.env.CLIP_FROM || 120), SECONDS = Number(process.env.CLIP_SECONDS || 12), WIDTH = 1600;
const OUT = path.join(__dirname, '..', 'output-windows'); fs.mkdirSync(OUT, { recursive: true });

app.whenReady().then(async () => { try {
  // webSecurity off: the archive's file server sends no CORS header, and a canvas fed by it can't be recorded otherwise
  const w = new BrowserWindow({ show: false, webPreferences: { webSecurity: false, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } });
  await w.loadURL('data:text/html,<body></body>');
  const b64 = await w.webContents.executeJavaScript(`new Promise((ok, fail) => {
    const v = document.createElement('video'); v.muted = true; v.crossOrigin = 'anonymous'; v.src = ${JSON.stringify(SRC)};
    setTimeout(() => fail(new Error('timeout')), 180000);
    v.addEventListener('loadedmetadata', () => { v.currentTime = ${FROM}; }, { once: true });
    v.addEventListener('seeked', async () => {
      const c = document.createElement('canvas'); c.width = ${WIDTH}; c.height = Math.round(v.videoHeight * ${WIDTH} / v.videoWidth);
      const x = c.getContext('2d');
      const rec = new MediaRecorder(c.captureStream(30), { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 5000000 });
      const parts = []; rec.ondataavailable = (e) => parts.push(e.data);
      rec.onstop = async () => { const buf = await new Blob(parts).arrayBuffer(); let s = ''; const u = new Uint8Array(buf);
        for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); ok(btoa(s)); };
      const draw = () => { x.drawImage(v, 0, 0, c.width, c.height); if (rec.state === 'recording') requestAnimationFrame(draw); };
      await v.play(); rec.start(); draw();
      setTimeout(() => { rec.stop(); v.pause(); }, ${SECONDS * 1000});
    }, { once: true });
  })`);
  const file = path.join(OUT, 'sintel.webm');
  fs.writeFileSync(file, Buffer.from(b64, 'base64'));
  console.log('R', file, fs.statSync(file).size);
  app.exit(0);
} catch (e) { console.error(e); app.exit(1); } });
