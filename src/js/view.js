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

// A library to create windows in the colors of the app

var UI = require('ui');
var Vector2 = require('vector2');
var Feature = require('platform/feature');
var Config = require('config');
/* global module */
var exports = module.exports = {};

function statusBar() {
  return {
    color: Config.theme.statusText,
    backgroundColor: Config.theme.statusBackground
  };
}

// a heading within a menu, followed by its entries
exports.createSection = function (title, items) {
  return {
    textColor: Config.theme.sectionText,
    backgroundColor: Config.theme.sectionBackground,
    title: title,
    items: items
  };
};

exports.createMenu = function (sections) {
  return new UI.Menu({
    status: statusBar(),
    textColor: Config.theme.text,
    backgroundColor: Config.theme.background,
    highlightTextColor: Config.theme.highlightText,
    highlightBackgroundColor: Config.theme.highlightBackground,
    sections: sections
  });
};

exports.createCard = function (title, body) {
  return new UI.Card({ title: title, body: body, style: 'small' });
};

exports.createErrorCard = function (title, message) {
  return new UI.Card({
    title: title,
    subtitle: message,
    style: 'small',
    titleColor: Config.theme.errorText,
    subtitleColor: Config.theme.errorText,
    backgroundColor: Config.theme.errorBackground
  });
};

// Creates a window that shows the name and state of an item, next to icons for the buttons up,
// select and down (all optional). Call setState() on it to change the state.
exports.createItemWindow = function (name, state, icons) {
  var window = new UI.Window({
    status: statusBar(),
    action: {
      up: icons.up,
      select: icons.select,
      down: icons.down,
      backgroundColor: Config.theme.actionBackground
    },
    backgroundColor: Config.theme.background
  });

  // the text is as wide as the screen allows next to the icons, and centered on round watches
  var resolution = Feature.resolution();
  var x = Feature.rectangle(0, Math.round(resolution.x / 12));
  var width = resolution.x - 2 * x - 30;
  var nameY = Feature.rectangle(20, resolution.y / 2 - 75);
  var stateY = Feature.rectangle(100, Math.round(resolution.y * 0.54));
  var textAlign = Feature.rectangle('left', 'center');

  var stateText = new UI.Text({
    position: new Vector2(x, stateY),
    size: new Vector2(width, 84),
    font: 'bitham-30-black',
    text: state,
    textAlign: textAlign,
    color: Config.theme.text
  });
  window.add(new UI.Text({
    position: new Vector2(x, nameY),
    size: new Vector2(width, 84),
    font: 'gothic-28-bold',
    textOverflow: 'ellipsis',
    text: name,
    textAlign: textAlign,
    color: Config.theme.text
  }));
  window.add(stateText);
  window.setState = function (newState) {
    stateText.text(newState);
  };
  return window;
};
