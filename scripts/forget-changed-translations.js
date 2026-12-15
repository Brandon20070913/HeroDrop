/**
 * CapeSwap new 12 (1): drops translations whose English changed after they were translated.
 *
 * src/translations/new12/_english.json keeps a fingerprint of the English each translated line
 * was made from ("translated"). When a line's English changes (or the line is gone from en.json),
 * this removes that line from every language file, so it shows in English until it is translated
 * again.
 *
 * It also keeps the English of the lines Sharetribe's own files translate (src/translations/de.json
 * and the others, "sharetribe"). Those files are the template's, so this script does not change
 * them: when such a line's English changes, give the new wording a new key instead.
 *
 *   node scripts/forget-changed-translations.js          lists the changed lines and removes them
 *   node scripts/forget-changed-translations.js --check  only lists them (exit code 1 if any)
 */

const fs = require('fs');
const path = require('path');
const { englishFingerprint, LANGUAGES } = require('../src/util/capeswapLanguagesCore');

const TRANSLATIONS = path.join(__dirname, '../src/translations');
const FOLDER = path.join(TRANSLATIONS, 'new12');
const FINGERPRINTS = path.join(FOLDER, '_english.json');

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const writeJson = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
const sorted = obj =>
  Object.keys(obj)
    .sort()
    .reduce((all, key) => ({ ...all, [key]: obj[key] }), {});

/**
 * The translated lines whose English is no longer the English they were translated from.
 *
 * @param {Object} english en.json
 * @param {Object} fingerprints _english.json
 * @returns {Array<string>} message keys
 */
const changedKeys = (english, fingerprints) =>
  Object.keys(fingerprints).filter(
    key => !(key in english) || englishFingerprint(english[key]) !== fingerprints[key]
  );

const main = () => {
  const checkOnly = process.argv.includes('--check');
  const english = readJson(path.join(TRANSLATIONS, 'en.json'));
  const fingerprints = readJson(FINGERPRINTS);
  const changed = changedKeys(english, fingerprints.translated);
  const changedSharetribe = changedKeys(english, fingerprints.sharetribe).filter(
    key => key in english
  );

  if (changedSharetribe.length > 0) {
    console.log(
      `English changed for ${changedSharetribe.length} line(s) that Sharetribe's files translate.`
    );
    console.log('Put the new wording under a new key and keep these as the template has them:');
    changedSharetribe.forEach(key => console.log(`  ${key}`));
    process.exitCode = 1;
  }
  if (changed.length === 0) {
    if (changedSharetribe.length === 0) {
      console.log('Every translated line still matches its English.');
    }
    return;
  }
  console.log(`English changed (or was removed) for ${changed.length} translated line(s):`);
  changed.forEach(key => console.log(`  ${key}`));
  if (checkOnly) {
    process.exit(1);
  }

  LANGUAGES.forEach(({ code }) => {
    const file = path.join(FOLDER, `${code}.json`);
    const content = readJson(file);
    changed.forEach(key => delete content.messages[key]);
    writeJson(file, { messages: sorted(content.messages), console: content.console });
  });
  changed.forEach(key => delete fingerprints.translated[key]);
  writeJson(FINGERPRINTS, { ...fingerprints, translated: sorted(fingerprints.translated) });
  console.log('Removed. These lines show in English in every language until translated again.');
};

if (require.main === module) {
  main();
}

module.exports = { changedKeys };
