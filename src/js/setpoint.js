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

// A library to display a setpoint window

var View = require('view');
var WindowMgr = require('windowmgr');
var Item = require('item');
var Label = require('label');
var NumberState = require('number');
var Refresh = require('refresh');
/* global module */
var exports = module.exports = {};

// how much a dimmer changes in percent if the sitemap doesn't say so
var DIMMER_STEP = 10;

function show(itemName, widget, min, max, step, isDimmer, success) {
  // the widget has its own state if the sitemap shows another unit than the item uses
  var hasOwnState = !!widget.state;
  var number = Item.parseNumber(widget.item, widget.state || widget.item.state);
  var isSending = false;
  var hasNewValue = false;

  // items without a unit may still have one in the sitemap, which is not part of the command
  var shownUnit = isDimmer ? '%' : number && number.unit || Label.getUnit(widget.label);

  function describe() {
    return number ? NumberState.format({ value: number.value, unit: shownUnit }) : '-';
  }

  var window = View.createItemWindow(itemName, describe(), {
    up: 'images/action_icon_up.png',
    select: isDimmer ? 'images/action-icon-onoff.png' : undefined,
    down: 'images/action_icon_down.png'
  });

  // Shows changes from elsewhere. The item can't tell the state in the unit of the widget.
  var restartRefresh = hasOwnState ? function () {} : Refresh.create(window, widget.item.link, function (data) {
    var shownState = describe();
    if (isSending) {
      return false;
    }
    widget.item.state = data.state;
    number = Item.parseNumber(widget.item, data.state);
    if (describe() === shownState) {
      return false;
    }
    window.setState(describe());
    return true;
  });

  // Sends one command at a time, so that the last one wins. If the buttons are pressed faster than
  // the server answers, the values in between are skipped.
  function send() {
    isSending = true;
    hasNewValue = false;
    Item.sendCommand(widget.item, NumberState.format(number), function () {
      isSending = false;
      if (hasOwnState) {
        widget.state = widget.item.state;
      }
      if (hasNewValue) {
        send();
      } else {
        restartRefresh();
        success();
      }
    }, function () {
      isSending = false;
    });
  }

  function setValue(value) {
    number = { value: value, unit: number ? number.unit : '' };
    window.setState(describe());
    // a response from before the command would show the old state again
    restartRefresh();
    hasNewValue = true;
    if (!isSending) {
      send();
    }
  }

  function change(delta) {
    // if there is no current value to change, start from the lowest one
    setValue(number ? NumberState.add(number.value, delta, min, max) : min || 0);
  }

  function changeOnClick(button, delta) {
    window.on('click', button, function () {
      change(delta);
    });
    window.on('longClick', button, function () {
      change(delta * 10);
    });
  }
  changeOnClick('up', step);
  changeOnClick('down', -step);

  if (isDimmer) {
    window.on('click', 'select', function () {
      // off is always 0, even if the slider starts at a higher value
      setValue(number && number.value > 0 ? 0 : max);
    });
  }

  WindowMgr.push(window);
}

exports.number = function (itemName, widget, success) {
  show(itemName, widget,
    NumberState.firstNumber(widget.minValue, widget.min),
    NumberState.firstNumber(widget.maxValue, widget.max),
    NumberState.firstNumber(widget.step) || 1,
    false, success);
};

exports.dimmer = function (itemName, widget, success) {
  show(itemName, widget,
    NumberState.firstNumber(widget.minValue, widget.min, 0),
    NumberState.firstNumber(widget.maxValue, widget.max, 100),
    NumberState.firstNumber(widget.step) || DIMMER_STEP,
    true, success);
};
