// Environment for starting Electron. On WSL, points Chromium at the real GPU (Mesa's D3D12 driver);
// without it, it falls back to software rendering (llvmpipe) and everything gets slow.
const fs = require('fs');

function isWsl() {
  try { return /microsoft/i.test(fs.readFileSync('/proc/version', 'utf8')); } catch { return false; }
}

function launchEnv(extraEnv = {}) {
  const env = { ...process.env, ...extraEnv };
  const flags = [];
  if (isWsl() && fs.existsSync('/usr/lib/wsl/lib')) {
    env.GALLIUM_DRIVER ??= 'd3d12';
    env.LD_LIBRARY_PATH = ['/usr/lib/wsl/lib', env.LD_LIBRARY_PATH].filter(Boolean).join(':');
    flags.push('--ignore-gpu-blocklist');
  }
  return { env, flags };
}

module.exports = { launchEnv, isWsl };
