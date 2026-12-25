'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { createLoader } = require('./load');

function createStorage(options) {
  const values = {};
  if (options) {
    values['options:test'] = JSON.stringify(options);
  }
  return {
    getItem: (key) => (key in values ? values[key] : null),
    setItem: (key, value) => { values[key] = String(value); },
    removeItem: (key) => { delete values[key]; }
  };
}

// starts the settings, configuration and REST modules with the given saved options
function startConfig(options) {
  const listeners = {};
  const requests = [];
  const logs = [];
  const opened = [];
  const errors = [];
  const mocks = {
    appinfo: { uuid: 'test' },
    util: { log: (message) => logs.push(message), error: (title, message) => errors.push(message) },
    ajax: (request, success, failure) => requests.push({ ...request, success, failure }),
    'lib/safe': { warn: (message) => logs.push(message) },
    'platform/feature': { color: () => true }
  };
  const globals = {
    Pebble: { addEventListener: (type, handler) => { listeners[type] = handler; }, openURL: (url) => opened.push(url) },
    localStorage: createStorage(options)
  };
  mocks.settings = createLoader(mocks, globals)('settings/settings');
  mocks.settings.init();
  const load = createLoader(mocks, globals);
  return { Config: load('config'), Rest: load('rest'), listeners, requests, logs, opened, errors };
}

test('sends no credentials if there are none', () => {
  const { Rest, requests } = startConfig({ localUrl: 'http://openhab:8080/' });
  Rest.getJson('/rest/sitemaps', () => {}, () => {});
  assert.strictEqual(requests[0].url, 'http://openhab:8080/rest/sitemaps');
  assert.deepStrictEqual(Object.keys(requests[0].headers), ['Accept']);
  requests[0].success({});
});

test('uses separate logins for the local and the remote server', () => {
  const { Config, Rest } = startConfig({
    localUrl: 'http://openhab:8080', remoteUrl: 'https://home.myopenhab.org', apiToken: 'oh.pebble.x',
    remoteUsername: 'me@example.org', remotePassword: 'secret'
  });
  assert.deepStrictEqual(Rest.authHeaders(), { Authorization: 'Bearer oh.pebble.x' });
  Config.switchServer();
  assert.strictEqual(Config.server, 'https://home.myopenhab.org');
  assert.deepStrictEqual(Rest.authHeaders(), {
    Authorization: `Basic ${Buffer.from('me@example.org:secret').toString('base64')}`,
    'X-OPENHAB-TOKEN': 'oh.pebble.x'
  });
});

test('sends requests to the configured server only', () => {
  const { Rest } = startConfig({ localUrl: 'https://proxy.example.org/' });
  assert.strictEqual(Rest.resolve('http://192.168.1.2:8080/rest/items/Light'), 'https://proxy.example.org/rest/items/Light');
  assert.strictEqual(Rest.resolve('@evil.example.org/x'), 'https://proxy.example.org/@evil.example.org/x');
});

test('gives up on a server that does not answer', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { Rest, requests } = startConfig({ localUrl: 'http://openhab:8080', remoteUrl: 'https://example.org' });
  const results = [];
  const get = (timeout) => Rest.getJson('/rest/sitemaps', () => results.push('success'), (error) => results.push(error), timeout);
  get(5000);
  t.mock.timers.tick(5000);
  requests[0].success({});
  assert.deepStrictEqual(results, ['timeout']);
  get();
  t.mock.timers.tick(14999);
  requests[1].success({});
  t.mock.timers.tick(1);
  assert.deepStrictEqual(results, ['timeout', 'success']);
});

test('migrates the settings of 1.x', () => {
  let { Config } = startConfig({ localUrl: 'http://demo.openhab.org:8080', username: 'oh.pebble.x', password: '' });
  assert.strictEqual(Config.apiToken, 'oh.pebble.x');
  assert.strictEqual(Config.localUsername, '');
  assert.strictEqual(Config.localUrl, '');
  ({ Config } = startConfig({ localUrl: 'http://openhab:8080', username: 'me', password: 'secret' }));
  assert.strictEqual(Config.apiToken, '');
  assert.strictEqual(Config.localPassword, 'secret');
  // the login was only for the local server, so it must not be sent to myopenHAB
  assert.strictEqual(Config.remoteUsername, '');
  assert.strictEqual(Config.remoteUrl, '');
  ({ Config } = startConfig({ remoteUrl: 'https://my.example.org', username: 'me', password: 'secret' }));
  assert.strictEqual(Config.remoteUrl, 'https://my.example.org');
  assert.strictEqual(Config.remoteUsername, 'me');
  assert.strictEqual(Config.remotePassword, 'secret');
});

test('saves settings with special characters, from current and old phone apps, without logging them', () => {
  const password = '100%25 ü&"<';
  for (const encode of [(value) => value, encodeURIComponent]) {
    const { Config, listeners, logs } = startConfig({ localUrl: 'http://openhab:8080' });
    let changed = 0;
    Config.onConfigChanged = () => changed++;
    listeners.webviewclosed({ response: encode(JSON.stringify({ localUrl: 'openhab.local:8080', remotePassword: password })) });
    assert.strictEqual(changed, 1);
    assert.strictEqual(Config.localUrl, 'http://openhab.local:8080');
    assert.strictEqual(Config.remotePassword, password);
    assert.ok(!logs.join().includes('100%'));
  }
});

test('opens a self-contained settings page', () => {
  const { listeners, opened } = startConfig({ localUrl: 'http://openhab:8080', apiToken: '</script><b>' });
  listeners.showConfiguration({});
  const prefix = 'data:text/html;charset=utf-8,';
  assert.ok(opened[0].startsWith(prefix));
  const html = decodeURIComponent(opened[0].substring(prefix.length));
  assert.strictEqual(html.match(/<\/script>/g).length, 1);
  assert.ok(!/<(script|link)[^>]*(src|href)=/.test(html));
  assert.ok(html.includes('http://openhab:8080'));
});

test('declares the permissions that the phone app requires for network access and voice', () => {
  const appInfo = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '../appinfo.json')));
  assert.deepStrictEqual(appInfo.usesPermissions.map((permission) => permission.name),
    ['LocalNetwork', 'Internet', 'WatchMicrophone']);
});

test('searches for a local server only without a server and credentials for it', () => {
  const canDiscover = (options) => startConfig(options).Config.canDiscover();
  assert.strictEqual(canDiscover(), true);
  assert.strictEqual(canDiscover({ remoteUrl: 'https://home.myopenhab.org', remoteUsername: 'me', remotePassword: 'x' }), false);
  assert.strictEqual(canDiscover({ localUrl: 'http://192.168.0.4:8080' }), false);
  assert.strictEqual(canDiscover({ apiToken: 'oh.pebble.x' }), false);
  assert.strictEqual(canDiscover({ localPassword: 'secret' }), false);
  assert.strictEqual(canDiscover({ localUrl: 'https://demo.openhab.org', demoUrlMigrated: 'yes' }), false);
});

test('uses the remote server with its login if there is no local URL', () => {
  const { Config, Rest } = startConfig({ remoteUrl: 'https://home.myopenhab.org', remoteUsername: 'me', remotePassword: 'x' });
  assert.strictEqual(Config.server, 'https://home.myopenhab.org');
  assert.strictEqual(Config.isRemote, true);
  assert.ok(Rest.authHeaders().Authorization);
  Config.saveLocalUrl('http://openhabian.local:8080');
  assert.strictEqual(Config.server, 'http://openhabian.local:8080');
  assert.deepStrictEqual(Rest.authHeaders(), {});
});

test('uses myopenHAB if there is only a remote login', () => {
  const login = { remoteUsername: 'me@example.org', remotePassword: 'x' };
  let { Config, Rest } = startConfig(login);
  assert.strictEqual(Config.server, 'https://home.myopenhab.org');
  assert.strictEqual(Config.isRemote, true);
  assert.strictEqual(Config.isServerMissing, false);
  assert.match(Rest.authHeaders().Authorization, /^Basic /);
  ({ Config } = startConfig({ localUrl: 'http://openhab:8080', ...login }));
  assert.strictEqual(Config.server, 'http://openhab:8080');
  assert.strictEqual(Config.isRemote, false);
  assert.strictEqual(Config.remoteUrl, 'https://home.myopenhab.org');
  ({ Config } = startConfig({ remoteUrl: 'https://my.example.org', ...login }));
  assert.strictEqual(Config.server, 'https://my.example.org');
  ({ Config } = startConfig({ remoteUsername: 'me@example.org' }));
  assert.strictEqual(Config.isServerMissing, true);
  assert.strictEqual(Config.canDiscover(), true);
});

test('sends no credentials to the demo server if no server is set', () => {
  const { Config, Rest } = startConfig({ apiToken: 'oh.pebble.x', localUsername: 'me', localPassword: 'x' });
  assert.strictEqual(Config.isServerMissing, true);
  assert.strictEqual(Config.server, 'https://demo.openhab.org');
  assert.deepStrictEqual(Rest.authHeaders(), {});
});

test('adds a scheme to addresses, and encrypts remote connections by default', () => {
  const { Config } = startConfig({ localUrl: 'openhab:8080', remoteUrl: 'home.myopenhab.org/' });
  assert.strictEqual(Config.localUrl, 'http://openhab:8080');
  assert.strictEqual(Config.remoteUrl, 'https://home.myopenhab.org');
});

test('ignores the responses of a server that is no longer used', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { Rest, requests } = startConfig({ localUrl: 'http://openhab:8080' });
  const results = [];
  const get = () => Rest.getJson('/rest/sitemaps', () => results.push('success'), () => results.push('failure'));
  get();
  get();
  Rest.reset();
  requests[0].success({});
  t.mock.timers.tick(20000);
  assert.deepStrictEqual(results, []);
  get();
  requests[2].success({});
  assert.deepStrictEqual(results, ['success']);
});

test('explains why a request has failed', () => {
  const { Rest, errors } = startConfig({ localUrl: 'http://openhab:8080' });
  const fail = Rest.createFailureHandler("Can't fetch page");
  fail('', 401);
  fail('', 0, { _notAllowed: true });
  fail('', 0, {});
  fail('', 500, {});
  assert.match(errors[0], /^Access denied/);
  assert.match(errors[1], /^Network access is blocked/);
  assert.match(errors[2], /^Can't fetch page\. Check the URL/);
  assert.strictEqual(errors[3], "Can't fetch page (HTTP 500)");
});

test('ignores a damaged response of the settings page without logging it', () => {
  const { Config, listeners, logs } = startConfig({ localUrl: 'http://openhab:8080' });
  Config.onConfigChanged = () => assert.fail();
  listeners.webviewclosed({ response: '{"localUrl":"http://other","remotePassword":"sec=ret' });
  assert.strictEqual(Config.localUrl, 'http://openhab:8080');
  assert.strictEqual(logs.length, 1);
  assert.ok(!logs[0].includes('ret'));
});

test('chooses the colors from the settings', () => {
  assert.strictEqual(startConfig().Config.theme.background, 'white');
  assert.strictEqual(startConfig({ theme: 'dark' }).Config.theme.background, 'black');
  assert.strictEqual(startConfig({ theme: 'monochrome' }).Config.theme.statusBackground, 'black');
});
