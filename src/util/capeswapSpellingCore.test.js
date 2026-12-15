const {
  buildVocabulary,
  closestWord,
  spellingSuggestion,
  typoDistance,
  wordsOf,
} = require('./capeswapSpellingCore');

const vocabulary = buildVocabulary(
  [
    'Batman cowl statue',
    'Batman figure, boxed',
    'Wolverine figure',
    'Avengers comic #1',
    'LEGO set 76131',
    'Spider-Man mask',
  ],
  ['deadpool']
);

describe('CapeSwap new 12 (5): spelling help', () => {
  it('fixes a misspelled word and keeps the right ones', () => {
    expect(spellingSuggestion('batmn figure', vocabulary)).toBe('batman figure');
    expect(spellingSuggestion('wolverene', vocabulary)).toBe('wolverine');
    expect(spellingSuggestion('Avengrs comic', vocabulary)).toBe('avengers comic');
    expect(spellingSuggestion('spiderman', vocabulary)).toBe('spider-man');
  });

  it('knows the search word lists too', () => {
    expect(spellingSuggestion('deadpoool', vocabulary)).toBe('deadpool');
  });

  it('suggests nothing when every word is known or nothing is close', () => {
    expect(spellingSuggestion('batman figure', vocabulary)).toBe(null);
    expect(spellingSuggestion('xylophone', vocabulary)).toBe(null);
    expect(spellingSuggestion('', vocabulary)).toBe(null);
    expect(spellingSuggestion('batmn', null)).toBe(null);
  });

  it('leaves short words and numbers alone', () => {
    // "logo" is not "lego", and set numbers are not typos
    expect(closestWord('logo', vocabulary)).toBe(null);
    expect(closestWord('76132', vocabulary)).toBe(null);
  });

  it('picks the most used word when two are as close', () => {
    const words = buildVocabulary(['hulk smash', 'marvel', 'marvel', 'marble']);
    expect(closestWord('marvle', words)).toBe('marvel');
  });

  it('refuses very long searches', () => {
    expect(spellingSuggestion('batmn '.repeat(9), vocabulary)).toBe(null);
  });

  it('cleans words the way the search does', () => {
    expect(wordsOf('  Spider-Man, #1! ')).toEqual(['spider-man', '1']);
    expect(typoDistance('marvl', 'marvel')).toBe(1);
  });
});
