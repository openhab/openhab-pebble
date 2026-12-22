'use strict';

const test = require('node:test');
const assert = require('node:assert');
const NumberState = require('./load').createLoader()('number');

test('parses numbers with and without a unit', () => {
  assert.deepStrictEqual(NumberState.parse('21'), { value: 21, unit: '' });
  assert.deepStrictEqual(NumberState.parse('21.5 °C'), { value: 21.5, unit: '°C' });
  assert.deepStrictEqual(NumberState.parse('-3 °F'), { value: -3, unit: '°F' });
  assert.deepStrictEqual(NumberState.parse('40%'), { value: 40, unit: '%' });
  assert.deepStrictEqual(NumberState.parse('1.2E3 m³/h'), { value: 1200, unit: 'm³/h' });
});

test('rejects states that are not numbers', () => {
  for (const state of ['NULL', 'UNDEF', 'Uninitialized', 'ON', '', undefined, null, '120,50,10', '2026-12-22T10:00:00']) {
    assert.strictEqual(NumberState.parse(state), undefined, String(state));
  }
});

test('changes values without rounding errors', () => {
  assert.strictEqual(NumberState.add(21, 0.5), 21.5);
  assert.strictEqual(NumberState.add(21.1, 0.1), 21.2);
  assert.strictEqual(NumberState.add(21.5, -1), 20.5);
});

test('respects the limits, also if they are zero or negative', () => {
  assert.strictEqual(NumberState.add(29.5, 1, 5, 30), 30);
  assert.strictEqual(NumberState.add(5, -1, 5, 30), 5);
  assert.strictEqual(NumberState.add(1, -5, 0, 10), 0);
  assert.strictEqual(NumberState.add(0, -5, undefined, 10), -5);
});
