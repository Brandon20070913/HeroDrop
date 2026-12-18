/**
 * CapeSwap new 12 (1): checks the saved translations in src/translations/new12/.
 *
 * - every offered language has its file, and every line in it is a line of en.json
 * - a translated line takes the same {values} and <tags> as its English, so it can never break a page
 * - rule, offer and Guarantee wording, admin screens and emails stay English (Brandon, Dec 14 2026)
 * - the English of every translated line is still the English it was translated from;
 *   when it is not, run `node scripts/forget-changed-translations.js`
 * - Console's category and listing-field names are translated from the names Console has
 *   (src/util/capeswapMegaMenu.consoleCopy.js), the same in every language
 */
const { parse, TYPE } = require('@formatjs/icu-messageformat-parser');
const english = require('../translations/en.json');
const fingerprints = require('../translations/new12/_english.json');
const { changedKeys } = require('../../scripts/forget-changed-translations');
const { LANGUAGES } = require('./capeswapLanguagesCore');
const { consoleCategories, consoleListingFields } = require('./capeswapMegaMenu.consoleCopy');

const filesByCode = LANGUAGES.reduce(
  (all, { code }) => ({ ...all, [code]: require(`../translations/new12/${code}.json`) }),
  {}
);

// The {values} and <tags> a message uses
const namesIn = message => {
  const names = new Set();
  const walk = elements =>
    elements.forEach(el => {
      if (el.type === TYPE.literal || el.type === TYPE.pound) {
        return;
      }
      names.add(el.type === TYPE.tag ? `<${el.value}>` : `{${el.value}}`);
      if (el.type === TYPE.tag) {
        walk(el.children);
      }
      if (el.type === TYPE.select || el.type === TYPE.plural) {
        Object.values(el.options).forEach(option => walk(option.value));
      }
    });
  walk(parse(message, { ignoreTag: false }));
  return [...names].sort();
};

// Wording that stays English in every language
const RULE_PREFIXES = [
  'HeroDrop.grandOpeningTerms.',
  'HeroDrop.prohibitedItems.',
  'HeroDrop.rightsOwners.',
  'HeroDrop.reliability.',
  'HeroDrop.promo.',
  'HeroDrop.guaranteeBadge.',
  'HeroDrop.guaranteeStrip',
  'HeroDrop.premium.page.terms',
  'HeroDrop.premium.page.plan.monthly.terms',
  'HeroDrop.premium.page.plan.yearly.terms',
  'HeroDrop.gold.page.terms',
  'HeroDrop.launch.sellerProtection.',
  'HeroDrop.cartReminder.email',
  'HeroDrop.discord.',
];
const staysEnglish = key =>
  RULE_PREFIXES.some(prefix => key.startsWith(prefix)) ||
  /guarantee/i.test(key) ||
  /Guarantee|GRANDOPENING|grand opening|Seller Protection/i.test(english[key] || '') ||
  /\.admin[.A-Z]/.test(key);

describe('saved translations', () => {
  it('has a file for every offered language', () => {
    LANGUAGES.forEach(({ code }) => {
      expect(typeof filesByCode[code].messages).toBe('object');
      expect(typeof filesByCode[code].console).toBe('object');
      expect(Object.keys(filesByCode[code].messages).length).toBeGreaterThan(1000);
    });
  });

  it('translates only lines that en.json has', () => {
    LANGUAGES.forEach(({ code }) => {
      const unknown = Object.keys(filesByCode[code].messages).filter(key => !(key in english));
      expect({ code, unknown }).toEqual({ code, unknown: [] });
    });
  });

  it('keeps every {value} and <tag> of the English', () => {
    LANGUAGES.forEach(({ code }) => {
      const { messages, console: consoleWords } = filesByCode[code];
      const differ = Object.entries(messages)
        .filter(([key, text]) => namesIn(text).join() !== namesIn(english[key]).join())
        .map(([key]) => key);
      const differConsole = Object.entries(consoleWords)
        .filter(([, [source, text]]) => namesIn(text).join() !== namesIn(source).join())
        .map(([key]) => key);
      expect({ code, differ, differConsole }).toEqual({ code, differ: [], differConsole: [] });
    });
  });

  it('leaves rule, offer and Guarantee wording, admin screens and emails in English', () => {
    LANGUAGES.forEach(({ code }) => {
      const { messages, console: consoleWords } = filesByCode[code];
      const translated = [
        ...Object.keys(messages).filter(staysEnglish),
        ...Object.entries(consoleWords)
          .filter(
            ([key, [source]]) => staysEnglish(key) || /Guarantee|Seller Protection/i.test(source)
          )
          .map(([key]) => key),
      ];
      expect({ code, translated }).toEqual({ code, translated: [] });
    });
  });

  it('has the English fingerprint of every translated line', () => {
    LANGUAGES.forEach(({ code }) => {
      const missing = Object.keys(filesByCode[code].messages).filter(
        key => !(key in fingerprints.translated)
      );
      expect({ code, missing }).toEqual({ code, missing: [] });
    });
  });

  it('was translated from the English en.json has now (else: node scripts/forget-changed-translations.js)', () => {
    expect(changedKeys(english, fingerprints.translated)).toEqual([]);
  });

  it("keeps the English of the lines Sharetribe's files translate (new wording takes a new key)", () => {
    const changed = changedKeys(english, fingerprints.sharetribe).filter(key => key in english);
    expect(changed).toEqual([]);
  });

  describe("Console's category and listing-field names", () => {
    const namesOf = code => filesByCode[code].listing || {};
    const englishOf = names =>
      Object.entries(names).reduce((all, [key, [source]]) => ({ ...all, [key]: source }), {});

    it('are translated in every language, from the same English', () => {
      const first = englishOf(namesOf(LANGUAGES[0].code));
      expect(Object.keys(first).length).toBeGreaterThan(100);
      LANGUAGES.forEach(({ code }) => {
        const names = namesOf(code);
        expect([code, englishOf(names)]).toEqual([code, first]);
        const empty = Object.keys(names).filter(key => !`${names[key][1] || ''}`.trim());
        expect([code, empty]).toEqual([code, []]);
      });
    });

    it('were translated from the names Console has now (else: update both from Console)', () => {
      const names = englishOf(namesOf(LANGUAGES[0].code));
      const differ = [
        ...consoleCategories.map(c => [`category.${c.id}`, c.name]),
        ...consoleListingFields.flatMap(f =>
          f.enumOptions.map(o => [`field.${f.key}.option.${o.option}`, o.label])
        ),
      ]
        // names without letters ("1:6", "10") need no translation
        .filter(([key, name]) => /\p{L}/u.test(name) && names[key] !== name);
      expect(differ).toEqual([]);
    });
  });
});
