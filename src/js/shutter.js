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

// A library to display a window that controls a rollershutter

var View = require('view');
var WindowMgr = require('windowmgr');
var Item = require('item');
var NumberState = require('number');
var Refresh = require('refresh');
/* global module */
var exports = module.exports = {};

// the state is the position, from 0 (open) to 100 (closed)
function formatState(item) {
  var number = NumberState.parse(item.state);
  return number ? number.value + ' %' : '-';
}

exports.show = function (itemName, item) {
  var window = View.createItemWindow(itemName, formatState(item), {
    up: 'images/action_icon_up.png',
    select: 'images/action_icon_stop.png',
    down: 'images/action_icon_down.png'
  });

  // the position changes while the shutter is moving
  var restartRefresh = Refresh.create(window, item.link, function (data) {
    var isChanged = data.state !== item.state;
    item.state = data.state;
    window.setState(formatState(item));
    return isChanged;
  });

  function sendOnClick(button, command) {
    window.on('click', button, function () {
      var position = item.state;
      Item.sendCommand(item, command, function () {
        // the command isn't a position
        item.state = position;
        restartRefresh(1000);
      });
    });
  }
  sendOnClick('up', 'UP');
  sendOnClick('select', 'STOP');
  sendOnClick('down', 'DOWN');

  WindowMgr.push(window);
};
