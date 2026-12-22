// Copyright 2015 Richard Lee
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//   http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.
// A library to parse and change numeric item states such as "21.5" or "21.5 °C"

/* global module */
var exports = module.exports = {};

var stateRE = /^\s*([-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)(?:\s*([^\s\d,.:+-].*?))?\s*$/;

function decimals(number) {
  var match = /^-?\d+\.(\d+)$/.exec(number.toString());
  return match ? match[1].length : 0;
}

// returns the value and unit of a state, or undefined if it isn't a number (e.g. NULL or UNDEF)
exports.parse = function (state) {
  var match = stateRE.exec(state === undefined || state === null ? '' : state.toString());
  if (!match) {
    return undefined;
  }
  return {
    value: parseFloat(match[1]),
    unit: match[2] || ''
  };
};

exports.format = function (number) {
  return number.value + (number.unit ? ' ' + number.unit : '');
};

// returns the first of its arguments that is a number, or undefined
exports.firstNumber = function () {
  for (var idx = 0; idx < arguments.length; idx++) {
    var number = parseFloat(arguments[idx]);
    if (isFinite(number)) {
      return number;
    }
  }
  return undefined;
};

// adds delta to value, limited to min and max, either of which may be undefined
exports.add = function (value, delta, min, max) {
  // floating point math would turn 21.1 + 0.1 into 21.200000000000003
  var result = Number((value + delta).toFixed(Math.max(decimals(value), decimals(delta))));
  if (max !== undefined && result > max) {
    result = max;
  }
  if (min !== undefined && result < min) {
    result = min;
  }
  return result;
};
