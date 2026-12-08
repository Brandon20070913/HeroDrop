const { comparableName, stickerBrandOf } = require('./capeswapProofCore');

const LIST = [
  { name: 'Hot Toys' },
  { name: 'Good Smile Company', tip: 'Look for the hologram on the back.' },
  { name: 'Pop Mart', tip: '  ' },
];

describe('Sticker & Seal Check (5): the brand list', () => {
  it('compares names without caring about capitals, spaces or punctuation', () => {
    expect(comparableName('Good Smile Company')).toBe('goodsmilecompany');
    expect(comparableName('good-smile-company')).toBe(comparableName('GoodSmile  Company'));
    expect(comparableName('Pokémon')).toBe('pokemon');
    expect(comparableName(null)).toBe('');
  });

  it('finds the brand by its option ID or its label, with its tip', () => {
    expect(stickerBrandOf(['hot-toys'], LIST)).toEqual({ name: 'Hot Toys', tip: null });
    expect(stickerBrandOf(['gsc', 'Good Smile Company'], LIST)).toEqual({
      name: 'Good Smile Company',
      tip: 'Look for the hologram on the back.',
    });
    // An empty tip means the default tip
    expect(stickerBrandOf(['pop-mart'], LIST).tip).toBeNull();
  });

  it('answers null for a brand that is not on the list, or no brand', () => {
    expect(stickerBrandOf(['funko', 'Funko'], LIST)).toBeNull();
    expect(stickerBrandOf([], LIST)).toBeNull();
    expect(stickerBrandOf(['hot-toys'], [])).toBeNull();
  });
});

const {
  editionOf,
  checkEditionInput,
  titleWords,
  titleLikeness,
  isSameEdition,
  editionKeyOf,
} = require('./capeswapProofCore');

describe('Edition Number Guard (6): reading the numbers', () => {
  it('reads an edition only when both numbers are there and the number fits', () => {
    expect(editionOf({ editionNumber: 123, editionSize: 1000 })).toEqual({
      number: 123,
      size: 1000,
    });
    expect(editionOf({ editionNumber: 1001, editionSize: 1000 })).toBeNull();
    expect(editionOf({ editionNumber: 5 })).toBeNull();
    expect(editionOf({ editionNumber: '5', editionSize: '10' })).toBeNull();
    expect(editionOf(null)).toBeNull();
    expect(editionKeyOf({ number: 123, size: 1000 })).toBe('123/1000');
  });

  it('checks what the seller typed', () => {
    expect(checkEditionInput('', '')).toEqual({ ok: true, edition: null });
    expect(checkEditionInput('123', '1,000')).toEqual({
      ok: true,
      edition: { number: 123, size: 1000 },
    });
    expect(checkEditionInput('1,001', '1000')).toEqual({ ok: false, error: 'too-large' });
    expect(checkEditionInput('12', '')).toEqual({ ok: false, error: 'both' });
    expect(checkEditionInput('', '500')).toEqual({ ok: false, error: 'both' });
    expect(checkEditionInput('1.5', '10')).toEqual({ ok: false, error: 'whole-number' });
    expect(checkEditionInput('0', '10')).toEqual({ ok: false, error: 'whole-number' });
    expect(checkEditionInput('-3', '10')).toEqual({ ok: false, error: 'whole-number' });
    expect(checkEditionInput('1', '2000000', 1000000)).toEqual({
      ok: false,
      error: 'size-too-large',
    });
  });
});

describe('Edition Number Guard (6): alike titles', () => {
  it('leaves out punctuation and the words that say nothing about the piece', () => {
    expect(titleWords('Batman 1/4 Scale Statue - Exclusive Edition!')).toEqual([
      'batman',
      '1',
      '4',
    ]);
  });

  it('counts the share of words in common, out of the longer title', () => {
    expect(titleLikeness('Batman Arkham Knight statue', 'Arkham Knight Batman figure')).toBe(1);
    // 3 of 5 words in common: 60%
    expect(
      titleLikeness('Batman Arkham Knight premium format', 'Batman Arkham Knight')
    ).toBeCloseTo(0.6);
    expect(titleLikeness('Iron Man Mark 85', 'Spider-Man No Way Home')).toBeCloseTo(0.2);
    expect(titleLikeness('', 'Batman')).toBe(0);
  });

  const listing = (title, publicData) => ({
    title,
    publicData: { editionNumber: 123, editionSize: 1000, ...publicData },
  });

  it('calls two listings the same piece at 60% alike or more, with the same numbers', () => {
    const a = listing('Batman Arkham Knight premium format statue');
    // 3 of 5 words: exactly 60%
    expect(isSameEdition(a, listing('Batman Arkham Knight 1/4 scale'))).toBe(true);
    expect(isSameEdition(a, listing('Arkham Knight Batman premium format exclusive'))).toBe(true);
    expect(isSameEdition(a, listing('Batman Arkham Knight premium'))).toBe(true);
    // 3 of 6 words: 50%
    expect(isSameEdition(a, listing('Batman Arkham Knight deluxe bust set'))).toBe(false);
  });

  it('needs the same number, size and brand (when both have a brand)', () => {
    const a = listing('Batman Arkham Knight', { brand: 'hot-toys' });
    expect(isSameEdition(a, listing('Batman Arkham Knight', { editionNumber: 124 }))).toBe(false);
    expect(isSameEdition(a, listing('Batman Arkham Knight', { editionSize: 500 }))).toBe(false);
    expect(isSameEdition(a, listing('Batman Arkham Knight', { brand: 'sideshow' }))).toBe(false);
    expect(isSameEdition(a, listing('Batman Arkham Knight', { brand: 'Hot Toys' }))).toBe(true);
    expect(isSameEdition(a, listing('Batman Arkham Knight', { brand: 'hot-toys' }))).toBe(true);
    expect(isSameEdition(a, listing('Batman Arkham Knight'))).toBe(true);
    expect(isSameEdition(a, { title: 'Batman Arkham Knight', publicData: {} })).toBe(false);
  });
});
