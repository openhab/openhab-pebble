'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

// returns the names of the commands within the first match of a list in a file
function readCommands(file, list, command) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  return [ ...source.match(list)[1].matchAll(command) ].map((match) => match[1]);
}

test('the watch and the phone use the same numbers for their commands', () => {
  const watch = readCommands('src/simply/simply_msg_commands.h', /enum Command \{([^}]*)\}/, /Command(\w+)/g);
  const phone = readCommands('src/js/ui/simply-pebble.js', /CommandPackets = \[([^\]]*)\]/, /(\w+)Packet,/g);

  assert.ok(watch.length > 0);
  assert.deepStrictEqual(phone.map((name) => name.replace('VoiceDictation', 'Voice')), watch);
});
