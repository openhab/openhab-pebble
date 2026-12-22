'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { createLoader } = require('./load');

// Opens the window for a widget. Commands are answered at once, or by calling answer().
function open(kind, widget, isSlow) {
  const handlers = {};
  const commands = [];
  const states = [];
  const answers = [];
  let changes = 0;
  let refresh;
  const load = createLoader({
    view: {
      createItemWindow: (name, state) => ({
        setState: (newState) => states.push(newState),
        on: (type, button, handler) => { handlers[`${type} ${button}`] = handler; }
      })
    },
    windowmgr: { push() {} },
    refresh: {
      create(window, url, onData) {
        refresh = (state) => onData({ state });
        return () => {};
      }
    },
    item: {
      ...createLoader({ util: {}, rest: {} })('item'),
      sendCommand(item, command, success, failure) {
        commands.push(command);
        answers.push((isFailure) => {
          if (isFailure) {
            failure();
            return;
          }
          item.state = command;
          success();
        });
        if (!isSlow) {
          answers.pop()();
        }
      }
    }
  });
  load('setpoint')[kind]('Test', widget, () => changes++);
  return {
    press: (button) => handlers[button](),
    answer: (isFailure) => answers.shift()(isFailure),
    refresh: (state) => refresh(state),
    canRefresh: () => !!refresh,
    commands,
    states,
    countChanges: () => changes
  };
}

test('changes a temperature by its step and keeps the unit', () => {
  const { press, commands } = open('number', {
    minValue: 5, maxValue: 22, step: 0.5, item: { type: 'Number:Temperature', state: '21 °C' }
  });
  press('click up');
  press('click up');
  press('click up');
  press('click down');
  press('longClick down');
  assert.deepStrictEqual(commands, ['21.5 °C', '22 °C', '22 °C', '21.5 °C', '16.5 °C']);
});

test('shows the unit of the sitemap, but does not send it if the item has none', () => {
  for (const [label, shown] of [['Soll [21,0 °C]', '22 °C'], ['Soll [21.0°C]', '22 °C'], ['Soll [21.0]', '22'], ['Soll', '22']]) {
    const { press, commands, states } = open('number', { label, item: { type: 'Number', state: '21' } });
    press('click up');
    assert.deepStrictEqual(states, [shown]);
    assert.deepStrictEqual(commands, ['22']);
  }
  const { press, commands, states } = open('number', { label: 'Soll [70 °F]', state: '70 °F', item: { type: 'Number:Temperature', state: '21.1 °C' } });
  press('click up');
  assert.deepStrictEqual(states, ['71 °F']);
  assert.deepStrictEqual(commands, ['71 °F']);
});

test('supports the limits of openHAB 1', () => {
  const { press, commands } = open('number', { min: '4', max: '5', step: '1', item: { type: 'NumberItem', state: '5' } });
  press('click up');
  press('longClick down');
  assert.deepStrictEqual(commands, ['5', '4']);
});

test('prefers the unit shown in the sitemap', () => {
  const widget = { state: '70 °F', item: { type: 'Number:Temperature', state: '21.1 °C' } };
  const { press, commands } = open('number', widget);
  press('click up');
  assert.deepStrictEqual(commands, ['71 °F']);
  assert.strictEqual(widget.state, '71 °F');
});

test('starts from the minimum if there is no value yet', () => {
  const { press, commands } = open('number', { minValue: 5, item: { type: 'Number', state: 'NULL' } });
  press('click up');
  press('click up');
  assert.deepStrictEqual(commands, ['5', '6']);
});

test('dims and toggles a color item by its brightness', () => {
  const { press, commands } = open('dimmer', { item: { type: 'Color', state: '120.2,50,39.6' } });
  press('click up');
  press('click select');
  press('click select');
  assert.deepStrictEqual(commands, ['50', '0', '100']);
});

test('switches a dimmer off even if its slider starts at a higher value', () => {
  const { press, commands } = open('dimmer', { minValue: 10, maxValue: 80, item: { type: 'Dimmer', state: '50' } });
  press('click select');
  press('click select');
  press('click select');
  press('click up');
  assert.deepStrictEqual(commands, ['0', '80', '0', '10']);
});

test('changes a dimmer by ten percent unless the sitemap has a step', () => {
  const state = () => ({ item: { type: 'Dimmer', state: '45' } });
  let { press, commands } = open('dimmer', state());
  press('click up');
  press('click down');
  press('longClick up');
  press('longClick down');
  assert.deepStrictEqual(commands, ['55', '45', '100', '0']);
  ({ press, commands } = open('dimmer', { step: 5, ...state() }));
  press('click up');
  assert.deepStrictEqual(commands, ['50']);
});

test('counts every press, but sends one command at a time', () => {
  const { press, answer, commands, states, countChanges } = open('number', { item: { type: 'Number', state: '20' } }, true);
  press('click up');
  press('click up');
  press('click up');
  assert.deepStrictEqual(states, ['21', '22', '23']);
  assert.deepStrictEqual(commands, ['21']);
  answer();
  assert.deepStrictEqual(commands, ['21', '23']);
  assert.strictEqual(countChanges(), 0);
  answer();
  assert.deepStrictEqual(commands, ['21', '23']);
  assert.strictEqual(countChanges(), 1);
});

test('shows changes from elsewhere, unless a command is on its way', () => {
  const { press, answer, refresh, commands, states } = open('number', { label: 'Soll [20 °C]', item: { type: 'Number', state: '20' } }, true);
  assert.strictEqual(refresh('20'), false);
  assert.strictEqual(refresh('18'), true);
  press('click up');
  assert.strictEqual(refresh('18'), false);
  answer();
  press('click up');
  // the command fails, so the value goes back to what the server has
  answer(true);
  assert.strictEqual(refresh('19'), true);
  press('click down');
  assert.deepStrictEqual(states, ['18 °C', '19 °C', '20 °C', '19 °C', '18 °C']);
  assert.deepStrictEqual(commands, ['19', '20', '18']);
});

test('does not mix up the units of the item and the sitemap', () => {
  assert.strictEqual(open('number', { state: '70 °F', item: { type: 'Number:Temperature', state: '21.1 °C' } }).canRefresh(), false);
});
