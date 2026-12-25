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

// A library to display an OpenHAB sitemap page

var Util = require('util');
var View = require('view');
var WindowMgr = require('windowmgr');
var Setpoint = require('setpoint');
var Shutter = require('shutter');
var Mapping = require('mapping');
var VoiceCommand = require('voicecommand');
var Item = require('item');
var Label = require('label');
var Rest = require('rest');
var Refresh = require('refresh');
var NumberState = require('number');
/* global module */
var exports = module.exports = {};

// openHAB 1 used other names than later versions
function getWidgets(parent) {
  return Util.arrayize(parent.widget || parent.widgets || []);
}

function getMappings(widget) {
  return Util.arrayize(widget.mapping || widget.mappings || []);
}

function formatState(widget) {
  var isPercent = /^(Dimmer|Color)$/.test(Item.getType(widget.item));
  var number = isPercent && Item.parseNumber(widget.item, widget.item.state);
  return number ? number.value + ' %' : widget.state || widget.item.state;
}

// returns the menu entry for a widget, or undefined if it can't be shown
function createEntry(widget) {
  if (widget.visibility === false) {
    return undefined;
  }
  var entry = Label.split(widget.label);
  switch (widget.type) {
    case 'Group':
    case 'Text':
      break;
    case 'Slider':
    case 'Setpoint':
    case 'Switch':
    case 'Selection':
    case 'Colorpicker':
      // the label only contains the state if the sitemap says how to format it
      if (!('subtitle' in entry)) {
        entry.subtitle = formatState(widget);
        getMappings(widget).forEach(function (mapping) {
          if (mapping.command === widget.item.state) {
            entry.subtitle = mapping.label;
          }
        });
      }
      break;
    default:
      // e.g. charts, images, videos and web pages
      Util.log('unsupported widget type: ' + widget.type);
      return undefined;
  }
  // an update must be able to remove the subtitle
  entry.subtitle = entry.subtitle || '';
  return entry;
}

// Returns the menu sections of a page. For each section, widgets lists the ones that are shown.
function createSections(data) {
  var sections = [];
  var widgets = [];
  getWidgets(data).forEach(function (widget) {
    var isFrame = widget.type === 'Frame';
    if (isFrame && widget.visibility === false) {
      return;
    }
    var shown = (isFrame ? getWidgets(widget) : [ widget ]).filter(createEntry);
    var entries = shown.map(createEntry);
    if (isFrame) {
      sections.push(View.createSection(widget.label, entries));
      widgets.push(shown);
    } else if (shown.length) {
      sections.push({ items: entries });
      widgets.push(shown);
    }
  });
  return { sections: sections, widgets: widgets };
}

function isOn(item) {
  var number = Item.parseNumber(item, item.state);
  return number ? number.value > 0 : item.state === 'ON';
}

// Lets the user control the item of a widget. Calls onChange when its state has changed.
function control(title, widget, onChange) {
  var item = widget.item;
  var mappings = getMappings(widget);
  var type = item ? Item.getType(item) : '';
  switch (widget.type) {
    case 'Switch':
    case 'Selection':
      if (mappings.length) {
        Mapping.change(title, item, mappings, onChange);
      } else if (type === 'Rollershutter') {
        Shutter.show(title, item);
      } else if (widget.type === 'Switch' && /^(Switch|Dimmer|Color|Group)$/.test(type)) {
        Item.sendCommand(item, isOn(item) ? 'OFF' : 'ON', onChange);
      } else {
        Util.log('unsupported item type for ' + widget.type + ': ' + type);
      }
      break;
    case 'Slider':
    case 'Setpoint':
    case 'Colorpicker':
      if (type === 'Rollershutter') {
        Shutter.show(title, item);
      } else if (type === 'Number' || type === 'Group' && NumberState.parse(item.state)) {
        Setpoint.number(title, widget, onChange);
      } else if (/^(Dimmer|Color|Group)$/.test(type)) {
        Setpoint.dimmer(title, widget, onChange);
      } else {
        Util.log('unsupported item type for ' + widget.type + ': ' + type);
      }
      break;
  }
}

function isSameLayout(sections, others) {
  return sections.length === others.length && sections.every(function (section, idx) {
    return section.title === others[idx].title && section.items.length === others[idx].items.length;
  });
}

function isSameWidget(widget, other) {
  return widget.widgetId ? widget.widgetId === other.widgetId :
    Label.split(widget.label).title === Label.split(other.label).title;
}

// returns the section and index of a widget, or of the first entry if it isn't shown any more
function findWidget(widgets, widget) {
  for (var sectionIndex = 0; sectionIndex < widgets.length; sectionIndex++) {
    for (var itemIndex = 0; itemIndex < widgets[sectionIndex].length; itemIndex++) {
      if (widget && isSameWidget(widget, widgets[sectionIndex][itemIndex])) {
        return { sectionIndex: sectionIndex, itemIndex: itemIndex };
      }
    }
  }
  return { sectionIndex: 0, itemIndex: 0 };
}

function createMenu(url, data) {
  var page = createSections(data);
  var menu = View.createMenu(page.sections);

  function getWidget(e) {
    return (page.widgets[e.sectionIndex] || [])[e.itemIndex];
  }

  // shows the current states, and returns whether anything has changed
  function update(newData) {
    var newPage = createSections(newData);
    var isChanged = false;
    if (isSameLayout(page.sections, newPage.sections)) {
      newPage.sections.forEach(function (section, sectionIndex) {
        section.items.forEach(function (entry, itemIndex) {
          var oldEntry = page.sections[sectionIndex].items[itemIndex];
          if (entry.title !== oldEntry.title || entry.subtitle !== oldEntry.subtitle) {
            isChanged = true;
            menu.item(sectionIndex, itemIndex, entry);
          }
        });
      });
      // the menu has copied the changes into its sections
      page.widgets = newPage.widgets;
    } else {
      isChanged = true;
      // only the watch knows which entry is selected
      menu.selection(function (e) {
        var selected = findWidget(newPage.widgets, getWidget(e));
        page = newPage;
        menu.replaceSections(page.sections, selected.sectionIndex, selected.itemIndex);
      });
    }
    return isChanged;
  }
  var restartRefresh = Refresh.create(menu, url, update);

  menu.on('select', function (e) {
    var widget = getWidget(e);
    if (!widget) {
      // the placeholder of an empty section
      return;
    }
    if (widget.linkedPage) {
      exports.load(widget.linkedPage.link);
      return;
    }
    // a response from before the command would show the old state again
    restartRefresh();
    control(e.item.title, widget, function () {
      menu.item(e.sectionIndex, e.itemIndex, createEntry(widget));
      // the server knows how to format the new state
      restartRefresh(1000);
    });
  });
  menu.on('longSelect', VoiceCommand.dictate);
  return menu;
}

exports.load = function (url) {
  Rest.getJson(
    url,
    function (data) {
      WindowMgr.push(createMenu(url, data));
    },
    Rest.createFailureHandler("Can't fetch page")
  );
};
