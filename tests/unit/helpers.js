'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
function source(file) {
  return fs.readFileSync(path.join(root, file), 'utf8');
}

// Load fresh module state per test. External I/O is available only through explicit doubles.
function load(file, doubles = {}, globals = {}) {
  const module = { exports: {} };
  const resolve = (id) => {
    if (Object.hasOwn(doubles, id)) return doubles[id];
    // tldts-experimental is pure too: the public suffix list, no I/O
    if (['path', 'url', 'crypto', 'tldts-experimental'].includes(id)) return require(id);
    // shared pure data (renderer/settings-schema.js, a list in JSON) loads as is
    if (id.endsWith('.json') || id.endsWith('renderer/settings-schema.js')) return require(path.join(path.dirname(filename), id));
    // the shared data store runs for real, on the same doubles (fs, electron) as the module under test
    if (id.endsWith('data/store') || id === './store') return load(path.relative(root, path.join(path.dirname(filename), id + '.js')), doubles, globals);
    throw new Error('Missing test double for ' + id);
  };
  const filename = path.join(root, file);
  resolve.resolve = (id) => require.resolve(id, { paths: [path.dirname(filename)] });
  const args = { require: resolve, module, __dirname: path.dirname(filename), ...globals };
  vm.compileFunction(source(file), Object.keys(args), { filename })(...Object.values(args));
  return module.exports;
}

function memoryFiles() {
  const files = new Map();
  return {
    files,
    existsSync: (name) => files.has(name),
    readFileSync(name) {
      if (!files.has(name)) throw Object.assign(new Error('Missing fixture ' + name), { code: 'ENOENT' });
      return files.get(name);
    },
    statSync(name) { return { size: Buffer.byteLength(this.readFileSync(name)) }; },
    mkdirSync() {},
    writeFileSync: (name, data) => files.set(name, data),
    renameSync(from, to) {
      files.set(to, this.readFileSync(from));
      files.delete(from);
    },
    rmSync: (name) => files.delete(name),
  };
}

function mockIpc() {
  const handlers = new Map();
  const register = (name, handler) => handlers.set(name, handler);
  return {
    handleUi: register, onUi: register,
    call: (name, event, ...args) => handlers.get(name)(event, ...args),
  };
}

module.exports = { source, load, memoryFiles, mockIpc };
