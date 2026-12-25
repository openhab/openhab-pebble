// Copyright 2026 Contributors to the openHAB project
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

// Talks to the REST API of openHAB, at the local or the remote server.
//
// The phone runs the plugin anew for every request, and stops it if it takes too long. There are
// no timers, so a request to a server that can't be reached can't be given up. If there are two
// servers, the plugin therefore asks both which one answers, and remembers it for a minute.

var Server = require('server');
var appInfo = require('appinfo');
/* global module, localStorage, fetch */
var exports = module.exports = {};

var LAST_SERVER_KEY = 'plugin:server';
var LAST_SERVER_VALIDITY = 60000;

function createError(code, message) {
  var error = new Error(message);
  error.code = code;
  return error;
}
exports.createError = createError;

// whether openHAB refused a request with this HTTP status
exports.hasStatus = function (err, status) {
  return !!err.response && err.response.status === status;
};

function readStorage(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) || {};
  } catch (err) {
    return {};
  }
}

// the settings that the app has saved
exports.readOptions = function () {
  return readStorage('options:' + appInfo.uuid);
};

function send(server, path, init) {
  init = init || {};
  var headers = Server.authHeaders(server.logins, server.isRemote);
  for (var name in init.headers) {
    headers[name] = init.headers[name];
  }
  return fetch(server.url + path, { method: init.method || 'GET', headers: headers, body: init.body }).then(function (response) {
    if (response.ok) {
      return response;
    }
    if (response.status === 401 || response.status === 403) {
      throw createError('AUTH_REQUIRED', 'openHAB denied access. Check the API token and login in the settings.');
    }
    var error = createError('UNKNOWN', 'openHAB answered with HTTP ' + response.status + '.');
    error.response = response;
    throw error;
  }, function (err) {
    // without the address, as other apps get to see this message
    throw err && err.name === 'NotAllowedError' ?
      createError('PERMISSION_DENIED', 'Allow openHAB to access the network in the Pebble app.') :
      createError('PLUGIN_UNAVAILABLE', 'openHAB can\'t be reached.');
  });
}

// Resolves to the first server that answers. If there is none, rejects with the error that the
// user can do something about.
function findServer(servers) {
  return new Promise(function (resolve, reject) {
    var errors = [];
    servers.forEach(function (server) {
      send(server, '/rest/').then(function () {
        resolve(server);
      }, function (err) {
        errors.push(err);
        if (errors.length === servers.length) {
          reject(errors.filter(function (error) { return error.code !== 'PLUGIN_UNAVAILABLE'; })[0] || err);
        }
      });
    });
  });
}

// Resolves to a function that sends requests like fetch, but takes a path.
exports.connect = function (options) {
  var logins = Server.read(options);
  var servers = [{ url: logins.localUrl, isRemote: false }, { url: logins.remoteUrl, isRemote: true }].filter(function (server) {
    server.logins = logins;
    return server.url;
  });
  if (!servers.length) {
    return Promise.reject(createError('AUTH_REQUIRED', 'Set up your server in the settings of openHAB.'));
  }
  var found;
  if (servers.length === 1) {
    found = Promise.resolve(servers[0]);
  } else {
    var last = readStorage(LAST_SERVER_KEY);
    var age = Date.now() - last.time;
    var known = age >= 0 && age < LAST_SERVER_VALIDITY && servers.filter(function (server) { return server.url === last.url; })[0];
    found = known ? Promise.resolve(known) : findServer(servers).then(function (server) {
      localStorage.setItem(LAST_SERVER_KEY, JSON.stringify({ url: server.url, time: Date.now() }));
      return server;
    });
  }
  return found.then(function (server) {
    return function (path, init) {
      return send(server, path, init).catch(function (err) {
        if (!exports.hasStatus(err, 400) && !exports.hasStatus(err, 404)) {
          // look for the server again next time
          localStorage.removeItem(LAST_SERVER_KEY);
        }
        throw err;
      });
    };
  });
};
