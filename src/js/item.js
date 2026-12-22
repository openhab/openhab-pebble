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

// A library to communicate with items

var Util = require('util');
var Rest = require('rest');
var NumberState = require('number');
/* global module */
var exports = module.exports = {};

// Returns the type of an item without the dimension of a number, e.g. "Number" for
// "Number:Temperature", and without the suffix of openHAB 1, e.g. "NumberItem". Groups count as
// what they contain, and as "Group" if that is undefined.
exports.getType = function (item) {
  var type = item.type === 'Group' && item.groupType || item.type || '';
  return type.split(':')[0].replace(/Item$/, '');
};

// Returns the value and unit of a state of the item, or undefined if it isn't a number. The number
// of a color is its brightness, as colors consist of hue, saturation and brightness.
exports.parseNumber = function (item, state) {
  var parts = (state || '').toString().split(',');
  if (exports.getType(item) !== 'Color' || parts.length !== 3) {
    return NumberState.parse(state);
  }
  var brightness = NumberState.parse(parts[2]);
  return brightness && { value: Math.round(brightness.value), unit: '' };
};

// failure is optional, as an error is shown anyway
exports.sendCommand = function (item, command, success, failure) {
  var showError = Rest.createFailureHandler("Can't set state");
  Util.log('sending command to ' + item.name);
  Rest.postText(
    item.link,
    command,

    function () {
      item.state = command;
      success();
    },

    function (error, status, req) {
      if (failure) {
        failure();
      }
      showError(error, status, req);
    }
  );
};
