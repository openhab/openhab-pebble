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

// A library to replace the windows of the app

var WindowStack = require('ui/windowstack');
/* global module */
var exports = module.exports = {};

// windows that are to be hidden as soon as another one is shown
var staleWindows = [];

exports.push = function (window) {
  window.show();
  staleWindows.forEach(function (staleWindow) {
    staleWindow.hide();
  });
  staleWindows = [];
};

// Removes all windows once the next one is pushed. Until then, the app needs a window to show, as
// it would close otherwise.
exports.popAll = function () {
  staleWindows = [];
  WindowStack.each(function (window) {
    staleWindows.push(window);
  });
};
