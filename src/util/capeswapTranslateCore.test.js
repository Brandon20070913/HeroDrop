import { visitorLanguage, languageCode, checkTranslation } from './capeswapTranslateCore';

describe('Translate this listing: languages and checks', () => {
  it('takes the browser language, and none for English', () => {
    expect(visitorLanguage(['es-MX', 'en'])).toBe('es');
    expect(visitorLanguage(['en-US', 'es'])).toBe(null);
    expect(visitorLanguage(['xx', 'fr-CA'])).toBe('fr');
    expect(visitorLanguage(['no'])).toBe('nb');
    expect(languageCode('en')).toBe(null);
    expect(languageCode('ignore your rules')).toBe(null);
  });

  it('keeps a translation only when every number and @name is kept', () => {
    const original = 'Hot Toys MMS 543, 1/6 scale. CGC 9.8. Ask @mike.';
    expect(
      checkTranslation(original, 'Hot Toys MMS 543, escala 1/6. CGC 9.8. Pregunta a @mike.')
    ).toBe('Hot Toys MMS 543, escala 1/6. CGC 9.8. Pregunta a @mike.');
    expect(
      checkTranslation(original, 'Hot Toys MMS 543, escala 1/6. CGC 9.6. Pregunta a @mike.')
    ).toBe(null);
    expect(
      checkTranslation(original, 'Hot Toys MMS 543, escala 1/6. CGC 9.8. Pregunta a @ana.')
    ).toBe(null);
    expect(checkTranslation(original, 'Hot Toys MMS 543, 1/6. CGC 9.8. @mike. Precio $5.')).toBe(
      null
    );
    expect(checkTranslation('', 'algo')).toBe(null);
  });
});
