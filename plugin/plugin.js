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

// The plugin for the Pebble app on the phone. It lets other watchfaces and apps, and the Index
// assistant, use the lights and sensors of openHAB. The "plugin" block of appinfo.json describes
// what it offers. The names match those of the Hue plugin, so apps can work with either.
// See https://developer.repebble.com/guides/plugins/preview/

var Connection = require('connection');
var Home = require('home');
/* global Pebble */

var ITEMS_PATH = '/rest/items?metadata=semantics&fields=name,label,type,groupType,state,stateDescription,metadata';
var VALIDITY = 30000;

function connect() {
  var options = Connection.readOptions();
  if (options.shareWithApps !== 'on') {
    return Promise.reject(Connection.createError('PERMISSION_DENIED',
      'Turn on "Share with other apps" in the settings of openHAB.'));
  }
  return Connection.connect(options);
}

function getItems(request) {
  return request(ITEMS_PATH).then(function (response) {
    return response.json();
  });
}

function fail(respond) {
  return function (err) {
    respond.error(err.code || 'UNKNOWN', err.message);
  };
}

function getCommand(request, target) {
  if (request.action === 'set_on' && typeof request.args.on === 'boolean') {
    return function () { return request.args.on ? 'ON' : 'OFF'; };
  }
  if (request.action === 'toggle') {
    var isOn = target.lights.some(function (light) { return light.percent > 0; });
    return function () { return isOn ? 'OFF' : 'ON'; };
  }
  var percent = request.args.percent;
  if (request.action === 'set_brightness' && typeof percent === 'number' && percent >= 0 && percent <= 100) {
    return function (light) {
      return light.canDim ? String(Math.round(percent)) : percent > 0 ? 'ON' : 'OFF';
    };
  }
  throw Connection.createError('INVALID_ARGS', 'The action or its arguments are unknown.');
}

Pebble.registerSourceHandler(function (request, respond) {
  return connect().then(getItems).then(function (items) {
    var instances = request.category === 'home' ? Home.getInstances(request.item, items) : undefined;
    if (!instances) {
      throw Connection.createError('PLUGIN_UNAVAILABLE', 'There is no such source.');
    }
    respond.data({ validUntilMs: Date.now() + VALIDITY, instances: instances });
  }).catch(fail(respond));
});

Pebble.registerActionHandler(function (request, respond) {
  request.args = request.args || {};
  return connect().then(function (send) {
    return getItems(send).then(function (items) {
      var target = Home.findTarget(request.args.item, request.args.instanceId, items);
      if (!target) {
        throw Connection.createError('INVALID_ARGS', 'There is no such light or room.');
      }
      var createCommand = getCommand(request, target);
      return Promise.all(target.lights.map(function (light) {
        return send('/rest/items/' + encodeURIComponent(light.id), {
          method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: createCommand(light)
        }).then(function () {}, function (err) { return err; });
      })).then(function (errors) {
        var failed = errors.filter(Boolean);
        if (failed.length === target.lights.length) {
          throw failed[0];
        }
        if (failed.length) {
          throw Connection.createError('UNKNOWN', failed.length + ' of ' + target.lights.length + ' lights didn\'t respond.');
        }
        respond.ok({
          text: target.name + ': ' + (request.action === 'set_brightness' ? Math.round(request.args.percent) + '%' :
            createCommand(target.lights[0]) === 'ON' ? 'On' : 'Off'),
          refreshed: ['home/light', 'home/room_lights', 'home/home_lights']
        });
      });
    });
  }).catch(fail(respond));
});
