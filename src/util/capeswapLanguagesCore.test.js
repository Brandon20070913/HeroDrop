import { IntlMessageFormat } from 'intl-messageformat';
import {
  isArgumentElement,
  isDateElement,
  isNumberElement,
  isPluralElement,
  isSelectElement,
  isTimeElement,
  parse,
} from '@formatjs/icu-messageformat-parser';

import english from '../translations/en.json';
import {
  directionOfLocale,
  FIRST_STRONG_ISOLATE,
  hasLeftToRightWords,
  isolatedLine,
  languageMessages,
  POP_DIRECTIONAL_ISOLATE,
  offeredLanguages,
  pickedLanguage,
  valuesForOnePeriod,
  withOnePeriod,
} from './capeswapLanguagesCore';

const codes = list => list.map(l => l.code);

describe('offeredLanguages', () => {
  it('offers nothing while the switch is off', () => {
    expect(offeredLanguages({ languages: false, rightToLeft: true })).toEqual([]);
    expect(offeredLanguages()).toEqual([]);
  });

  it('offers 18 languages, Arabic only with the right-to-left switch too', () => {
    const without = codes(offeredLanguages({ languages: true }));
    expect(without).toHaveLength(18);
    expect(without).not.toContain('ar');
    expect(without).toEqual(expect.arrayContaining(['de', 'ja', 'zh', 'pt-BR', 'hi', 'tr']));

    const withRtl = codes(offeredLanguages({ languages: true, rightToLeft: true }));
    expect(withRtl).toHaveLength(19);
    expect(withRtl).toContain('ar');
  });
});

describe('pickedLanguage', () => {
  const on = { languages: true, rightToLeft: false };

  it('takes a language on offer from the cookie', () => {
    expect(pickedLanguage('de', on)).toBe('de');
    expect(pickedLanguage(' pt-BR ', on)).toBe('pt-BR');
  });

  it('falls back to English for anything else', () => {
    expect(pickedLanguage('', on)).toBeNull();
    expect(pickedLanguage(undefined, on)).toBeNull();
    expect(pickedLanguage('xx', on)).toBeNull();
    expect(pickedLanguage('<script>', on)).toBeNull();
    expect(pickedLanguage('de', { languages: false })).toBeNull();
    expect(pickedLanguage('ar', on)).toBeNull();
    expect(pickedLanguage('ar', { languages: true, rightToLeft: true })).toBe('ar');
  });
});

describe('languageMessages', () => {
  const english = {
    'Topbar.login': 'Log in',
    'Topbar.inbox': 'Inbox',
    'HeroDrop.cart.empty': 'Your cart is empty.',
    'HeroDrop.promo.offer': '10% off',
    'Topbar.signup': 'Sign up',
  };
  const files = {
    stock: {
      'Topbar.login': 'Anmelden',
      'Topbar.inbox': 'Posteingang',
      'Topbar.signup': 'Registrieren',
    },
    own: {
      messages: { 'HeroDrop.cart.empty': 'Dein Warenkorb ist leer.' },
      console: {
        'Topbar.inbox': ['Messages', 'Nachrichten'],
        'Topbar.signup': ['Join', 'Mitmachen'],
      },
    },
  };

  it('uses the translation, with English where there is none', () => {
    const messages = languageMessages(english, {}, files);
    expect(messages['Topbar.login']).toBe('Anmelden');
    expect(messages['HeroDrop.cart.empty']).toBe('Dein Warenkorb ist leer.');
    expect(messages['HeroDrop.promo.offer']).toBe('10% off');
  });

  it('keeps the translation where Console still says what en.json says', () => {
    const messages = languageMessages(english, { 'Topbar.login': 'Log in' }, files);
    expect(messages['Topbar.login']).toBe('Anmelden');
  });

  it('uses the translated Console wording while Console says the English it came from', () => {
    const messages = languageMessages(english, { 'Topbar.inbox': 'Messages' }, files);
    expect(messages['Topbar.inbox']).toBe('Nachrichten');
  });

  it("shows the owner's newer Console wording in English rather than an old translation", () => {
    const messages = languageMessages(
      english,
      { 'Topbar.signup': 'Create account', 'Topbar.login': 'Sign in' },
      files
    );
    expect(messages['Topbar.signup']).toBe('Create account');
    expect(messages['Topbar.login']).toBe('Sign in');
  });

  it('keeps Console-only texts', () => {
    expect(languageMessages(english, { 'New.key': 'Hello' }, files)['New.key']).toBe('Hello');
  });

  it('adds no marks to a left-to-right language', () => {
    const messages = languageMessages(english, { 'Topbar.signup': 'Create account' }, files);
    Object.values(messages).forEach(text => {
      expect(text).not.toContain(FIRST_STRONG_ISOLATE);
      expect(text).not.toContain(POP_DIRECTIONAL_ISOLATE);
    });
  });
});

// New 12 (7): lines that stay in English on an Arabic page read left to right
describe('languageMessages on a right-to-left page', () => {
  const isolated = text => `${FIRST_STRONG_ISOLATE}${text}${POP_DIRECTIONAL_ISOLATE}`;
  const english = {
    'HeroDrop.cart.empty': 'Your cart is empty.',
    'HeroDrop.guaranteeStrip.line': 'Every order is covered by the CapeSwap Guarantee.',
    'HeroDrop.promo.max': 'Max {amount} off.',
    'HeroDrop.photos.count': '{count, plural, one {# photo} other {# photos}}',
    'ListingCard.price': '{priceValue} {pricePerUnit}',
    'HeroDrop.address.phonePlaceholder': '(555) 123-4567',
    'Topbar.inbox': 'Inbox',
    'Topbar.signup': 'Sign up',
  };
  const files = {
    own: {
      messages: { 'HeroDrop.cart.empty': 'سلتك فارغة.' },
      console: { 'Topbar.inbox': ['Messages', 'الرسائل'] },
    },
  };
  const arabic = hosted => languageMessages(english, hosted, files, { rightToLeft: true });

  it('wraps a line that stays in English in isolate marks', () => {
    const messages = arabic({});
    expect(messages['HeroDrop.guaranteeStrip.line']).toBe(
      isolated('Every order is covered by the CapeSwap Guarantee.')
    );
    expect(messages['HeroDrop.promo.max']).toBe(isolated(`Max ${isolated('{amount}')} off.`));
    expect(messages['HeroDrop.photos.count']).toBe(
      isolated('{count, plural, one {# photo} other {# photos}}')
    );
  });

  it('leaves translated lines as they are', () => {
    const messages = arabic({ 'Topbar.inbox': 'Messages' });
    expect(messages['HeroDrop.cart.empty']).toBe('سلتك فارغة.');
    expect(messages['Topbar.inbox']).toBe('الرسائل');
  });

  it('leaves lines with no words as they are', () => {
    const messages = arabic({});
    expect(messages['ListingCard.price']).toBe('{priceValue} {pricePerUnit}');
    expect(messages['HeroDrop.address.phonePlaceholder']).toBe('(555) 123-4567');
  });

  it("wraps the owner's newer Console wording, which shows in English", () => {
    const messages = arabic({ 'Topbar.inbox': 'Your messages', 'Topbar.signup': 'Join' });
    expect(messages['Topbar.inbox']).toBe(isolated('Your messages'));
    expect(messages['Topbar.signup']).toBe(isolated('Join'));
  });
});

describe('hasLeftToRightWords', () => {
  it('finds English words, also inside plural forms and around tags', () => {
    expect(hasLeftToRightWords('Every order is covered.')).toBe(true);
    expect(hasLeftToRightWords('{count, plural, one {# photo} other {# photos}}')).toBe(true);
    expect(hasLeftToRightWords('<b>{amount}</b> off')).toBe(true);
    expect(hasLeftToRightWords('Türkçe')).toBe(true);
  });

  it('finds none in argument names, numbers, prices and other scripts', () => {
    expect(hasLeftToRightWords('{title}, {price}')).toBe(false);
    expect(hasLeftToRightWords('{count, plural, one {#} other {#}}')).toBe(false);
    expect(hasLeftToRightWords('{amount, number, ::currency/USD}')).toBe(false);
    expect(hasLeftToRightWords('(555) 123-4567')).toBe(false);
    expect(hasLeftToRightWords('$94.50')).toBe(false);
    expect(hasLeftToRightWords('<b>{amount}</b>')).toBe(false);
    expect(hasLeftToRightWords('سلتك فارغة.')).toBe(false);
  });
});

describe('directionOfLocale', () => {
  it('is right to left for Arabic only', () => {
    expect(directionOfLocale('ar')).toBe('rtl');
    expect(directionOfLocale('de')).toBe('ltr');
    expect(directionOfLocale('en-US')).toBe('ltr');
    expect(directionOfLocale(undefined)).toBe('ltr');
  });
});

describe('isolatedLine', () => {
  const marks = /[\u2068\u2069]/g;

  it('marks the whole line and each filled-in value', () => {
    expect(isolatedLine('Ends {date}.')).toBe(
      `${FIRST_STRONG_ISOLATE}Ends ${FIRST_STRONG_ISOLATE}{date}${POP_DIRECTIONAL_ISOLATE}.${POP_DIRECTIONAL_ISOLATE}`
    );
    expect(isolatedLine('{count, plural, one {# photo} other {# photos}}')).toBe(
      `${FIRST_STRONG_ISOLATE}{count, plural, one {# photo} other {# photos}}${POP_DIRECTIONAL_ISOLATE}`
    );
  });

  it("marks values inside a choice but not a choice's own wording", () => {
    const shown = text =>
      isolatedLine(text)
        .replace(/\u2068/g, '[')
        .replace(/\u2069/g, ']');
    expect(shown('{percent, select, none {Sale} other {Sale ({percent}% off)}}')).toBe(
      '[{percent, select, none {Sale} other {Sale ([{percent}]% off)}}]'
    );
    expect(shown('{hours} {hours, plural, one {hour} other {hours}}')).toBe(
      '[[{hours}] {hours, plural, one {hour} other {hours}}]'
    );
    expect(shown("Use '{code}' as is")).toBe("[Use '{code}' as is]");
  });

  // Every English line, marked, still reads the same words (only the invisible marks are added)
  it('changes no words of any line in en.json', () => {
    // A stand-in value for every value a line fills in, by the kind of value it is
    const valuesOf = elements =>
      elements.reduce((values, element) => {
        if (isPluralElement(element) || isNumberElement(element)) {
          values[element.value] = 2;
        } else if (isDateElement(element) || isTimeElement(element)) {
          values[element.value] = new Date(Date.UTC(2027, 0, 20));
        } else if (isSelectElement(element)) {
          values[element.value] = 'other';
        } else if (isArgumentElement(element)) {
          values[element.value] = `<${element.value}>`;
        }
        const options = element.options ? Object.values(element.options) : [];
        options.forEach(option => Object.assign(values, valuesOf(option.value)));
        return values;
      }, {});
    const format = text => {
      const values = valuesOf(parse(text, { ignoreTag: true }));
      return new IntlMessageFormat(text, 'en', undefined, { ignoreTag: true }).format(values);
    };
    const keys = Object.keys(english);
    keys.forEach(key => {
      const text = english[key];
      expect([key, format(isolatedLine(text)).replace(marks, '')]).toEqual([key, format(text)]);
    });
    expect(keys.length).toBeGreaterThan(5000);
  });
});

describe('valuesForOnePeriod', () => {
  const russianDay = '31 июля 2027 г.';

  it('gives a date that ends a sentence one period', () => {
    const message = 'Заканчивается {date}.';
    const values = valuesForOnePeriod(message, { date: russianDay });
    expect(values).toEqual({ date: '31 июля 2027 г' });
    expect(new IntlMessageFormat(message, 'ru').format(values)).toBe(
      'Заканчивается 31 июля 2027 г.'
    );
    expect(valuesForOnePeriod('Sale ends {date}. Shop now', { date: '28. Jan.' })).toEqual({
      date: '28. Jan',
    });
  });

  it('keeps the mark of a date in the middle of a sentence', () => {
    const values = { date: russianDay };
    expect(valuesForOnePeriod('Действует до {date}, продлеваться не будет.', values)).toBe(values);
    expect(valuesForOnePeriod('С {date} по {date}.', values)).toBe(values);
    expect(valuesForOnePeriod('{start} – {end}.', { start: '28 янв.', end: '30 янв.' })).toEqual({
      start: '28 янв.',
      end: '30 янв',
    });
  });

  it('leaves other values alone', () => {
    const values = { a: 'July 31, 2027', b: 'Wait...', c: 2, d: null, e: { text: 'x.' } };
    expect(valuesForOnePeriod('{a}. {b}. {c}. {d}. {e}.', values)).toBe(values);
    expect(valuesForOnePeriod(undefined, { date: russianDay })).toEqual({ date: russianDay });
    expect(valuesForOnePeriod('Ends {date}.', undefined)).toBeUndefined();
  });

  it('is used by formatMessage, and nothing else changes', () => {
    const formatMessage = jest.fn(() => 'line');
    const intl = { locale: 'ru', messages: { end: 'Ends {date}.' }, formatMessage, other: 1 };
    const onePeriodIntl = withOnePeriod(intl);
    expect(onePeriodIntl.formatMessage({ id: 'end' }, { date: russianDay })).toBe('line');
    expect(formatMessage).toHaveBeenCalledWith({ id: 'end' }, { date: '31 июля 2027 г' });
    expect(onePeriodIntl.$t({ id: 'x', defaultMessage: '{a}.' }, { a: 'b.' }, { ignoreTag: true }));
    expect(formatMessage).toHaveBeenLastCalledWith(
      { id: 'x', defaultMessage: '{a}.' },
      { a: 'b' },
      { ignoreTag: true }
    );
    expect(onePeriodIntl.other).toBe(1);
    expect(onePeriodIntl.locale).toBe('ru');
  });

  it('shows one period after a Russian date in the lines that end with one', () => {
    const files = {
      stock: require('../translations/ru.json'),
      own: require('../translations/new12/ru.json'),
    };
    const messages = languageMessages(english, {}, files);
    const long = new Intl.DateTimeFormat('ru', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(2027, 6, 31, 12)));
    const short = new Intl.DateTimeFormat('ru', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(2027, 0, 28, 12)));
    expect([long, short]).toEqual(['31 июля 2027 г.', '28 янв.']);
    const lines = {
      'HeroDrop.promo.home.terms': { maxOff: '$40', endDate: long },
      'HeroDrop.grandOpeningTerms.ended': { endDate: long },
      'HeroDrop.promo.box.error.expired': { endDate: long, minOrder: '$10' },
      'HeroDrop.shopCode.rowEnds': { date: long },
      'HeroDrop.sale.ends': { date: short },
      'HeroDrop.sale.current.on': { percent: 10, count: 2, start: short, end: long },
      'HeroDrop.invite.feeNow': { percent: 5, date: long },
    };
    Object.entries(lines).forEach(([key, values]) => {
      const format = v => new IntlMessageFormat(messages[key], 'ru').format(v);
      expect(format(values)).toMatch(/\.\./);
      const line = format(valuesForOnePeriod(messages[key], values));
      expect([key, /\.\./.test(line)]).toEqual([key, false]);
      const day = values.date || values.end || values.endDate;
      expect(line.replace(/\s+/g, '')).toContain(day.replace(/\s+/g, ''));
    });
  });
});
