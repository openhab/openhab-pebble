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

// A library to talk to the REST API of the openHAB server

var ajax = require('ajax');
var Base64 = require('base64');
var Config = require('config');
var Util = require('util');
var translate = require('i18n').translate;
/* global module */
var exports = module.exports = {};

var TIMEOUT = 15000;
// give up on the local server quickly if there is a remote one to try next
var LOCAL_TIMEOUT = 5000;

var session = 0;

// Links in REST responses carry the address the server believes to have. This isn't always the
// one that we can reach it at, and credentials must only ever go to the configured server.
exports.resolve = function (url) {
  var idx = url.indexOf('/rest/');
  // without the slash, "@example.org" would turn the address of the server into a user name
  return Config.server + (idx >= 0 ? url.substring(idx) : '/' + url.replace(/^\/+/, ''));
};

exports.authHeaders = function () {
  var username = Config.isRemote ? Config.remoteUsername : Config.localUsername;
  var password = Config.isRemote ? Config.remotePassword : Config.localPassword;
  var headers = {};
  if (Config.isServerMissing) {
    // the credentials aren't meant for the demo server
    return headers;
  }
  if (username || password) {
    headers.Authorization = 'Basic ' + Base64.encode(username + ':' + password);
    if (Config.apiToken) {
      // myopenHAB needs its own login in the Authorization header
      headers['X-OPENHAB-TOKEN'] = Config.apiToken;
    }
  } else if (Config.apiToken) {
    // preferred, because phones remove this header if they get redirected to another server
    headers.Authorization = 'Bearer ' + Config.apiToken;
  }
  return headers;
};

function request(options, success, failure, timeout) {
  var id = session;
  var timer;
  function once(callback) {
    return function (data, status, req) {
      if (timer && id === session) {
        clearTimeout(timer);
        timer = undefined;
        callback(data, status, req);
      }
    };
  }
  var fail = once(failure);
  timer = setTimeout(function () {
    fail('timeout', 0);
  }, timeout || TIMEOUT);
  ajax(options, once(success), fail);
}

// Ignores the responses to all requests so far. Call this if the server has changed.
exports.reset = function () {
  session++;
};

exports.getJson = function (url, success, failure, timeout) {
  var headers = exports.authHeaders();
  headers.Accept = 'application/json; charset=utf-8';
  request({ url: exports.resolve(url), type: 'json', headers: headers }, success, failure, timeout);
};

// Like getJson, but expects that the caller switches to the other server on failure, if there is one.
exports.getJsonOrSwitch = function (url, success, failure) {
  var isQuick = Config.hasOtherServer() && !Config.isRemote;
  exports.getJson(url, success, failure, isQuick ? LOCAL_TIMEOUT : undefined);
};

// moreHeaders is optional
exports.postText = function (url, text, success, failure, moreHeaders) {
  var headers = exports.authHeaders();
  for (var name in moreHeaders) {
    headers[name] = moreHeaders[name];
  }
  headers['Content-Type'] = 'text/plain; charset=utf-8';
  request({ url: exports.resolve(url), method: 'post', type: 'text', data: text, headers: headers },
    success, failure);
};

// whether the phone app has refused to send the request, as the user hasn't given permission
exports.isBlocked = function (req) {
  return !!req && req._notAllowed === true;
};

function describeError(message, status, req) {
  if (status === 401 || status === 403) {
    return translate('Access denied. Check the API token and login in the settings.');
  }
  if (exports.isBlocked(req)) {
    return translate('Network access is blocked.') + ' ' +
      translate('Check the permissions of openHAB in the Pebble app.');
  }
  if (!status) {
    return translate(message) + '. ' + translate('Check the URL and permissions in the Pebble app.');
  }
  return translate(message) + ' (HTTP ' + status + ')';
}

// Returns a callback for failed requests that shows an error. The message is in English, as it is
// logged as well.
exports.createFailureHandler = function (message) {
  return function (error, status, req) {
    Util.log(message + ': ' + status);
    Util.error(translate('Comm Error'), describeError(message, status, req));
  };
};
