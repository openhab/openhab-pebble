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

// A library to query the available sitemaps and display them in a menu

var Util = require('util');
var View = require('view');
var Rest = require('rest');
var Config = require('config');
var Page = require('page');
var WindowMgr = require('windowmgr');
var translate = require('i18n').translate;
/* global module */
var exports = module.exports = {};

function showMenu(sitemaps) {
  var menu = View.createMenu([
    View.createSection(translate('Sitemaps'), sitemaps.map(function (sitemap) {
      return { title: sitemap.label || sitemap.name };
    }))
  ]);
  menu.on('select', function (e) {
    var sitemap = sitemaps[e.itemIndex];
    if (sitemap) {
      Config.saveSitemap(sitemap.name);
      Page.load(sitemap.homepage.link);
    }
  });
  WindowMgr.push(menu);
}

// Some versions of openHAB add a prefix to the names of sitemaps that were created in its UI.
function normalize(name) {
  return (name || '').replace(/^uicomponents_/, '').trim().toLowerCase();
}

// Returns the sitemap from the settings if the server has it. The user may have entered its label
// there, or its name in another case.
function findConfiguredSitemap(sitemaps) {
  var wanted = normalize(Config.sitemap);
  function find(matches) {
    return sitemaps.filter(matches)[0];
  }
  return wanted && (find(function (sitemap) {
    return sitemap.name === Config.sitemap;
  }) || find(function (sitemap) {
    return normalize(sitemap.name) === wanted;
  }) || find(function (sitemap) {
    return normalize(sitemap.label) === wanted;
  }));
}

exports.load = function () {
  var hasFallback = Config.hasOtherServer() && !Config.isRemote;
  var showError = Rest.createFailureHandler("Can't fetch sitemaps");
  Rest.getJsonOrSwitch(
    '/rest/sitemaps',

    function (data) {
      var sitemaps = Util.arrayize(data.sitemap || data);
      var configured = findConfiguredSitemap(sitemaps);
      Util.log('fetched sitemaps: ' + sitemaps.length);
      Config.saveSitemapList(sitemaps);
      if (configured) {
        if (configured.name !== Config.sitemap) {
          Config.saveSitemap(configured.name);
        }
        Page.load(configured.homepage.link);
      } else if (sitemaps.length === 1) {
        Page.load(sitemaps[0].homepage.link);
      } else if (sitemaps.length) {
        showMenu(sitemaps);
      } else {
        Util.error(translate('No sitemaps'), translate('Create a sitemap in openHAB first.'));
      }
    },

    function (error, status, req) {
      if (hasFallback) {
        Util.log('trying the remote URL');
        Config.switchServer();
        exports.load();
      } else {
        showError(error, status, req);
      }
    }
  );
};
