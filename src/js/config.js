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

// A library to fetch settings from the settings page on the phone

var Settings = require('settings');
var Server = require('server');
var ConfigPage = require('configpage');
var Theme = require('theme');
/* global module */
var exports = module.exports = {};

// a callback for consumers to learn about config changes
exports.onConfigChanged = function () {};

var DEMO_URL = 'https://demo.openhab.org';
var OLD_DEMO_URL = 'http://demo.openhab.org:8080';

// Before 2.0, there was only one login for both servers, and an API token had to be entered as
// the username.
function migrateSettings() {
  var username = Settings.option('username');
  var password = Settings.option('password');
  if (username && !password) {
    Settings.option('apiToken', username);
  } else if (username) {
    Settings.option({ localUsername: username, localPassword: password });
    if (Server.normalizeUrl(Settings.option('remoteUrl'), 'https://')) {
      // otherwise, this would send the local login to myopenHAB
      Settings.option({ remoteUsername: username, remotePassword: password });
    }
  }
  Settings.option({ username: '', password: '', token: '' });
  // earlier versions saved the demo server when there was no local URL
  if (!Settings.option('demoUrlMigrated')) {
    var localUrl = Server.normalizeUrl(Settings.option('localUrl'), 'http://');
    if (localUrl === OLD_DEMO_URL || localUrl === DEMO_URL) {
      Settings.option('localUrl', '');
    }
    Settings.option('demoUrlMigrated', 'yes');
  }
}

// populates exports from the settings
function readSettings() {
  var servers = Server.read(Settings.option());
  for (var name in servers) {
    exports[name] = servers[name];
  }
  // without any server, there is only the demo server left to offer
  exports.isServerMissing = !exports.localUrl && !exports.remoteUrl;
  // the server in use, and whether this is the remote one
  exports.server = exports.localUrl || exports.remoteUrl || DEMO_URL;
  exports.isRemote = !exports.localUrl && !!exports.remoteUrl;

  exports.sitemap = Settings.option('sitemap') || '';
  exports.confirmVoice = Settings.option('confirmVoice') !== 'off';
  exports.theme = Theme.get(Settings.option('theme'));
}

exports.hasOtherServer = function () {
  return !!exports.localUrl && !!exports.remoteUrl;
};

// Switches between the local and the remote server. Call this only if there are both.
exports.switchServer = function () {
  exports.isRemote = !exports.isRemote;
  exports.server = exports.isRemote ? exports.remoteUrl : exports.localUrl;
};

// Whether to look for a server in the local network. Anybody there can claim a host name, so
// don't pick a server on our own if the user has set one or if it would receive credentials.
exports.canDiscover = function () {
  return exports.isServerMissing && !exports.apiToken && !exports.localUsername && !exports.localPassword;
};

exports.saveLocalUrl = function (url) {
  Settings.option('localUrl', url);
  readSettings();
};

exports.saveSitemap = function (name) {
  Settings.option('sitemap', name);
  exports.sitemap = name;
};

// remembers the sitemaps of the server, so that the settings page can offer them
exports.saveSitemapList = function (sitemaps) {
  Settings.data('sitemaps', sitemaps.map(function (sitemap) {
    return { name: sitemap.name, label: sitemap.label || sitemap.name };
  }));
};

migrateSettings();
readSettings();

// configure phone setup page
Settings.config(
  { url: '', hash: false },
  function () {
    return ConfigPage.createUrl(Settings.option(), Settings.data('sitemaps') || []);
  },
  function (e) {
    if (e.response && !e.failed) {
      readSettings();
      exports.onConfigChanged();
    }
  }
);
