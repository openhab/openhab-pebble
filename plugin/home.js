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

// Finds the lights and sensors among the items of openHAB by means of the semantic model.
// See https://www.openhab.org/docs/tutorial/model.html

var Label = require('label');
var ItemNumber = require('number');
/* global module */
var exports = module.exports = {};

// the id of the instance that stands for all lights
var HOME_ID = 'home';

// The best way to control a light comes first. All of them accept ON and OFF.
var LIGHT_TYPES = ['Color', 'Dimmer', 'Switch'];
// Bulbs were a class of their own before LightSource was introduced as the parent of all lights.
var LIGHT_EQUIPMENT = /_(LightSource|Lightbulb|LightStripe)(_|$)/;
var CONTROL_POINT = /^Point_(Control|Setpoint)(_|$)/;
// what the main switch or dimmer of a light may relate to, as opposed to e.g. its color temperature
var LIGHT_PROPERTY = /^Property_(Light|Brightness|Color|Power)$/;
var SENSOR_POINT = /^Point_(Measurement|Status|Alarm)(_|$)/;
var SENSOR_TYPE = /^(Number(:.*)?|Dimmer|Rollershutter|Switch|Contact|String|DateTime)$/;

var NO_VALUE = '--';

function shortText(text) {
  return { shortText: { text: text } };
}

function createModel(items) {
  var byName = {};
  items.forEach(function (item) {
    var semantics = (item.metadata || {}).semantics || {};
    var relations = semantics.config || {};
    byName[item.name] = {
      name: item.name,
      label: Label.split(item.label || item.name).title,
      // a group can have the state of its members
      type: (item.type === 'Group' ? item.groupType : item.type) || '',
      isGroup: item.type === 'Group',
      state: item.state === undefined || /^(NULL|UNDEF)$/.test(item.state) ? undefined : String(item.state),
      description: item.stateDescription || {},
      semantic: semantics.value || '',
      property: relations.relatesTo || '',
      equipment: relations.isPointOf || (/^Equipment/.test(semantics.value) ? relations.isPartOf : undefined),
      location: relations.hasLocation
    };
  });
  return byName;
}

function findLocation(model, item) {
  // the depth is limited in case that the model has a cycle
  for (var depth = 0; item && depth < 10; depth++) {
    if (model[item.location]) {
      return model[item.location];
    }
    item = model[item.equipment];
  }
  return undefined;
}

function compare(a, b) {
  // The server doesn't sort the items, but watchfaces remember instances by their position.
  // Items without a room come last.
  return !a.room - !b.room ||
    (a.room && b.room ? a.room.label.localeCompare(b.room.label) || a.room.name.localeCompare(b.room.name) : 0) ||
    a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}

function isLightControl(item) {
  return LIGHT_TYPES.indexOf(item.type) >= 0 && !item.description.readOnly;
}

function createLight(model, item, name) {
  var percent;
  if (item.state !== undefined) {
    percent = item.state === 'ON' ? 100 : item.state === 'OFF' ? 0 :
      // hue, saturation and brightness, or only the latter
      parseFloat(item.state.split(',').pop());
  }
  return {
    id: item.name,
    name: name,
    room: findLocation(model, item),
    canDim: item.type !== 'Switch',
    isKnown: isFinite(percent),
    // a light that is dimmed to less than half a percent is still on
    percent: percent > 0 ? Math.max(1, Math.round(percent)) : 0
  };
}

function findLights(model) {
  var all = Object.keys(model).map(function (name) { return model[name]; });
  var points = {};
  all.forEach(function (item) {
    if (item.equipment && CONTROL_POINT.test(item.semantic) && isLightControl(item) &&
        (!item.property || LIGHT_PROPERTY.test(item.property))) {
      (points[item.equipment] = points[item.equipment] || []).push(item);
    }
  });

  var lights = [];
  all.forEach(function (item) {
    if (/^Equipment/.test(item.semantic) && LIGHT_EQUIPMENT.test(item.semantic)) {
      var controls = points[item.name] || [];
      // e.g. a color light often has a separate item for its brightness
      var best = LIGHT_TYPES.filter(function (type) {
        return controls.some(function (control) { return control.type === type; });
      })[0];
      controls = controls.filter(function (control) { return control.type === best; });
      controls.forEach(function (control) {
        lights.push(createLight(model, control,
          controls.length > 1 ? item.label + ' ' + control.label : item.label));
      });
      if (!controls.length && isLightControl(item)) {
        lights.push(createLight(model, item, item.label));
      }
    } else if (CONTROL_POINT.test(item.semantic) && item.property === 'Property_Light' && isLightControl(item) &&
        !(model[item.equipment] && LIGHT_EQUIPMENT.test(model[item.equipment].semantic))) {
      lights.push(createLight(model, item, item.label));
    }
  });
  return lights.sort(compare);
}

function findRooms(lights) {
  var rooms = [];
  // the lights are sorted by room
  lights.forEach(function (light) {
    var last = rooms[rooms.length - 1];
    if (light.room && last && last.id === light.room.name) {
      last.lights.push(light);
    } else if (light.room) {
      rooms.push({ id: light.room.name, name: light.room.label, lights: [light] });
    }
  });
  return rooms;
}

// Several lights are on if any of them is, with the average brightness of those.
function createLightInstance(id, name, lights) {
  var lit = lights.filter(function (light) { return light.percent > 0; });
  var isKnown = lights.some(function (light) { return light.isKnown; });
  var isOn = lit.length > 0;
  var percent = isOn ? Math.round(lit.reduce(function (sum, light) {
    return sum + light.percent;
  }, 0) / lit.length) : 0;
  return {
    instanceId: id,
    properties: {
      name: shortText(name),
      on: { boolean: { value: isOn }, shortText: { text: !isKnown ? NO_VALUE : isOn ? 'On' : 'Off' } },
      brightness: {
        numericValue: { value: percent, unit: '%', min: 0, max: 100 },
        shortText: { text: !isKnown ? NO_VALUE : isOn ? percent + '%' : 'Off' }
      }
    }
  };
}

function numberValue(item) {
  var number = ItemNumber.parse(item.state);
  if (!number) {
    return undefined;
  }
  var pattern = item.description.pattern || '';
  var unit = number.unit;
  if (/^(Dimmer|Rollershutter)$/.test(item.type)) {
    unit = '%';
  } else if (!unit && item.type === 'Number') {
    // the unit is only a part of the text, e.g. "%.1f °C"
    unit = (/^%[\d.]*[df]\s*(\S+)$/.exec(pattern) || [])[1] || '';
    unit = unit === '%%' ? '%' : unit;
  }
  var decimals = /%[\d]*d/.test(pattern) ? 0 : (/%[\d]*\.(\d)f/.exec(pattern) || [])[1];
  // without a pattern, show at most one decimal, and none if it is zero
  var text = decimals !== undefined ? number.value.toFixed(decimals) : String(Math.round(number.value * 10) / 10);
  text += /^[°%]/.test(unit) || !unit ? unit : ' ' + unit;
  var value = { numericValue: { value: number.value }, shortText: { text: text }, longText: { text: text } };
  if (unit) {
    value.numericValue.unit = unit;
  }
  if (unit === '%') {
    value.numericValue.min = 0;
    value.numericValue.max = 100;
  }
  return value;
}

function sensorValue(item) {
  var value;
  if (item.state !== undefined) {
    if (item.type === 'Contact' || item.type === 'Switch') {
      var isOn = item.state === 'OPEN' || item.state === 'ON';
      var text = item.type === 'Contact' ? (isOn ? 'Open' : 'Closed') : (isOn ? 'On' : 'Off');
      return { boolean: { value: isOn }, shortText: { text: text }, longText: { text: text } };
    }
    if (item.type === 'DateTime') {
      // some JavaScript engines don't accept an offset without a colon
      var time = Date.parse(item.state.replace(/([+-]\d\d)(\d\d)$/, '$1:$2'));
      return isFinite(time) ? { timestamp: { value: Math.floor(time / 1000) } } : shortText(NO_VALUE);
    }
    if (item.type !== 'String') {
      value = numberValue(item);
    }
    if (!value) {
      var option = (item.description.options || []).filter(function (candidate) {
        return candidate.value === item.state;
      })[0];
      var label = option && option.label || item.state;
      value = { shortText: { text: label }, longText: { text: label } };
    }
  }
  return value || shortText(NO_VALUE);
}

// the property of the semantic model, or the equipment, e.g. "low_battery" or "window"
function sensorKind(item) {
  var name = (item.property || item.semantic).split('_').pop();
  return name.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase();
}

function findSensors(model, lights) {
  var lightIds = lights.map(function (light) { return light.id; });
  return Object.keys(model).map(function (name) { return model[name]; }).filter(function (item) {
    return SENSOR_TYPE.test(item.type) && lightIds.indexOf(item.name) < 0 &&
      (SENSOR_POINT.test(item.semantic) ||
      // a single item can be a whole device, e.g. the contact of a window
      /^Equipment/.test(item.semantic) && !item.isGroup && /^(Contact|Number)/.test(item.type));
  }).map(function (item) {
    var equipment = model[item.equipment];
    // points often only have a generic label such as "Temperature"
    var name = equipment && item.label.indexOf(equipment.label) < 0 ? equipment.label + ' ' + item.label : item.label;
    return { id: item.name, name: name, room: findLocation(model, item), item: item };
  }).sort(compare);
}

// Returns the instances of a home/* source, or undefined if there is no such source.
exports.getInstances = function (kind, items) {
  var model = createModel(items);
  var lights = findLights(model);
  if (kind === 'light') {
    return lights.map(function (light) { return createLightInstance(light.id, light.name, [light]); });
  }
  if (kind === 'room_lights') {
    return findRooms(lights).map(function (room) { return createLightInstance(room.id, room.name, room.lights); });
  }
  if (kind === 'home_lights') {
    return lights.length ? [createLightInstance(HOME_ID, 'Home', lights)] : [];
  }
  if (kind === 'sensor') {
    return findSensors(model, lights).map(function (sensor) {
      var properties = {
        name: shortText(sensor.name),
        value: sensorValue(sensor.item),
        kind: shortText(sensorKind(sensor.item))
      };
      if (sensor.room) {
        properties.room = shortText(sensor.room.label);
      }
      return { instanceId: sensor.id, properties: properties };
    });
  }
  return undefined;
};

// Returns the name and the lights that an action is meant for, or undefined. Without a kind, the
// id can be the one of a light, a room or the home.
exports.findTarget = function (kind, id, items) {
  var lights = findLights(createModel(items));
  function hasId(candidate) {
    return candidate.id === id;
  }
  var light = lights.filter(hasId)[0];
  var room = findRooms(lights).filter(hasId)[0];
  if (light && (!kind || kind === 'light')) {
    return { name: light.name, lights: [light] };
  }
  if (room && (!kind || kind === 'room_lights')) {
    return room;
  }
  if (lights.length && id === HOME_ID && (!kind || kind === 'home_lights')) {
    return { name: 'Home', lights: lights };
  }
  return undefined;
};
