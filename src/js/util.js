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

// A library containing some useful utilities

var View = require('view');
var WindowMgr = require('windowmgr');
/* global module */
var exports = module.exports = {};

exports.arrayize = function (maybeArray) {
  if (!(maybeArray instanceof Array)) {
    maybeArray = [ maybeArray ];
  }
  return maybeArray;
};

// Phone apps may keep the log and attach it to support requests, so it must contain neither
// credentials nor the states of the user's home.
exports.log = function (msg) {
  console.log(new Date().toISOString() + ': ' + msg);
};

// replaces all windows with an error message
exports.error = function (title, message) {
  WindowMgr.popAll();
  WindowMgr.push(View.createErrorCard(title, message));
};
