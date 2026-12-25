'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { createLoader } = require('./load');

const root = path.join(__dirname, '..', 'src', 'js');
const languages = fs.readdirSync(path.join(root, 'locales')).map((name) => path.parse(name).name);

const loadFor = (language) => createLoader({}, { navigator: { language } });

test('uses the language of the phone app, or English', () => {
  for (const [locale, language] of [['de-DE', 'de'], ['pt_BR', 'pt'], ['fr', 'fr'], ['en-US', 'en'], ['ja-JP', 'en'], [undefined, 'en']]) {
    assert.strictEqual(loadFor(locale)('i18n').language, language);
  }
  assert.strictEqual(loadFor('de-DE')('i18n').translate('Save'), 'Speichern');
  assert.strictEqual(loadFor('ja-JP')('i18n').translate('Save'), 'Save');
  assert.strictEqual(createLoader({})('i18n').language, 'en');
});

test('has every text in every language', () => {
  const sources = fs.readdirSync(root).filter((name) => name.endsWith('.js'))
    .map((name) => fs.readFileSync(path.join(root, name), 'utf8')).join('\n').replaceAll("\\'", "'");
  const used = new Set();
  // the texts of the settings page and the errors are passed on before they are translated
  for (const pattern of [
    /translate\('(.*?)'\)/g, /createFailureHandler\("(.*?)"\)/g, /(?:label|help|section): '(.*?)'(?:,| })/g, /(?:light|dark|monochrome): '(.*?)'/g
  ]) {
    for (const [, text] of sources.matchAll(pattern)) {
      used.add(text);
    }
  }
  assert.ok(used.size > 40);
  for (const language of languages) {
    const texts = JSON.parse(fs.readFileSync(path.join(root, 'locales', `${language}.json`), 'utf8'));
    assert.deepStrictEqual(Object.keys(texts).sort(), [...used].sort(), language);
    assert.strictEqual(loadFor(language)('i18n').language, language);
    // they become part of the HTML of the settings page
    Object.values(texts).forEach((text) => assert.match(text, /^[^<>&"]+$/));
  }
});

test('translates the settings page', () => {
  for (const language of languages) {
    const html = loadFor(language)('configpage').createHtml({}, []);
    assert.ok(html.includes(`<html lang="${language}">`));
    assert.ok(!html.includes('Used within your home network'));
    assert.ok(!html.includes('>Save<'));
  }
  assert.ok(loadFor('en')('configpage').createHtml({}, []).includes('>Save<'));
});
