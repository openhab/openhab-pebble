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

// The color schemes that the user can choose from

var Feature = require('platform/feature');
/* global module */
var exports = module.exports = {};

// status*:        the status bar at the top
// section*:       the headings within a menu
// text etc.:      menu entries and setpoint windows
// highlight*:     the selected menu entry
// action*:        the bar with the button icons, which are white
// error*:         error messages
var light = {
  statusText: 'white', statusBackground: 'orange',
  sectionText: 'white', sectionBackground: 'veryLightBlue',
  text: 'black', background: 'white',
  highlightText: 'white', highlightBackground: 'blue',
  actionBackground: 'veryLightBlue',
  errorText: 'white', errorBackground: 'red'
};

var dark = {
  statusText: 'white', statusBackground: 'orange',
  sectionText: 'orange', sectionBackground: 'black',
  text: 'white', background: 'black',
  highlightText: 'white', highlightBackground: 'blue',
  actionBackground: 'veryLightBlue',
  errorText: 'white', errorBackground: 'red'
};

var lightMonochrome = {
  statusText: 'white', statusBackground: 'black',
  sectionText: 'black', sectionBackground: 'white',
  text: 'black', background: 'white',
  highlightText: 'white', highlightBackground: 'black',
  actionBackground: 'black',
  errorText: 'black', errorBackground: 'white'
};

var darkMonochrome = {
  statusText: 'white', statusBackground: 'black',
  sectionText: 'white', sectionBackground: 'black',
  text: 'white', background: 'black',
  highlightText: 'black', highlightBackground: 'white',
  actionBackground: 'black',
  errorText: 'white', errorBackground: 'black'
};

exports.get = function (name) {
  switch (name) {
    case 'dark':
      return Feature.color() ? dark : darkMonochrome;
    case 'monochrome':
      return lightMonochrome;
    default:
      return Feature.color() ? light : lightMonochrome;
  }
};
