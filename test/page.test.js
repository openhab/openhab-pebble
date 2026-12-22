'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { createLoader } = require('./load');

class Window {
  constructor() { this.handlers = {}; }
  on(type, button, handler) { this.handlers[handler ? `${type} ${button}` : type] = handler || button; }
  emit(type, event) { this.handlers[type]?.(event); }
}

class Menu extends Window {
  constructor(sections) {
    super();
    this.sections = sections;
    this.selected = [0, 0];
  }
  item(sectionIndex, itemIndex, item) { Object.assign(this.sections[sectionIndex].items[itemIndex], item); }
  selection(callback) { callback({ sectionIndex: this.selected[0], itemIndex: this.selected[1] }); }
  replaceSections(sections, ...selected) {
    this.sections = sections;
    this.selected = selected;
  }
  select(sectionIndex, itemIndex) {
    this.emit('select', { sectionIndex, itemIndex, item: this.sections[sectionIndex].items[itemIndex] });
  }
  get entries() { return this.sections.map((section) => section.items.map((item) => `${item.title}: ${item.subtitle}`)); }
}

function start(config) {
  const windows = [];
  const requests = [];
  const errors = [];
  const mocks = {
    config: { remoteUrl: '', isRemote: false, sitemap: '', ...config },
    util: {
      log() {},
      error: (title, message) => errors.push(message || title),
      arrayize: (value) => [].concat(value)
    },
    view: {
      createMenu: (sections) => new Menu(sections),
      createSection: (title, items) => ({ title, items }),
      createItemWindow(name, state, icons) {
        const window = new Window();
        Object.assign(window, { name, state, icons, setState: (newState) => { window.state = newState; } });
        return window;
      }
    },
    windowmgr: {
      push(window) {
        windows.at(-1)?.emit('hide');
        windows.push(window);
        window.emit('show');
      },
      popAll() {}
    },
    voicecommand: { dictate() {} },
    rest: {
      getJson: (url, success, failure) => requests.push({ url, success, failure }),
      getJsonOrSwitch: (url, success, failure) => requests.push({ url, success, failure }),
      postText: (url, command, success, failure) => requests.push({ url, command, success, failure }),
      createFailureHandler: (message) => () => errors.push(message)
    }
  };
  mocks.config.hasOtherServer = () => !!mocks.config.remoteUrl;
  mocks.config.saveSitemap = (name) => { mocks.config.sitemap = name; };
  mocks.config.saveSitemapList = () => {};
  mocks.config.switchServer = () => { mocks.config.isRemote = !mocks.config.isRemote; };
  return { load: createLoader(mocks), windows, requests, errors, config: mocks.config };
}

const item = (name, type, state, more) => ({ name, type, state, link: `/rest/items/${name}`, ...more });

function openPage(widgets, config) {
  const app = start(config);
  app.load('page').load('/rest/sitemaps/home/home');
  app.requests.shift().success({ widgets });
  return { ...app, menu: app.windows[0] };
}

test('shows widgets of openHAB 1 and later, and skips those it can not show', () => {
  const { menu } = openPage([
    { type: 'Text', label: 'Küche [21 °C]' },
    { type: 'Frame', label: 'Lights', widget: { type: 'Switch', label: 'Lamp', item: item('Lamp', 'SwitchItem', 'ON') } },
    { type: 'Chart', label: 'Chart' },
    { type: 'Text', label: 'Hidden', visibility: false },
    { type: 'Frame', label: 'Hidden frame', visibility: false, widgets: [{ type: 'Text', label: 'x' }] },
    { type: 'Selection', label: 'Scene', item: item('Scene', 'String', 'b'), mappings: [{ command: 'b', label: 'Bright' }] },
    { type: 'Slider', label: 'Dimmer', mappings: [], item: item('Dimmer', 'Dimmer', '40') }
  ]);
  assert.deepStrictEqual(menu.entries, [['Küche: 21 °C'], ['Lamp: ON'], ['Scene: Bright'], ['Dimmer: 40 %']]);
});

test('switches items on and off', () => {
  const commandFor = (type, state, more) => {
    const { menu, requests } = openPage([{ type: 'Switch', label: 'Lamp', mappings: [], item: item('Lamp', type, state, more) }]);
    menu.select(0, 0);
    return requests[0]?.command;
  };
  assert.strictEqual(commandFor('Switch', 'ON'), 'OFF');
  assert.strictEqual(commandFor('Switch', 'OFF'), 'ON');
  assert.strictEqual(commandFor('SwitchItem', 'Uninitialized'), 'ON');
  assert.strictEqual(commandFor('Switch', 'NULL'), 'ON');
  assert.strictEqual(commandFor('Dimmer', '40'), 'OFF');
  assert.strictEqual(commandFor('Dimmer', '0'), 'ON');
  assert.strictEqual(commandFor('Color', '120,50,40'), 'OFF');
  assert.strictEqual(commandFor('Color', '120,50,0'), 'ON');
  assert.strictEqual(commandFor('Group', 'ON', { groupType: 'Switch' }), 'OFF');
  assert.strictEqual(commandFor('String', 'ON'), undefined);
});

test('controls the brightness of a color', () => {
  const { menu, windows, requests } = openPage([{ type: 'Colorpicker', label: 'Lamp', item: item('Lamp', 'Color', '120,50,40') }]);
  assert.deepStrictEqual(menu.entries, [['Lamp: 40 %']]);
  menu.select(0, 0);
  assert.strictEqual(windows[1].state, '40 %');
  windows[1].emit('click down');
  assert.strictEqual(requests[0].command, '30');
  requests[0].success();
  assert.deepStrictEqual(menu.entries, [['Lamp: 30 %']]);
});

test('controls a rollershutter and follows its position', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const [type, itemType] of [['Switch', 'Rollershutter'], ['Slider', 'RollershutterItem']]) {
    const { menu, windows, requests } = openPage([{ type, label: 'Blind', mappings: [], item: item('Blind', itemType, '30') }]);
    menu.select(0, 0);
    const window = windows[1];
    assert.strictEqual(window.state, '30 %');
    for (const button of ['up', 'select', 'down']) {
      window.emit(`click ${button}`);
    }
    assert.deepStrictEqual(requests.map((request) => request.command), ['UP', 'STOP', 'DOWN']);
    requests.pop().success();
    requests.length = 0;
    t.mock.timers.tick(1000);
    assert.strictEqual(requests[0].url, '/rest/items/Blind');
    requests[0].success(item('Blind', 'Rollershutter', '55'));
    assert.strictEqual(window.state, '55 %');
    window.emit('hide');
  }
});

test('updates the states on a page while it is shown', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { menu, requests } = openPage([{ type: 'Text', label: 'Outside [5 °C]' }, { type: 'Text', label: 'Inside [21 °C]' }]);
  const update = (...labels) => requests.shift().success({ widgets: labels.map((label) => ({ type: 'Text', label })) });
  t.mock.timers.tick(3000);
  update('Outside [6 °C]', 'Inside');
  assert.deepStrictEqual(menu.entries, [['Outside: 6 °C'], ['Inside: ']]);
  // widgets can appear and disappear
  t.mock.timers.tick(3000);
  update('Outside [6 °C]');
  assert.deepStrictEqual(menu.entries, [['Outside: 6 °C']]);
  // less often if nothing changes for two minutes or the server can't be reached
  for (let i = 0; i < 40; i++) {
    t.mock.timers.tick(3000);
    if (i % 2) {
      requests.shift().failure();
    } else {
      update('Outside [6 °C]');
    }
  }
  t.mock.timers.tick(9999);
  assert.strictEqual(requests.length, 0);
  t.mock.timers.tick(1);
  update('Outside [8 °C]');
  t.mock.timers.tick(3000);
  assert.strictEqual(requests.length, 1);
  // a late response to a page that is no longer shown
  menu.emit('hide');
  update('Outside [7 °C]');
  assert.deepStrictEqual(menu.entries, [['Outside: 8 °C']]);
  t.mock.timers.tick(100000);
  assert.strictEqual(requests.length, 0);
  menu.emit('show');
  t.mock.timers.tick(500);
  assert.strictEqual(requests.length, 1);
});

test('switches between the local and the remote server if one can not be reached', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const widgets = [{ type: 'Text', label: 'Outside [5 °C]' }];
  const { requests, config } = openPage(widgets, { remoteUrl: 'https://example.org' });
  for (const isRemote of [true, false]) {
    t.mock.timers.tick(3000);
    requests.shift().failure();
    assert.strictEqual(config.isRemote, isRemote);
    t.mock.timers.tick(3000);
    requests.shift().success({ widgets });
    assert.strictEqual(config.isRemote, isRemote);
  }
  // there is only one server
  const app = openPage(widgets);
  t.mock.timers.tick(3000);
  app.requests.shift().failure();
  assert.strictEqual(app.config.isRemote, false);
});

test('keeps the selected entry if others appear or disappear', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const id of [(name) => name, () => undefined]) {
    const frame = (...names) => ({
      type: 'Frame', label: 'Frame', widgets: names.map((name) => ({ type: 'Text', label: `${name} [${Math.random()}]`, widgetId: id(name) }))
    });
    const { menu, requests } = openPage([frame('a', 'b')]);
    menu.selected = [0, 1];
    for (const [widgets, selected] of [
      [[frame('a', 'c', 'b')], [0, 2]],
      [[{ type: 'Text', label: 'new', widgetId: id('new') }, frame('a', 'b')], [1, 1]],
      [[frame('a')], [0, 0]]
    ]) {
      t.mock.timers.tick(3000);
      requests.shift().success({ widgets });
      assert.deepStrictEqual(menu.selected, selected);
    }
    menu.emit('hide');
  }
});

test('does not show an outdated state after a command', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const widget = (state) => ({ type: 'Switch', label: 'Lamp', mappings: [], item: item('Lamp', 'Switch', state) });
  const { menu, requests } = openPage([widget('OFF')]);
  t.mock.timers.tick(3000);
  menu.select(0, 0);
  const [poll, command] = requests.splice(0);
  command.success();
  poll.success({ widgets: [widget('OFF')] });
  assert.deepStrictEqual(menu.entries, [['Lamp: ON']]);
  t.mock.timers.tick(1000);
  assert.strictEqual(requests.length, 1);
});

const sitemap = (name) => ({ name, label: name, homepage: { link: `/rest/sitemaps/${name}/${name}` } });

test('opens the configured or only sitemap, or lets the user choose', () => {
  const open = (config, sitemaps) => {
    const { load, requests, windows, errors } = start(config);
    load('sitemap').load();
    requests.shift().success(sitemaps);
    return requests[0]?.url || windows[0]?.entries.flat().length || errors[0];
  };
  assert.strictEqual(open({}, [sitemap('a')]), '/rest/sitemaps/a/a');
  assert.strictEqual(open({}, { sitemap: sitemap('a') }), '/rest/sitemaps/a/a');
  assert.strictEqual(open({ sitemap: 'b' }, [sitemap('a'), sitemap('b')]), '/rest/sitemaps/b/b');
  assert.strictEqual(open({ sitemap: 'c' }, [sitemap('a'), sitemap('b')]), 2);
  assert.strictEqual(open({ sitemap: 'c' }, [sitemap('a')]), '/rest/sitemaps/a/a');
  assert.strictEqual(open({}, [sitemap('a'), sitemap('b')]), 2);
  assert.match(open({}, []), /^Create a sitemap/);
});

test('finds the configured sitemap by its label or in another case, and corrects the setting', () => {
  const sitemaps = [{ ...sitemap('default'), label: 'Smartnest' }, { ...sitemap('uicomponents_auto'), label: 'Default' }];
  for (const [entered, name] of [
    ['default', 'default'], ['Smartnest', 'default'], ['smartnest ', 'default'], ['DEFAULT', 'default'],
    ['auto', 'uicomponents_auto'], ['uicomponents_auto', 'uicomponents_auto']
  ]) {
    const { load, requests, config } = start({ sitemap: entered });
    load('sitemap').load();
    requests.shift().success(sitemaps);
    assert.strictEqual(requests[0].url, `/rest/sitemaps/${name}/${name}`, entered);
    assert.strictEqual(config.sitemap, name);
  }
});

test('asks for the sitemap only once', () => {
  const { load, requests, windows, config } = start();
  const { load: open } = load('sitemap');
  open();
  requests.shift().success([sitemap('a'), sitemap('b')]);
  windows[0].select(0, 1);
  assert.strictEqual(config.sitemap, 'b');
  assert.strictEqual(requests.shift().url, '/rest/sitemaps/b/b');
  open();
  requests.shift().success([sitemap('a'), sitemap('b')]);
  assert.strictEqual(requests.shift().url, '/rest/sitemaps/b/b');
  // the setting must survive if the server hasn't loaded all sitemaps yet
  open();
  requests.shift().success([sitemap('a')]);
  assert.strictEqual(config.sitemap, 'b');
});

test('tries the remote server once, even if it has the same address', () => {
  const { load, requests, errors, config } = start({ server: 'https://a.example', localUrl: 'https://a.example', remoteUrl: 'https://a.example' });
  load('sitemap').load();
  requests[0].failure('', 401);
  assert.strictEqual(config.isRemote, true);
  requests[1].failure('', 401);
  assert.strictEqual(requests.length, 2);
  assert.deepStrictEqual(errors, ["Can't fetch sitemaps"]);
});
