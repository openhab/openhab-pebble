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

// The addresses and logins of the openHAB servers. Both the app and the plugin use them.

var Base64 = require('base64');
/* global module */
var exports = module.exports = {};

var MYOPENHAB_URL = 'https://home.myopenhab.org';

// scheme is what to use if the user hasn't entered any
exports.normalizeUrl = function (url, scheme) {
  url = (url || '').trim().replace(/\/+$/, '');
  return !url || /^https?:\/\//i.test(url) ? url : scheme + url;
};

// Returns the servers and logins for the saved options.
exports.read = function (options) {
  var servers = {
    apiToken: options.apiToken || '',
    localUsername: options.localUsername || '',
    localPassword: options.localPassword || '',
    remoteUsername: options.remoteUsername || '',
    remotePassword: options.remotePassword || '',
    localUrl: exports.normalizeUrl(options.localUrl, 'http://'),
    // the login must not be sent through the internet without encryption by accident
    remoteUrl: exports.normalizeUrl(options.remoteUrl, 'https://')
  };
  if (!servers.remoteUrl && servers.remoteUsername && servers.remotePassword) {
    servers.remoteUrl = MYOPENHAB_URL;
  }
  return servers;
};

exports.authHeaders = function (servers, isRemote) {
  var username = isRemote ? servers.remoteUsername : servers.localUsername;
  var password = isRemote ? servers.remotePassword : servers.localPassword;
  var headers = {};
  if (username || password) {
    headers.Authorization = 'Basic ' + Base64.encode(username + ':' + password);
    if (servers.apiToken) {
      // myopenHAB needs its own login in the Authorization header
      headers['X-OPENHAB-TOKEN'] = servers.apiToken;
    }
  } else if (servers.apiToken) {
    // preferred, because phones remove this header if they get redirected to another server
    headers.Authorization = 'Bearer ' + servers.apiToken;
  }
  return headers;
};
