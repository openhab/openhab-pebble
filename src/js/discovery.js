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

// A library to find an openHAB server in the local network

var Rest = require('rest');
var Util = require('util');
/* global module */
var exports = module.exports = {};

// Apps can't browse for mDNS services, but phones resolve host names that end in ".local" through
// mDNS. openHAB announces the host name of its machine there, so we try the usual names.
var CANDIDATES = ['http://openhab.local:8080', 'http://openhabian.local:8080'];
var CANDIDATE_TIMEOUT = 4000;

// These home networks are tried first, and also if the router doesn't answer.
var COMMON_NETWORKS = ['192.168.0.', '192.168.1.', '192.168.178.', '192.168.2.', '10.0.0.'];
var OTHER_NETWORKS = ['10.0.1.', '10.1.1.', '172.16.0.'];
// The guest network of FRITZ!Box routers. They answer there from the home network as well, but
// phones in the guest network can't reach a server at home.
var GUEST_NETWORK = '192.168.179.';
// Routers and servers may need more than a second. This is most important for the networks that
// are common, while there are many others to try.
var COMMON_ROUTER_TIMEOUT = 3000;
var OTHER_ROUTER_TIMEOUT = 2000;
var SERVER_TIMEOUT = 3000;
var MAX_PARALLEL = 40;
// some routers and proxies answer for every address
var MAX_NETWORKS = 5;

// Sends a request without credentials, because we don't know who answers. Calls back once, with
// the request. Unlike ajax, this closes connections that take too long, as most addresses never
// answer. Returns a function to cancel.
function probe(url, timeout, callback) {
  var req = new XMLHttpRequest();
  var timer;
  function finish() {
    if (callback) {
      var done = callback;
      callback = null;
      clearTimeout(timer);
      done(req);
    }
  }
  timer = setTimeout(function () {
    finish();
    req.abort();
  }, timeout);
  req.onreadystatechange = function () {
    if (req.readyState === 4) {
      finish();
    }
  };
  req.open('GET', url, true);
  req.setRequestHeader('Accept', 'application/json');
  req.send();
  return function () {
    if (callback) {
      callback = null;
      clearTimeout(timer);
      req.abort();
    }
  };
}

// Probes several URLs at a time. Calls back once, with the first URL whose answer is accepted or
// with nothing, and with whether the phone app has blocked requests. Returns a function to cancel.
function probeAll(urls, timeout, accept, callback) {
  var next = 0;
  var running = {};
  var active = 0;
  var isBlocked = false;

  function cancel() {
    callback = null;
    for (var url in running) {
      running[url]();
    }
    running = {};
  }

  function finish(url) {
    var done = callback;
    cancel();
    done(url, isBlocked);
  }

  function start(url) {
    var isDone = false;
    active++;
    var cancelProbe = probe(url, timeout, function (req) {
      isDone = true;
      delete running[url];
      active--;
      isBlocked = isBlocked || Rest.isBlocked(req);
      if (callback) {
        if (accept(req)) {
          finish(url);
        } else {
          // not directly, as a failure may be reported while the request is being sent
          setTimeout(startMore, 0);
        }
      }
    });
    if (!isDone) {
      running[url] = cancelProbe;
    }
  }

  function startMore() {
    while (callback && active < MAX_PARALLEL && next < urls.length) {
      start(urls[next++]);
    }
    if (callback && !active && next === urls.length) {
      finish();
    }
  }

  setTimeout(startMore, 0);
  return cancel;
}

function isAnyAnswer(req) {
  return req.status > 0;
}

function isOpenHabAnswer(req) {
  if (req.status !== 200) {
    return false;
  }
  try {
    var data = JSON.parse(req.responseText);
    return !!data && !!data.version && data.links instanceof Array;
  } catch (err) {
    return false;
  }
}

// Looks for openHAB on the given servers. Calls back once, with the URL of the first one that
// answers or with nothing, and with whether the phone app has blocked requests.
function findOpenHab(servers, timeout, callback) {
  return probeAll(servers.map(function (server) {
    return server + '/rest/';
  }), timeout, isOpenHabAnswer, function (url, isBlocked) {
    if (url) {
      url = url.replace(/\/rest\/$/, '');
      Util.log('found openHAB at ' + url);
    }
    callback(url, isBlocked);
  });
}

// Tries the usual host names. Calls back like findOpenHab, and returns a function to cancel.
exports.find = function (callback) {
  return findOpenHab(CANDIDATES, CANDIDATE_TIMEOUT, callback);
};

function listRouters(networks) {
  var routers = [];
  networks.forEach(function (network) {
    routers.push('http://' + network + '1/', 'http://' + network + '254/');
  });
  return routers;
}

function listRareNetworks() {
  var known = COMMON_NETWORKS.concat(OTHER_NETWORKS, GUEST_NETWORK);
  var networks = [];
  for (var idx = 0; idx < 256; idx++) {
    var network = '192.168.' + idx + '.';
    if (known.indexOf(network) < 0) {
      networks.push(network);
    }
  }
  return networks;
}

// Looks for a server at every address of the network that the phone is in. Apps can't ask for the
// address of the phone, but only the router of its own network answers, so that is what we look
// for first. Reports each network when its turn comes. Calls back like findOpenHab, and returns a
// function to cancel.
exports.scan = function (onNetwork, callback) {
  var searches = [
    { routers: listRouters(COMMON_NETWORKS.concat(OTHER_NETWORKS)), timeout: COMMON_ROUTER_TIMEOUT },
    { routers: listRouters(listRareNetworks()), timeout: OTHER_ROUTER_TIMEOUT }
  ];
  var networks = COMMON_NETWORKS.slice();
  var scanned = 0;
  var cancel;

  function scanNetwork(network, next) {
    var servers = [];
    for (var host = 1; host < 255; host++) {
      servers.push('http://' + network + host + ':8080');
    }
    scanned++;
    networks = networks.filter(function (other) {
      return other !== network;
    });
    onNetwork(network + 'x');
    cancel = findOpenHab(servers, SERVER_TIMEOUT, function (url, isBlocked) {
      if (url || isBlocked || scanned === MAX_NETWORKS) {
        callback(url, isBlocked);
      } else {
        next();
      }
    });
  }

  // The router of the phone may not answer, while another one in front of it does.
  function scanCommonNetworks() {
    if (networks.length) {
      scanNetwork(networks[0], scanCommonNetworks);
    } else {
      callback();
    }
  }

  function findNetwork() {
    var search = searches[0];
    if (!search) {
      scanCommonNetworks();
      return;
    }
    cancel = probeAll(search.routers, search.timeout, isAnyAnswer, function (url, isBlocked) {
      if (url) {
        var network = /\/\/(.*\.)\d+\/$/.exec(url)[1];
        search.routers = search.routers.filter(function (router) {
          return router.indexOf('//' + network) < 0;
        });
        scanNetwork(network, findNetwork);
      } else if (isBlocked) {
        callback(undefined, true);
      } else {
        searches.shift();
        findNetwork();
      }
    });
  }

  findNetwork();
  return function () {
    cancel();
  };
};
