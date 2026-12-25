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

// A library to read the labels of widgets, such as "Temperature [21.5 °C]"

/* global module */
var exports = module.exports = {};

var labelRE = /^(.*?) \[(.*?)\]/;
// the server formats numbers for its language, e.g. "1.234,5 °C"
var unitRE = /^\s*[-+]?\d[\d.,]*\s*([^\s\d.,:+-]\S*)\s*$/;

// returns the title of a label and, if there is one, the state as its subtitle
exports.split = function (label) {
  var match = labelRE.exec(label);
  return match ? { title: match[1], subtitle: match[2] } : { title: label };
};

// returns the unit of the state in a label, or an empty string
exports.getUnit = function (label) {
  var match = unitRE.exec(exports.split(label).subtitle || '');
  return match ? match[1] : '';
};
