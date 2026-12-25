'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { createLoader } = require('./load');

const openHab = { version: '8', links: [{ type: 'items', url: 'http://openhabian.local:8080/rest/items' }] };
const router = { status: 401, responseText: '' };
const server = { status: 200, responseText: JSON.stringify(openHab) };

// answers returns the response for a URL, or nothing if there is none. It may have a delay.
function start(answers, search) {
  const urls = [];
  const results = [];
  const stats = { maxOpen: 0, aborted: 0 };
  let open = 0;
  class XMLHttpRequest {
    open(method, url) { this.url = url; }
    setRequestHeader(name) { assert.strictEqual(name, 'Accept'); }
    send() {
      urls.push(this.url);
      stats.maxOpen = Math.max(stats.maxOpen, ++open);
      const answer = answers(this.url);
      const respond = () => {
        if (!this.isAborted) {
          this.readyState = 4;
          Object.assign(this, answer);
          open--;
          this.onreadystatechange();
        }
      };
      if (answer?.delay) {
        setTimeout(respond, answer.delay);
      } else if (answer) {
        respond();
      }
    }
    abort() { this.isAborted = true; open--; stats.aborted++; }
  }
  const Rest = { isBlocked: (req) => !!req._notAllowed };
  const Discovery = createLoader({ util: { log() {} }, rest: Rest }, { XMLHttpRequest })('discovery');
  const cancel = search(Discovery, (url, isBlocked) => results.push(isBlocked ? 'blocked' : url));
  return { urls, results, stats, cancel };
}

const find = (answers) => start(answers, (Discovery, callback) => Discovery.find(callback));

function scan(answers) {
  const networks = [];
  return {
    ...start(answers, (Discovery, callback) => Discovery.scan((network) => networks.push(network), callback)),
    networks
  };
}

function runTimers(t) {
  for (let elapsed = 0; elapsed < 240000; elapsed += 500) {
    t.mock.timers.tick(500);
  }
}

test('finds the openHAB server that answers, and ignores others', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { urls, results } = find((url) => url.includes('openhabian') ? server : { status: 200, responseText: '{"hello":"world"}' });
  runTimers(t);
  assert.deepStrictEqual(urls, ['http://openhab.local:8080/rest/', 'http://openhabian.local:8080/rest/']);
  assert.deepStrictEqual(results, ['http://openhabian.local:8080']);
});

test('stops searching if nobody answers', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { results, stats } = find(() => null);
  t.mock.timers.tick(3999);
  assert.deepStrictEqual(results, []);
  runTimers(t);
  assert.deepStrictEqual(results, [undefined]);
  assert.strictEqual(stats.aborted, 2);
});

test('reports that the phone app blocks requests', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const blocked = () => ({ status: 0, responseText: '', _notAllowed: true });
  for (const search of [find, scan]) {
    const { urls, results } = search(blocked);
    runTimers(t);
    assert.deepStrictEqual(results, ['blocked']);
    assert.ok(urls.every((url) => !/\d:8080/.test(url)));
  }
});

test('scans only the network whose router answers', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { urls, networks, results, stats } = scan((url) => ({
    'http://192.168.42.1/': router,
    'http://192.168.42.3:8080/rest/': { status: 200, responseText: '<html>' },
    'http://192.168.42.77:8080/rest/': server,
    'http://192.168.0.77:8080/rest/': server
  })[url]);
  runTimers(t);
  assert.deepStrictEqual(results, ['http://192.168.42.77:8080']);
  assert.deepStrictEqual(networks, ['192.168.42.x']);
  assert.ok(urls.filter((url) => url.includes(':8080')).every((url) => url.startsWith('http://192.168.42.')));
  assert.ok(stats.maxOpen <= 40);
});

test('looks for further routers if the first network has no openHAB', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { networks, results } = scan((url) => ({
    'http://192.168.0.1/': router, 'http://192.168.0.254/': router,
    'http://192.168.9.254/': router, 'http://192.168.9.5:8080/rest/': server
  })[url]);
  runTimers(t);
  assert.deepStrictEqual(networks, ['192.168.0.x', '192.168.9.x']);
  assert.deepStrictEqual(results, ['http://192.168.9.5:8080']);
});

test('finds the home network of a FRITZ!Box, which also answers in its guest network', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const answer of [{ ...router, delay: 1800 }, undefined]) {
    const { networks, results } = scan((url) => ({
      'http://192.168.0.1/': answer, 'http://192.168.179.1/': router,
      'http://192.168.0.4:8080/rest/': { ...server, delay: 1800 }
    })[url]);
    runTimers(t);
    assert.deepStrictEqual(networks, ['192.168.0.x']);
    assert.deepStrictEqual(results, ['http://192.168.0.4:8080']);
  }
});

test('scans the common networks if only a router further away answers', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { networks, results } = scan((url) => ({
    'http://192.168.1.1/': router, 'http://192.168.178.20:8080/rest/': server
  })[url]);
  runTimers(t);
  assert.deepStrictEqual(networks, ['192.168.1.x', '192.168.0.x', '192.168.178.x']);
  assert.deepStrictEqual(results, ['http://192.168.178.20:8080']);
});

test('scans the common networks if no router answers, even if requests fail at once', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const answers of [() => null, () => ({ status: 0, responseText: '' })]) {
    const { urls, networks, results } = scan(answers);
    runTimers(t);
    assert.strictEqual(new Set(urls).size, urls.length);
    assert.strictEqual(urls.filter((url) => url.includes(':8080')).length, 5 * 254);
    assert.strictEqual(networks.length, 5);
    assert.deepStrictEqual(results, [undefined]);
  }
});

test('gives up if every address answers', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { networks, results } = scan(() => router);
  runTimers(t);
  assert.strictEqual(networks.length, 5);
  assert.deepStrictEqual(results, [undefined]);
});

test('stops a scan that is cancelled and closes its connections', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { urls, results, stats, cancel } = scan(() => null);
  t.mock.timers.tick(500);
  cancel();
  const started = urls.length;
  assert.ok(started > 0);
  assert.strictEqual(stats.aborted, started);
  runTimers(t);
  assert.strictEqual(urls.length, started);
  assert.deepStrictEqual(results, []);
});
