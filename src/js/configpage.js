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
// The settings page. It is part of the app and passed to the phone as a data URL, so it needs
// neither hosting nor any external scripts.

var I18n = require('i18n');
var translate = I18n.translate;
/* global module */
var exports = module.exports = {};

// the texts are translated when the page is created
var fields = [
  { section: 'Server' },
  { id: 'localUrl', label: 'Local URL', type: 'url', placeholder: 'http://openhab.local:8080',
    help: 'Used within your home network. If no server and no API token are set, the app searches for openhab.local and openhabian.local.' },
  { id: 'remoteUrl', label: 'Remote URL', type: 'url', placeholder: 'https://home.myopenhab.org',
    help: 'Optional. Used if the local URL can\'t be reached. For myopenHAB, the remote username and password are enough.' },
  { id: 'sitemap', label: 'Sitemap', type: 'text',
    help: 'If there are several, the watch asks once and saves your choice here.' },
  { section: 'Authentication' },
  { id: 'apiToken', label: 'API token', type: 'password', placeholder: 'oh.…',
    help: 'Only needed if your server doesn\'t allow access without login. Create one on your profile page in openHAB.' },
  { id: 'remoteUsername', label: 'Remote username', type: 'text',
    help: 'For myopenHAB, this is your email address.' },
  { id: 'remotePassword', label: 'Remote password', type: 'password' },
  { id: 'localUsername', label: 'Local username', type: 'text',
    help: 'Only needed if your local server requires basic authentication.' },
  { id: 'localPassword', label: 'Local password', type: 'password' },
  { section: 'Voice commands' },
  { id: 'confirmVoice', label: 'Confirm on the watch before sending', type: 'checkbox',
    help: 'Hold the middle button on a page to speak.' },
  { section: 'Other apps' },
  { id: 'shareWithApps', label: 'Share with other apps', type: 'checkbox', default: 'off',
    help: 'Other watchfaces, apps and the Index assistant can then see your lights and sensors and switch the lights. Uses the semantic model of openHAB.' },
  { id: 'acceptCommands', label: 'Accept commands from other apps', type: 'checkbox', default: 'off',
    help: 'Other apps and the Index assistant can then send any sentence to openHAB, like a voice command on the watch. They can control everything that your voice commands can.' },
  { section: 'Appearance' },
  { id: 'theme', label: 'Colors', type: 'select',
    options: { light: 'Light', dark: 'Dark', monochrome: 'Black on white' } }
];

var style =
  'body{font:16px sans-serif;margin:0;padding:16px;background:#f2f2f2;color:#222}' +
  'h1{font-size:22px;margin:0}h2{font-size:15px;margin:28px 0 0;color:#c14a00}' +
  'label{display:block;margin:16px 0 4px;font-weight:bold}p{margin:4px 0;font-size:13px;color:#555}' +
  'input,select{font-size:16px;width:100%;box-sizing:border-box;padding:10px;border:1px solid #999;' +
  'border-radius:6px;background:#fff;color:#222}' +
  'input[type=checkbox]{width:20px;height:20px;vertical-align:middle;margin:0 10px 0 0}' +
  'button{font-size:17px;width:100%;padding:13px;margin:28px 0 0;border:0;border-radius:6px;' +
  'background:#c14a00;color:#fff}button+button{margin-top:10px;background:#666}' +
  '@media(prefers-color-scheme:dark){body{background:#1c1c1c;color:#eee}p{color:#aaa}' +
  'h2{color:#ff8a4a}input,select{background:#2c2c2c;color:#eee;border-color:#666}}';

// runs within the page, so it is converted to source code below
/* global document, location */
function pageScript(options, returnTo) {
  // The emulator waits for the result on a local port. Only the port is taken from the address,
  // so that a manipulated link can't send the credentials anywhere else.
  var match = /^http:\/\/localhost:(\d+)\/close\?$/.exec(
    decodeURIComponent((/[?&]return_to=([^&]*)/.exec(location.search) || [])[1] || ''));
  if (match) {
    returnTo = 'http://localhost:' + Number(match[1]) + '/close?';
  }
  var form = document.getElementById('form');
  var inputs = form.querySelectorAll('input,select');
  function each(callback) {
    for (var idx = 0; idx < inputs.length; idx++) {
      callback(inputs[idx]);
    }
  }
  each(function (input) {
    if (input.type === 'checkbox') {
      input.checked = options[input.id] !== 'off';
    } else if (options[input.id]) {
      input.value = options[input.id];
    }
  });
  function read(input) {
    if (input.type === 'checkbox') {
      return input.checked ? 'on' : 'off';
    }
    // spaces may be part of a password
    return /Password$/.test(input.id) ? input.value : input.value.trim();
  }
  form.onsubmit = function () {
    var result = {};
    each(function (input) {
      result[input.id] = read(input);
    });
    location.href = returnTo + encodeURIComponent(JSON.stringify(result));
    return false;
  };
  document.getElementById('cancel').onclick = function () {
    location.href = returnTo;
  };
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, function (character) {
    return '&#' + character.charCodeAt(0) + ';';
  });
}

// returns the values and labels to choose from
function getSitemapChoices(current, sitemaps) {
  var choices = [['', translate('Ask on the watch')]].concat(sitemaps.map(function (sitemap) {
    return [sitemap.name, sitemap.label];
  }));
  var isKnown = choices.some(function (choice) {
    return choice[0] === (current || '');
  });
  return isKnown ? choices : choices.concat([[current, current]]);
}

function createField(field) {
  if (field.section) {
    return '<h2>' + translate(field.section) + '</h2>';
  }
  var input = field.choices ?
    '<select id="' + field.id + '">' + field.choices.map(function (choice) {
      return '<option value="' + escapeHtml(choice[0]) + '">' + escapeHtml(choice[1]) + '</option>';
    }).join('') + '</select>' :
    '<input id="' + field.id + '" type="' + field.type + '"' +
    (field.placeholder ? ' placeholder="' + field.placeholder + '"' : '') +
    ' autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false">';
  var label = translate(field.label);
  return (field.type === 'checkbox' ?
    '<label>' + input + label + '</label>' :
    '<label for="' + field.id + '">' + label + '</label>' + input) +
    (field.help ? '<p>' + translate(field.help) + '</p>' : '');
}

// Options are the current values by field id. Sitemaps are those of the server, as far as known.
exports.createHtml = function (options, sitemaps) {
  var values = {};
  fields.forEach(function (field) {
    if (field.id) {
      values[field.id] = options[field.id] || field.default;
    }
    if (field.id === 'sitemap') {
      // without a list, the user has to enter the name
      field.choices = sitemaps.length ? getSitemapChoices(options.sitemap, sitemaps) : undefined;
    } else if (field.options) {
      field.choices = Object.keys(field.options).map(function (value) {
        return [value, translate(field.options[value])];
      });
    }
  });
  // a value must not be able to end the script element
  var json = JSON.stringify(values).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return '<!DOCTYPE html><html lang="' + I18n.language + '"><head><meta charset="utf-8"><title>openHAB</title>' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><style>' + style + '</style></head>' +
    '<body><h1>openHAB</h1><form id="form" novalidate>' + fields.map(createField).join('') +
    '<button type="submit">' + translate('Save') + '</button>' +
    '<button type="button" id="cancel">' + translate('Cancel') + '</button></form>' +
    '<script>(' + pageScript.toString() + ')(' + json + ',"pebblejs://close#")</script></body></html>';
};

exports.createUrl = function (options, sitemaps) {
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(exports.createHtml(options, sitemaps));
};
