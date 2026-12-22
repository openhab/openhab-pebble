'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { createLoader } = require('./load');

// Sends a command to a server that gives these responses: an answer, or the status and body of an error.
function send(text, ...responses) {
  const result = { requests: [], errors: [] };
  const load = createLoader({
    view: { createCard: (title, body) => ({ scrollable() {}, body: (newBody) => { result.shown = newBody; } }) },
    windowmgr: { push() {} },
    util: { log() {} },
    config: {},
    'ui/voice': {},
    rest: {
      postText(url, body, success, failure, headers) {
        const response = responses[result.requests.length];
        result.requests.push([url, body, headers]);
        if (typeof response === 'string') {
          success(response);
        } else {
          failure(response.body, response.status);
        }
      },
      createFailureHandler: (message) => (body, status) => result.errors.push(`${message}: ${status}`)
    }
  }, { navigator: { language: 'de-DE' } });
  load('voicecommand').send(text);
  return result;
}

const missing = { status: 404, body: '{"error":{"message":"Item VoiceCommand does not exist!"}}' };

test('sends voice commands to the item if there is one', () => {
  const { requests, shown } = send('Licht im Büro an', '');
  assert.deepStrictEqual(requests, [['/rest/items/VoiceCommand', 'Licht im Büro an', undefined]]);
  assert.strictEqual(shown, 'An openHAB gesendet.');
});

test('sends voice commands to the interpreter otherwise, and shows its answer', () => {
  const { requests, shown } = send('Licht an', missing, 'Ok.');
  assert.deepStrictEqual(requests[1], ['/rest/voice/interpreters', 'Licht an', { 'Accept-Language': 'de' }]);
  assert.strictEqual(shown, 'Ok.');
  assert.strictEqual(send('Licht an', missing, '').shown, 'An openHAB gesendet.');
  assert.strictEqual(send('Licht an', missing, 'a'.repeat(5000)).shown.length, 800);
});

test('explains why a voice command failed', () => {
  assert.strictEqual(send('?', missing, { status: 400, body: '{"error":{"message":"Nicht verstanden."}}' }).shown, 'Nicht verstanden.');
  assert.match(send('?', missing, { status: 404, body: '' }).shown, /^Lege in openHAB ein Item namens VoiceCommand an/);
  assert.strictEqual(send('?', missing, { status: 0, body: 'timeout' }).shown, 'openHAB hat nicht rechtzeitig geantwortet.');
  for (const responses of [[{ status: 401, body: '' }], [missing, { status: 401, body: '' }], [missing, { status: 400, body: 'Bad Request' }]]) {
    const { errors, shown } = send('?', ...responses);
    assert.deepStrictEqual(errors, [`Can't send voice command: ${responses.at(-1).status}`]);
    assert.strictEqual(shown, undefined);
  }
});

test('sends what the user has said, or explains that there is no microphone', () => {
  const dictate = (event) => {
    const results = [];
    const load = createLoader({
      view: {},
      windowmgr: {},
      util: { log() {}, error: (title, message) => results.push(message) },
      config: { confirmVoice: false },
      rest: {},
      'ui/voice': { dictate: (type, confirm, callback) => { results.push(confirm); callback(event); } }
    });
    const VoiceCommand = load('voicecommand');
    VoiceCommand.send = (text) => results.push(text);
    VoiceCommand.dictate();
    return results;
  };
  assert.deepStrictEqual(dictate({ err: null, transcription: 'Licht an' }), [false, 'Licht an']);
  assert.deepStrictEqual(dictate({ err: 'noMicrophone' }), [false, 'This watch has no microphone.']);
  assert.deepStrictEqual(dictate({ err: 'failureTranscriptionRejected' }), [false]);
});
