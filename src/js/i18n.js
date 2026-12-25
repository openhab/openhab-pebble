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

// A library to translate the texts of the app

/* global module, navigator */
var exports = module.exports = {};

// The keys are the English texts. Watches can only show languages with latin letters, unless the
// user has installed a language pack.
var translations = {
  de: require('locales/de'),
  es: require('locales/es'),
  fr: require('locales/fr'),
  it: require('locales/it'),
  nl: require('locales/nl'),
  pl: require('locales/pl'),
  pt: require('locales/pt')
};

// what the phone app is set to, e.g. "de-DE" on Android and "de_DE" on iOS
var locale = typeof navigator !== 'undefined' && navigator.language || '';
var language = locale.split(/[-_]/)[0].toLowerCase();

// the language that the user is likely to speak
exports.phoneLanguage = language || 'en';
// the language of the texts
exports.language = language in translations ? language : 'en';

exports.translate = function (text) {
  return (translations[exports.language] || {})[text] || text;
};
