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
