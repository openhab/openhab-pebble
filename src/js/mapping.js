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

// A library to display a mapping menu

var View = require('view');
var WindowMgr = require('windowmgr');
var Item = require('item');
/* global module */
var exports = module.exports = {};

exports.change = function (itemName, item, mappings, success) {
  var menu = View.createMenu([
    View.createSection(itemName, mappings.map(function (mapping) {
      return { title: mapping.label };
    }))
  ]);
  menu.on('select', function (e) {
    Item.sendCommand(item, mappings[e.itemIndex].command, function () {
      menu.hide();
      success();
    });
  });
  WindowMgr.push(menu);
};
