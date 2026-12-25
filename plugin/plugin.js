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
// assistant, use the lights and sensors of openHAB, and send it commands in natural language. The
// "plugin" block of appinfo.json describes what it offers. The names match those of the Hue plugin,
// so apps can work with either.
// See https://developer.repebble.com/guides/plugins/preview/

var Connection = require('connection');
var Home = require('home');
/* global Pebble */

var ITEMS_PATH = '/rest/items?metadata=semantics&fields=name,label,type,groupType,state,stateDescription,metadata';
var VALIDITY = 30000;
var LIGHT_SOURCES = ['home/light', 'home/room_lights', 'home/home_lights'];

// The user has to turn on the option with the given id and label.
function connect(id, label) {
  var options = Connection.readOptions();
  if (options[id] !== 'on') {
    return Promise.reject(Connection.createError('PERMISSION_DENIED',
      'Turn on "' + label + '" in the settings of openHAB.'));
  }
  return Connection.connect(options);
}

function connectToShared() {
  return connect('shareWithApps', 'Share with other apps');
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
  return connectToShared().then(getItems).then(function (items) {
    var instances = request.category === 'home' ? Home.getInstances(request.item, items) : undefined;
    if (!instances) {
      throw Connection.createError('PLUGIN_UNAVAILABLE', 'There is no such source.');
    }
    respond.data({ validUntilMs: Date.now() + VALIDITY, instances: instances });
  }).catch(fail(respond));
});

function postText(send, path, text) {
  return send(path, { method: 'POST', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: text });
}

// Like voice commands on the watch, the text goes to the item VoiceCommand if there is one, so that
// rules can handle it. Otherwise, the default interpreter answers, in the language of the server.
function sendText(send, text) {
  return postText(send, '/rest/items/VoiceCommand', text).then(function () {
    return '';
  }, function (err) {
    if (!Connection.hasStatus(err, 404)) {
      throw err;
    }
    return postText(send, '/rest/voice/interpreters', text).then(function (response) {
      return response.text();
    }, explainRefusal);
  });
}

function explainRefusal(err) {
  if (Connection.hasStatus(err, 404)) {
    throw Connection.createError('UNKNOWN',
      'Create an item named VoiceCommand in openHAB, or choose a default interpreter in its voice settings.');
  }
  if (!Connection.hasStatus(err, 400)) {
    throw err;
  }
  // the interpreter says why, e.g. because it didn't understand the text
  return err.response.json().catch(function () {}).then(function (body) {
    var message = body && body.error && body.error.message;
    throw message ? Connection.createError('UNKNOWN', message) : err;
  });
}

function ask(args, respond) {
  var text = typeof args.text === 'string' ? args.text.trim() : '';
  return connect('acceptCommands', 'Accept commands from other apps').then(function (send) {
    if (!text) {
      throw Connection.createError('INVALID_ARGS', 'The text is missing.');
    }
    return sendText(send, text);
  }).then(function (answer) {
    answer = answer || 'Sent to openHAB.';
    respond.ok({
      text: answer,
      // Index shows this to the user
      semanticResult: JSON.stringify({ type: 'ACTION_LOGGED', toolName: 'ask', title: 'openHAB', success: true, body: answer }),
      refreshed: LIGHT_SOURCES
    });
  }).catch(fail(respond));
}

Pebble.registerActionHandler(function (request, respond) {
  request.args = request.args || {};
  if (request.action === 'ask') {
    return ask(request.args, respond);
  }
  return connectToShared().then(function (send) {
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
          refreshed: LIGHT_SOURCES
        });
      });
    });
  }).catch(fail(respond));
});
