// Renders the app's built-in backgrounds from the website's background (site/index.html, ".bg-fx"): thin iridescent
// lines bent by a few layers of waves. Each background maps the shader's red, green and blue lines to its own three
// colors, over its own base, at its own moment of the waves (so each one has a different shape). Each background has a
// dark and a light version, which the app picks by the theme.
// Run: node scripts/windows.js --run=tests/debug/app-wallpapers.js
// Then copy tests/output-windows/app-wallpapers/*.webp (in the Windows app-test folder) to renderer/wallpapers/.
const fs = require('fs'); const path = require('path');
const { app, BrowserWindow } = require('electron');
const OUT = path.join(__dirname, '..', 'output-windows', 'app-wallpapers'); fs.mkdirSync(OUT, { recursive: true });
const W = 2560, H = 1600;
// base, the three line colors (for the red, green and blue lines), strength, light (lines darken a light base),
// angle and scale of the lines (so each has its own shape), moment of the waves, shift
const SETS = {
  'aurora-dark': { base: '#08080b', cols: ['#ff3b30', '#34c759', '#3478f6'], k: 0.6, rot: 0, zoom: 1.0, t: 4.0, shift: [0, 0] },
  'aurora-light': { base: '#eef0f6', cols: ['#ff5e7e', '#2fbf8f', '#4b7bff'], k: 0.75, light: true, rot: 90, zoom: 0.8, t: 12.0, shift: [0, 0] },
  'grafite-dark': { base: '#0b0b0d', cols: ['#8e939b', '#c9cdd3', '#ffffff'], k: 0.5, rot: 35, zoom: 1.6, t: 9.0, shift: [0.3, 0.1] },
  'grafite-light': { base: '#eeeff1', cols: ['#5d6270', '#8a8f99', '#3a3d44'], k: 0.7, light: true, rot: -40, zoom: 1.1, t: 19.0, shift: [-0.3, 0.2] },
  'noite-dark': { base: '#07081a', cols: ['#7b5cff', '#3a7bff', '#a8d4ff'], k: 0.62, rot: -20, zoom: 0.7, t: 15.0, shift: [0.6, -0.2] },
  'noite-light': { base: '#eeeefa', cols: ['#6a4cff', '#3a6bff', '#8fa8ff'], k: 0.75, light: true, rot: 50, zoom: 1.3, t: 27.0, shift: [0.1, 0.4] },
  'oceano-dark': { base: '#04101a', cols: ['#00a79a', '#22c8ff', '#b4fff2'], k: 0.58, rot: 70, zoom: 1.2, t: 22.0, shift: [-0.4, 0.3] },
  'oceano-light': { base: '#eaf5f6', cols: ['#00a79a', '#1aa3d9', '#4fd1c5'], k: 0.75, light: true, rot: -10, zoom: 0.75, t: 35.0, shift: [0.4, -0.3] },
  'floresta-dark': { base: '#05100a', cols: ['#2fae5a', '#9be15d', '#eaf8a6'], k: 0.55, rot: -55, zoom: 1.0, t: 31.0, shift: [0.2, 0.5] },
  'floresta-light': { base: '#eef4ea', cols: ['#2f9e55', '#7cc24a', '#b8c94a'], k: 0.75, light: true, rot: 140, zoom: 1.5, t: 44.0, shift: [-0.5, 0.1] },
  'brasa-dark': { base: '#120607', cols: ['#ff3b1f', '#ff9a3c', '#ffd88a'], k: 0.62, rot: 15, zoom: 0.85, t: 40.0, shift: [-0.7, -0.1] },
  'brasa-light': { base: '#f8eeea', cols: ['#ff5a3c', '#ff9a3c', '#e8b04a'], k: 0.75, light: true, rot: -70, zoom: 1.2, t: 53.0, shift: [0.3, 0.3] },
  'areia-dark': { base: '#120d08', cols: ['#d9772b', '#e0b25a', '#f2d7a6'], k: 0.58, rot: 160, zoom: 0.9, t: 61.0, shift: [0.2, -0.5] },
  'areia-light': { base: '#f5efe6', cols: ['#d9772b', '#c9a04a', '#b0573e'], k: 0.75, light: true, rot: 110, zoom: 1.4, t: 49.0, shift: [0.5, 0.2] },
  'nevoa-dark': { base: '#0b0d12', cols: ['#6f7a8c', '#9aa6bb', '#d7deea'], k: 0.55, rot: 25, zoom: 1.25, t: 68.0, shift: [-0.6, 0.2] },
  'nevoa-light': { base: '#f3f4f7', cols: ['#6f7a8c', '#8c96a8', '#4f5a6b'], k: 0.7, light: true, rot: -80, zoom: 0.9, t: 57.0, shift: [-0.2, -0.4] },
};
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

const FS = `precision highp float;
uniform vec2 res, shift; uniform float t, k, light, rot, zoom; uniform vec3 base, ca, cb, cc;
float band(vec2 p, float s) {
  p += s;
  p.x += 0.32 * sin(2.7 * p.y + t);
  p.y += 0.24 * cos(3.1 * p.x - t * 0.8);
  p.x += 0.12 * sin(6.3 * p.y + t * 1.3);
  p.y += 0.08 * cos(8.9 * p.x + t * 0.6);
  return 0.5 + 0.5 * sin(p.x * 5.5);
}
void main() {
  vec2 p = (gl_FragCoord.xy - res * 0.5) / res.y;
  float cs = cos(rot), sn = sin(rot);
  p = mat2(cs, sn, -sn, cs) * p * zoom + vec2(0.8, 0.5) + shift;
  vec3 l = pow(vec3(band(p, 0.0), band(p, 0.025), band(p, 0.05)), vec3(9.0));
  float a = max(l.r, max(l.g, l.b));
  vec3 mixd = l.r * ca + l.g * cb + l.b * cc;                 // where lines overlap they add up, toward white (as on the site)
  vec2 q = gl_FragCoord.xy / res - 0.5;
  float vig = 1.0 - dot(q, q) * 0.6;
  // the new tab's favorites and lists sit in the middle: the lines fade there and keep their strength at the edges
  float edge = 0.12 + 0.88 * smoothstep(0.18, 0.5, length(q * vec2(1.0, 1.25)));
  a *= edge; mixd *= edge;
  vec3 tint = mixd / max(1e-4, l.r + l.g + l.b);              // on a light base: each line's own color, not their sum
  vec3 c = light > 0.5 ? mix(base, tint, min(1.0, a * k)) : base + mixd * k * vig;
  gl_FragColor = vec4(c, 1.0);
}`;

app.whenReady().then(async () => { try {
  const w = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
  await w.loadURL('data:text/html,<body></body>');
  for (const [name, s] of Object.entries(SETS)) {
    const b64 = await w.webContents.executeJavaScript(`(() => {
      const cv = document.createElement('canvas'); cv.width = ${W}; cv.height = ${H};
      const gl = cv.getContext('webgl', { preserveDrawingBuffer: true, antialias: false });
      const sh = (ty, src) => { const o = gl.createShader(ty); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
      const pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }'));
      gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, ${JSON.stringify(FS)}));
      gl.linkProgram(pr); gl.useProgram(pr);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const a = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
      const U = (n) => gl.getUniformLocation(pr, n);
      gl.viewport(0, 0, ${W}, ${H});
      gl.uniform2f(U('res'), ${W}, ${H}); gl.uniform2f(U('shift'), ${s.shift[0]}, ${s.shift[1]});
      gl.uniform1f(U('t'), ${s.t}); gl.uniform1f(U('rot'), ${s.rot * Math.PI / 180}); gl.uniform1f(U('zoom'), ${s.zoom}); gl.uniform1f(U('k'), ${s.k}); gl.uniform1f(U('light'), ${s.light ? 1 : 0});
      gl.uniform3f(U('base'), ${rgb(s.base)}); gl.uniform3f(U('ca'), ${rgb(s.cols[0])}); gl.uniform3f(U('cb'), ${rgb(s.cols[1])}); gl.uniform3f(U('cc'), ${rgb(s.cols[2])});
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return cv.toDataURL('image/webp', 0.86).split(',')[1];
    })()`);
    fs.writeFileSync(path.join(OUT, `${name}.webp`), Buffer.from(b64, 'base64'));
    console.log('R', name);
  }
  app.exit(0);
} catch (e) { console.error(e); app.exit(1); } });
