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

// A library to record voice commands and send them to openHAB

var View = require('view');
var WindowMgr = require('windowmgr');
var Util = require('util');
var Config = require('config');
var Rest = require('rest');
var Voice = require('ui/voice');
var I18n = require('i18n');
var translate = I18n.translate;
/* global module */
var exports = module.exports = {};

// answers can be long, as openHAB may have asked an AI service
var MAX_LENGTH = 800;

// returns the message within an error response of openHAB, if there is one
function getErrorMessage(body) {
  try {
    return JSON.parse(body).error.message;
  } catch (err) {
    return undefined;
  }
}

exports.dictate = function () {
  Voice.dictate('start', Config.confirmVoice, function (e) {
    if (!e.err) {
      exports.send(e.transcription);
    } else if (e.err === 'noMicrophone') {
      Util.error(translate('Voice command'), translate('This watch has no microphone.'));
    } else {
      // the watch has already told the user
      Util.log('dictation failed: ' + e.err);
    }
  });
};

// Sends the text to an item named VoiceCommand, so that rules can handle it. Without this item, it
// goes to the default interpreter of openHAB, which usually answers. Shows the text and the result.
exports.send = function (text) {
  var card = View.createCard(translate('Voice command'), text);
  var showError = Rest.createFailureHandler("Can't send voice command");

  function showResult(result) {
    card.body((result || translate('Sent to openHAB.')).substring(0, MAX_LENGTH));
  }

  function interpret() {
    Rest.postText('/rest/voice/interpreters', text, showResult, function (body, status, req) {
      Util.log('voice interpreter failed: ' + status);
      if (status === 404) {
        showResult(translate('Create an item named VoiceCommand in openHAB, or choose a default interpreter in its voice settings.'));
      } else if (status === 400 && getErrorMessage(body)) {
        // e.g. because it didn't understand the text
        showResult(getErrorMessage(body));
      } else if (!status) {
        showResult(translate('openHAB didn\'t answer in time.'));
      } else {
        showError(body, status, req);
      }
    }, { 'Accept-Language': I18n.phoneLanguage });
  }

  card.scrollable(true);
  WindowMgr.push(card);
  Rest.postText('/rest/items/VoiceCommand', text, function () {
    showResult();
  }, function (body, status, req) {
    if (status === 404) {
      interpret();
    } else {
      showError(body, status, req);
    }
  });
};
