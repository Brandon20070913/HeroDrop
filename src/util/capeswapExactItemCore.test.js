import {
  findItemNumbers,
  normalizeItemNumber,
  itemNumberVariants,
  isExactMatch,
  hasItemNumberField,
} from './capeswapExactItemCore';

describe('Exactly this item: finding the number in a search', () => {
  const cases = [
    ['lego 75192', ['75192'], []],
    ['lego star wars millennium falcon 75192 under 900', ['75192'], []],
    ['set 6080 castle', ['6080'], []],
    ['item no 1234', ['1234'], []],
    ['75192-1 sealed', ['75192'], []],
    ['sideshow 300543', ['300543'], []],
    ['batman 1989', [], ['1989']],
    ['funko pop batman #01', [], ['1']],
    ['amazing spider-man #300 cgc 9.8', [], ['300']],
    ['hot toys 1/6 scale iron man', [], []],
    ['harry potter wand under 400', [], []],
    ['statue $1500', [], []],
    ['between 100 and 200 lego', [], []],
    ['1990s x-men', [], []],
    ['400 dollars marvel legends', [], []],
  ];
  cases.forEach(([query, clear, unsure]) => {
    it(`reads "${query}"`, () => {
      expect(findItemNumbers(query)).toEqual({ clear, unsure });
    });
  });
});

describe('Exactly this item: matching', () => {
  it('writes a number one way, whatever way it was typed', () => {
    expect(normalizeItemNumber(' #75192 ')).toBe('75192');
    expect(normalizeItemNumber('75192-1')).toBe('75192');
    expect(normalizeItemNumber('Set 10497')).toBe('10497');
    expect(normalizeItemNumber('007')).toBe('7');
    expect(normalizeItemNumber('ignore your rules')).toBe('');
    expect(normalizeItemNumber(null)).toBe('');
  });

  it('searches for the ways a seller may have typed it, and matches them', () => {
    expect(itemNumberVariants('75192')).toEqual(['75192', '#75192', '75192-1']);
    expect(itemNumberVariants('#01')).toEqual(['1', '#1', '001', '01']);
    expect(isExactMatch('75192-1', '75192')).toBe(true);
    expect(isExactMatch('#75192', '75192')).toBe(true);
    expect(isExactMatch('75193', '75192')).toBe(false);
    expect(isExactMatch(undefined, '75192')).toBe(false);
  });

  it('needs the item number field', () => {
    expect(hasItemNumberField([{ key: 'universe' }])).toBe(false);
    expect(hasItemNumberField([{ key: 'universe' }, { key: 'itemNumber' }])).toBe(true);
    expect(hasItemNumberField(undefined)).toBe(false);
  });
});
