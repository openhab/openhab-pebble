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

// A library to keep what a window shows up to date

var Config = require('config');
var Rest = require('rest');
var Util = require('util');
/* global module */
var exports = module.exports = {};

// openHAB can push changes, but phone apps only pass on responses that are complete. So we ask
// regularly while the window is visible, and less often if nothing has happened for two minutes.
var DELAY = 3000;
var IDLE_DELAY = 10000;
var IDLE_COUNT = 40;
// something may have changed while another window was shown
var REOPEN_DELAY = 500;

// Loads the URL regularly while the window is visible. onData gets the response, and returns
// whether anything has changed. Create this before showing the window. Returns a function that
// restarts the schedule with the given delay, and drops a response that is still on its way.
exports.create = function (window, url, onData) {
  var session = 0;
  var isVisible = false;
  var wasShown = false;
  // how many times in a row nothing has changed
  var idleCount;
  var timer;

  function schedule(ms) {
    var id = session;

    function finish(isChanged) {
      idleCount = isChanged ? 0 : idleCount + 1;
      schedule(idleCount < IDLE_COUNT ? DELAY : IDLE_DELAY);
    }

    timer = setTimeout(function () {
      Rest.getJsonOrSwitch(url, function (data) {
        if (id === session) {
          finish(onData(data));
        }
      }, function (error, status) {
        if (id === session) {
          Util.log("can't refresh: " + status);
          if (Config.hasOtherServer()) {
            // the phone may have left or joined the local network
            Config.switchServer();
            Util.log('trying the ' + (Config.isRemote ? 'remote' : 'local') + ' URL');
          }
          finish(false);
        }
      });
    }, ms);
  }

  function stop() {
    session++;
    clearTimeout(timer);
  }

  function restart(firstDelay) {
    stop();
    if (isVisible) {
      idleCount = 0;
      schedule(firstDelay);
    }
  }

  window.on('show', function () {
    isVisible = true;
    restart(wasShown ? REOPEN_DELAY : DELAY);
    wasShown = true;
  });
  window.on('hide', function () {
    isVisible = false;
    stop();
  });
  return function (firstDelay) {
    restart(firstDelay || DELAY);
  };
};
