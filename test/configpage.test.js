'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { createLoader } = require('./load');

const { createHtml } = createLoader({})('configpage');
const sitemaps = [{ name: 'default', label: 'Smartnest' }, { name: 'auto', label: 'Auto' }];
const getChoices = (html) => [.../<select id="sitemap">(.*?)<\/select>/.exec(html)[1].matchAll(/value="(.*?)">(.*?)</g)]
  .map(([, value, label]) => `${value}: ${label}`);

test('offers the sitemaps of the server', () => {
  const known = [': Ask on the watch', 'default: Smartnest', 'auto: Auto'];
  assert.deepStrictEqual(getChoices(createHtml({}, sitemaps)), known);
  assert.deepStrictEqual(getChoices(createHtml({ sitemap: 'auto' }, sitemaps)), known);
  // saving the settings must not reset a sitemap that isn't available at the moment
  assert.deepStrictEqual(getChoices(createHtml({ sitemap: 'other' }, sitemaps)), [...known, 'other: other']);
  assert.match(createHtml({ sitemap: 'other' }, []), /<input id="sitemap" type="text"/);
});

test('does not let the server change the settings page', () => {
  const html = createHtml({ sitemap: '</script>' }, [{ name: `"'&`, label: '<img>' }]);
  assert.ok(html.includes('<option value="&#34;&#39;&#38;">&#60;img&#62;</option>'));
  assert.ok(html.includes('<option value="&#60;/script&#62;">&#60;/script&#62;</option>'));
  assert.ok(html.includes('"sitemap":"\\u003c/script>"'));
});

test('shares nothing with other apps unless the user turns it on', () => {
  const getValues = (options) => {
    const { shareWithApps, acceptCommands } = JSON.parse(/\)\((\{.*?\}),"pebblejs/.exec(createHtml(options, []))[1]);
    return [shareWithApps, acceptCommands];
  };
  assert.deepStrictEqual(getValues({}), ['off', 'off']);
  assert.deepStrictEqual(getValues({ shareWithApps: 'on' }), ['on', 'off']);
  assert.deepStrictEqual(getValues({ acceptCommands: 'on' }), ['off', 'on']);
});
