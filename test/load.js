'use strict';

// Loads the modules of the app the way its loader does: by their path within src/js.
// The modules of the plugin are found as well.

const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', 'src', 'js');

exports.createLoader = function (mocks, globals) {
  const cache = Object.assign({}, mocks);
  const names = Object.keys(globals || {});
  return function load(name) {
    const key = name.replace(/\.js$/, '');
    if (!(key in cache)) {
      const file = [key, `lib/${key}`, `ui/${key}`, `platform/${key}`, `../../plugin/${key}`]
        .flatMap((candidate) => [`${candidate}.js`, `${candidate}.json`])
        .map((candidate) => path.join(root, candidate))
        .find((candidate) => fs.existsSync(candidate));
      if (!file) {
        throw new Error(`No such module: ${name}`);
      }
      if (file.endsWith('.json')) {
        cache[key] = JSON.parse(fs.readFileSync(file, 'utf8'));
        return cache[key];
      }
      const module = { exports: {} };
      cache[key] = module.exports;
      new Function('exports', 'module', 'require', ...names, fs.readFileSync(file, 'utf8'))(
        module.exports, module, load, ...names.map((global) => globals[global]));
      cache[key] = module.exports;
    }
    return cache[key];
  };
};
