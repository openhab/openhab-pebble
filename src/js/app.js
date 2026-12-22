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

// A pebble app to control OpenHAB

var View = require('view');
var WindowMgr = require('windowmgr');
var Config = require('config');
var Discovery = require('discovery');
var Rest = require('rest');
var Util = require('util');
var Sitemap = require('sitemap');
var translate = require('i18n').translate;

// stops the search for a server
var cancelSearch = function () {};

function openServer() {
  WindowMgr.popAll();
  Sitemap.load();
}

// looks for a server at every address of the home network, until the user goes back
function scan() {
  var card = View.createCard(translate('Scanning...'), translate('Looking for your network'));
  cancelSearch = Discovery.scan(function (network) {
    card.body(network);
  }, function (url, isBlocked) {
    if (url) {
      Config.saveLocalUrl(url);
      openServer();
    } else if (isBlocked) {
      card.title(translate('Network blocked'));
      card.body(translate('Check the permissions of openHAB in the Pebble app.'));
    } else {
      card.title(translate('No openHAB found'));
      card.body(translate('Enter the local URL in the settings on your phone.'));
    }
  });
  card.on('hide', cancelSearch);
  WindowMgr.push(card);
}

// lets the user choose what to do if we don't know any server
function showNoServerMenu(title) {
  var choices = [{ title: translate('Demo server'), run: openServer }];
  if (Config.canDiscover()) {
    choices.unshift({ title: translate('Scan network'), run: scan });
  }
  var menu = View.createMenu([
    View.createSection(title, choices.map(function (choice) {
      return { title: choice.title };
    }))
  ]);
  menu.on('select', function (e) {
    choices[e.itemIndex].run();
  });
  WindowMgr.push(menu);
}

function start() {
  if (!Config.isServerMissing) {
    Sitemap.load();
  } else if (!Config.canDiscover()) {
    showNoServerMenu(translate('No local URL set'));
  } else {
    cancelSearch = Discovery.find(function (url, isBlocked) {
      if (url) {
        Config.saveLocalUrl(url);
        Sitemap.load();
      } else {
        showNoServerMenu(isBlocked ? translate('Network blocked') : translate('No openHAB found'));
      }
    });
  }
}

Config.onConfigChanged = function () {
  Util.log('settings changed');
  cancelSearch();
  Rest.reset();
  WindowMgr.popAll();
  start();
};

Util.log('starting up');
start();
