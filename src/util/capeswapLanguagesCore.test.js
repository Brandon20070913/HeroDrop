import {
  directionOfLocale,
  languageMessages,
  offeredLanguages,
  pickedLanguage,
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
});

describe('directionOfLocale', () => {
  it('is right to left for Arabic only', () => {
    expect(directionOfLocale('ar')).toBe('rtl');
    expect(directionOfLocale('de')).toBe('ltr');
    expect(directionOfLocale('en-US')).toBe('ltr');
    expect(directionOfLocale(undefined)).toBe('ltr');
  });
});
