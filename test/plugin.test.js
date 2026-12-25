'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { createLoader } = require('./load');

const root = path.join(__dirname, '..');
const appinfo = JSON.parse(fs.readFileSync(path.join(root, 'appinfo.json'), 'utf8'));
const LOCAL = 'http://192.168.0.4:8080';
const REMOTE = 'https://home.myopenhab.org';
const shared = { localUrl: LOCAL, shareWithApps: 'on' };

function item(name, type, state, semantic, relations, more) {
  return {
    name, type, state, label: name.replace(/_/g, ' '),
    ...(semantic && { metadata: { semantics: { value: semantic, config: relations || {} } } }), ...more
  };
}

const createItems = () => [
  item('Kitchen', 'Group', 'NULL', 'Location_Indoor_Room_Kitchen'),
  item('Bath', 'Group', 'NULL', 'Location_Indoor_Room_Bathroom'),
  // a color light with a separate dimmer and color temperature
  item('Lamp', 'Group', 'NULL', 'Equipment_LightSource_Lamp', { hasLocation: 'Kitchen' }),
  item('Lamp_Color', 'Color', '120,100,30.4', 'Point_Control', { isPointOf: 'Lamp', relatesTo: 'Property_Color' }),
  item('Lamp_Dimmer', 'Dimmer', '30', 'Point_Control', { isPointOf: 'Lamp', relatesTo: 'Property_Brightness' }),
  item('Lamp_White', 'Dimmer', '80', 'Point_Control', { isPointOf: 'Lamp', relatesTo: 'Property_ColorTemperature' }),
  // equipment without points, with the class that older versions of openHAB use
  item('Ceiling', 'Dimmer', '70', 'Equipment_Lightbulb', { hasLocation: 'Kitchen' }),
  // a point without equipment, and one that can't be controlled
  item('Mirror', 'Switch', 'OFF', 'Point_Control_Switch', { hasLocation: 'Bath', relatesTo: 'Property_Light' }),
  item('Sky', 'Switch', 'ON', 'Point_Control', { relatesTo: 'Property_Light' }, { stateDescription: { readOnly: true } }),
  item('Garage', 'Switch', 'NULL', 'Equipment_LightSource'),
  item('Pump', 'Switch', 'ON', 'Point_Control_Switch', { relatesTo: 'Property_Power' }),
  item('Not_in_the_model', 'Switch', 'ON'),
  item('Heating', 'Group', 'NULL', 'Equipment_HVAC', { hasLocation: 'Bath' }),
  item('Temperature', 'Number:Temperature', '21.4567 °C', 'Point_Measurement', { isPointOf: 'Heating', relatesTo: 'Property_Temperature' }),
  item('Humidity', 'Number', '55', 'Point_Measurement', { hasLocation: 'Bath', relatesTo: 'Property_Humidity' },
    { stateDescription: { pattern: '%d %%' } }),
  item('Window', 'Contact', 'OPEN', 'Equipment_Window', { hasLocation: 'Bath' }),
  item('Mode', 'String', 'eco', 'Point_Status', { hasLocation: 'Bath', relatesTo: 'Property_Mode' },
    { stateDescription: { options: [{ value: 'eco', label: 'Economy' }] } }),
  item('Seen', 'DateTime', '2026-12-25T20:00:00.000+0100', 'Point_Status', { relatesTo: 'Property_Timestamp' }),
  item('Broken', 'Number', 'UNDEF', 'Point_Measurement', { relatesTo: 'Property_LowBattery' })
];

// Runs the plugin for one request, as the phone does. The servers are functions by address that
// return a status, a promise, or an error to throw.
function createPhone(options, { items = createItems(), servers = { [LOCAL]: () => 200 } } = {}) {
  const storage = { [`options:${appinfo.uuid}`]: JSON.stringify(options) };
  const requests = [];
  async function fetch(url, init) {
    const { origin, pathname } = new URL(url);
    requests.push({ ...init, url, origin, pathname });
    const status = servers[origin] ? await servers[origin](init, pathname) : new TypeError('network');
    if (status instanceof Error) {
      throw status;
    }
    // a server can answer with a text, too
    const { code, body } = typeof status === 'object' ? status : { code: status, body: JSON.stringify(items) };
    return { ok: code === 200, status: code, json: async () => JSON.parse(body), text: async () => body };
  }
  async function run(kind, request) {
    const handlers = {};
    let answer;
    const answerOnce = (value) => {
      assert.strictEqual(answer, undefined);
      answer = value;
    };
    createLoader({ appinfo }, {
      fetch,
      localStorage: {
        getItem: (key) => (key in storage ? storage[key] : null),
        setItem: (key, value) => { storage[key] = String(value); },
        removeItem: (key) => { delete storage[key]; }
      },
      Pebble: {
        registerSourceHandler: (handler) => { handlers.source = handler; },
        registerActionHandler: (handler) => { handlers.action = handler; }
      }
    })('plugin');
    await handlers[kind](request, {
      data: answerOnce, ok: (value) => answerOnce({ ok: true, ...value }), error: (code, message) => answerOnce({ code, message })
    });
    return answer;
  }
  return {
    requests, storage,
    read: (kind, category = 'home') => run('source', { category, item: kind }),
    invoke: (action, args) => run('action', { action, args }),
    commands: () => requests.filter(({ method }) => method === 'POST').map(({ pathname, body }) => `${pathname.split('/').pop()}=${body}`)
  };
}

const describe = ({ instances }) => instances.map(({ instanceId, properties: { name, on, brightness } }) =>
  [instanceId, name.shortText.text, on.boolean.value, on.shortText.text, brightness.numericValue.value, brightness.shortText.text].join('|'));

test('finds the lights in the semantic model, sorted by room', async () => {
  const phone = createPhone(shared);
  assert.deepStrictEqual(describe(await phone.read('light')), [
    'Mirror|Mirror|false|Off|0|Off', 'Ceiling|Ceiling|true|On|70|70%', 'Lamp_Color|Lamp|true|On|30|30%', 'Garage|Garage|false|--|0|--'
  ]);
  assert.deepStrictEqual(describe(await phone.read('room_lights')), ['Bath|Bath|false|Off|0|Off', 'Kitchen|Kitchen|true|On|50|50%']);
  assert.deepStrictEqual(describe(await phone.read('home_lights')), ['home|Home|true|On|50|50%']);
});

test('names the lights of equipment that has several', async () => {
  const items = ['Left', 'Right'].map((name) => item(name, 'Switch', 'ON', 'Point_Control', { isPointOf: 'Lamp' }));
  const phone = createPhone(shared, { items: [...items, item('Lamp', 'Group', 'NULL', 'Equipment_LightSource')] });
  assert.deepStrictEqual(describe(await phone.read('light')), ['Left|Lamp Left|true|On|100|100%', 'Right|Lamp Right|true|On|100|100%']);
});

test('reads sensors with their units', async () => {
  const { instances } = await createPhone(shared).read('sensor');
  const byId = Object.fromEntries(instances.map(({ instanceId, properties }) => [instanceId, properties]));
  assert.deepStrictEqual(Object.keys(byId), ['Temperature', 'Humidity', 'Mode', 'Window', 'Broken', 'Seen']);
  assert.deepStrictEqual(byId.Temperature, {
    name: { shortText: { text: 'Heating Temperature' } }, room: { shortText: { text: 'Bath' } }, kind: { shortText: { text: 'temperature' } },
    value: { numericValue: { value: 21.4567, unit: '°C' }, shortText: { text: '21.5°C' }, longText: { text: '21.5°C' } }
  });
  assert.deepStrictEqual(byId.Humidity.value.numericValue, { value: 55, unit: '%', min: 0, max: 100 });
  assert.strictEqual(byId.Humidity.value.shortText.text, '55%');
  assert.deepStrictEqual(byId.Window.value, { boolean: { value: true }, shortText: { text: 'Open' }, longText: { text: 'Open' } });
  assert.strictEqual(byId.Window.kind.shortText.text, 'window');
  assert.strictEqual(byId.Mode.value.shortText.text, 'Economy');
  assert.deepStrictEqual(byId.Seen.value, { timestamp: { value: Date.UTC(2026, 11, 25, 19) / 1000 } });
  assert.deepStrictEqual(byId.Broken, {
    name: { shortText: { text: 'Broken' } }, value: { shortText: { text: '--' } }, kind: { shortText: { text: 'low_battery' } }
  });
});

test('offers exactly what the manifest declares', async () => {
  const phone = createPhone(shared);
  for (const source of appinfo.plugin.sources) {
    for (const kind of source.items) {
      for (const { properties } of (await phone.read(kind)).instances) {
        for (const [name, shapes] of Object.entries(properties)) {
          Object.keys(shapes).forEach((shape) => assert.ok(source.properties[name].includes(shape), `${kind}/${name}/${shape}`));
        }
      }
    }
  }
  assert.strictEqual((await phone.read('other')).code, 'PLUGIN_UNAVAILABLE');
  assert.strictEqual((await phone.read('light', 'weather')).code, 'PLUGIN_UNAVAILABLE');
});

test('controls lights, rooms and the home', async () => {
  for (const [action, args, commands, text] of [
    ['set_on', { item: 'light', instanceId: 'Mirror', on: true }, ['Mirror=ON'], 'Mirror: On'],
    ['set_on', { instanceId: 'Kitchen', on: false }, ['Ceiling=OFF', 'Lamp_Color=OFF'], 'Kitchen: Off'],
    ['toggle', { instanceId: 'Kitchen' }, ['Ceiling=OFF', 'Lamp_Color=OFF'], 'Kitchen: Off'],
    ['toggle', { instanceId: 'Mirror' }, ['Mirror=ON'], 'Mirror: On'],
    ['set_brightness', { item: 'home_lights', instanceId: 'home', percent: 40 },
      ['Mirror=ON', 'Ceiling=40', 'Lamp_Color=40', 'Garage=ON'], 'Home: 40%'],
    ['set_brightness', { instanceId: 'Mirror', percent: 0 }, ['Mirror=OFF'], 'Mirror: 0%']
  ]) {
    const phone = createPhone(shared);
    const result = await phone.invoke(action, args);
    assert.strictEqual(result.text, text);
    assert.deepStrictEqual(result.refreshed, ['home/light', 'home/room_lights', 'home/home_lights']);
    assert.deepStrictEqual(phone.commands(), commands);
  }
});

test('only sends commands to lights', async () => {
  for (const [action, args] of [
    ['set_on', { instanceId: 'Pump', on: false }], ['set_on', { instanceId: 'Sky', on: false }], ['set_on', { item: 'room_lights', instanceId: 'Mirror', on: true }],
    ['set_on', { instanceId: 'Mirror' }], ['set_brightness', { instanceId: 'Ceiling', percent: 101 }], ['other', { instanceId: 'Mirror' }], ['toggle']
  ]) {
    const phone = createPhone(shared);
    assert.strictEqual((await phone.invoke(action, args)).code, 'INVALID_ARGS');
    assert.deepStrictEqual(phone.commands(), []);
  }
});

test('reports lights that did not respond', async () => {
  const failFor = (names) => createPhone(shared, { servers: { [LOCAL]: (init, pathname) => (names.some((name) => pathname.endsWith(name)) ? 500 : 200) } });
  assert.strictEqual((await failFor(['Ceiling']).invoke('toggle', { instanceId: 'Kitchen' })).message, "1 of 2 lights didn't respond.");
  assert.strictEqual((await failFor(['Mirror']).invoke('toggle', { instanceId: 'Mirror' })).message, 'openHAB answered with HTTP 500.');
});

test('does nothing unless the user shares openHAB with other apps', async () => {
  for (const options of [{ localUrl: LOCAL }, { localUrl: LOCAL, shareWithApps: 'off' }, null]) {
    const phone = createPhone(options);
    assert.strictEqual((await phone.read('light')).code, 'PERMISSION_DENIED');
    assert.strictEqual((await phone.invoke('toggle', { instanceId: 'Mirror' })).code, 'PERMISSION_DENIED');
    assert.strictEqual(phone.requests.length, 0);
  }
  // in contrast to the app, the plugin must not fall back to the demo server
  assert.strictEqual((await createPhone({ shareWithApps: 'on' }).read('light')).code, 'AUTH_REQUIRED');
});

const missing = { code: 404, body: '{"error":{"message":"Item VoiceCommand does not exist!"}}' };
// answers requests to the item VoiceCommand and to the interpreter
const createInterpreter = (item, interpreter) => ({
  servers: { [LOCAL]: (init, pathname) => (pathname === '/rest/items/VoiceCommand' ? item : interpreter) }
});

test('passes commands on to the item or the interpreter, and returns the answer', async () => {
  const options = { localUrl: LOCAL, acceptCommands: 'on' };
  let phone = createPhone(options, createInterpreter(missing, { code: 200, body: 'Es sind 21 °C.' }));
  const result = await phone.invoke('ask', { text: ' Wie warm ist es im Büro? ' });
  assert.strictEqual(result.text, 'Es sind 21 °C.');
  assert.strictEqual(JSON.parse(result.semanticResult).body, 'Es sind 21 °C.');
  assert.deepStrictEqual(phone.requests.map(({ method, pathname, body }) => [method, pathname, body]), [
    ['POST', '/rest/items/VoiceCommand', 'Wie warm ist es im Büro?'], ['POST', '/rest/voice/interpreters', 'Wie warm ist es im Büro?']
  ]);
  phone = createPhone(options, createInterpreter({ code: 200, body: '' }));
  assert.strictEqual((await phone.invoke('ask', { text: 'Licht an' })).text, 'Sent to openHAB.');
  assert.strictEqual(phone.requests.length, 1);
});

test('explains why a command failed, and never sends it twice', async () => {
  const options = { localUrl: LOCAL, acceptCommands: 'on' };
  for (const [item, interpreter, code, message, count] of [
    [missing, { code: 400, body: '{"error":{"message":"Nicht verstanden."}}' }, 'UNKNOWN', /^Nicht verstanden\.$/, 2],
    [missing, { code: 400, body: 'Bad Request' }, 'UNKNOWN', /HTTP 400/, 2],
    [missing, { code: 404, body: '' }, 'UNKNOWN', /default interpreter/, 2],
    [missing, 401, 'AUTH_REQUIRED', /denied/, 2],
    [500, 200, 'UNKNOWN', /HTTP 500/, 1],
    [new TypeError('network'), 200, 'PLUGIN_UNAVAILABLE', /reached/, 1]
  ]) {
    const phone = createPhone(options, createInterpreter(item, interpreter));
    const result = await phone.invoke('ask', { text: 'Licht an' });
    assert.strictEqual(result.code, code);
    assert.match(result.message, message);
    assert.strictEqual(phone.requests.length, count);
  }
  for (const args of [undefined, {}, { text: ' ' }, { text: 5 }]) {
    const phone = createPhone(options);
    assert.strictEqual((await phone.invoke('ask', args)).code, 'INVALID_ARGS');
    assert.strictEqual(phone.requests.length, 0);
  }
});

test('only accepts commands if the user has turned that on separately', async () => {
  const phone = createPhone(shared);
  assert.strictEqual((await phone.invoke('ask', { text: 'Licht an' })).code, 'PERMISSION_DENIED');
  assert.strictEqual(phone.requests.length, 0);
  assert.strictEqual((await createPhone({ localUrl: LOCAL, acceptCommands: 'on' }).read('light')).code, 'PERMISSION_DENIED');
});

test('remembers the server if it only lacks the item VoiceCommand', async () => {
  const servers = { [LOCAL]: () => new Promise(() => {}), [REMOTE]: (init, pathname) => (pathname === '/rest/items/VoiceCommand' ? missing : 200) };
  const phone = createPhone({ localUrl: LOCAL, remoteUrl: REMOTE, acceptCommands: 'on' }, { servers });
  await phone.invoke('ask', { text: 'Licht an' });
  assert.ok('plugin:server' in phone.storage);
});

test('uses the server that answers, and sends each its own login', async () => {
  const options = { ...shared, apiToken: 'oh.x', remoteUsername: 'me', remotePassword: 'secret' };
  // the local server doesn't answer at all, as when the user isn't at home
  const servers = { [LOCAL]: () => new Promise(() => {}), [REMOTE]: () => 200 };
  const phone = createPhone(options, { servers });
  assert.strictEqual((await phone.read('light')).instances.length, 4);
  const describeRequests = () => phone.requests.splice(0).map(({ origin, pathname, headers }) => `${origin}${pathname} ${headers.Authorization}`);
  const basic = `Basic ${Buffer.from('me:secret').toString('base64')}`;
  assert.deepStrictEqual(describeRequests(), [`${LOCAL}/rest/ Bearer oh.x`, `${REMOTE}/rest/ ${basic}`, `${REMOTE}/rest/items ${basic}`]);
  // it remembers the server for a while
  await phone.read('light');
  assert.deepStrictEqual(describeRequests(), [`${REMOTE}/rest/items ${basic}`]);
  phone.storage['plugin:server'] = JSON.stringify({ url: REMOTE, time: Date.now() - 61000 });
  await phone.read('light');
  assert.strictEqual(describeRequests().length, 3);
  // and looks for another one after an error
  servers[REMOTE] = () => 502;
  await phone.read('light');
  assert.ok(!('plugin:server' in phone.storage));
});

test('explains errors without revealing the address', async () => {
  const notAllowed = Object.assign(new Error(`${LOCAL} blocked`), { name: 'NotAllowedError' });
  for (const [status, code] of [[401, 'AUTH_REQUIRED'], [notAllowed, 'PERMISSION_DENIED'], [new TypeError(LOCAL), 'PLUGIN_UNAVAILABLE'], [500, 'UNKNOWN']]) {
    const result = await createPhone(shared, { servers: { [LOCAL]: () => status } }).read('light');
    assert.strictEqual(result.code, code);
    assert.ok(!result.message.includes('192.168'));
  }
  // a refused login says more than a server that can't be reached
  const phone = createPhone({ ...shared, remoteUrl: REMOTE }, { servers: { [LOCAL]: () => new TypeError('network'), [REMOTE]: () => 401 } });
  assert.strictEqual((await phone.read('light')).code, 'AUTH_REQUIRED');
});
