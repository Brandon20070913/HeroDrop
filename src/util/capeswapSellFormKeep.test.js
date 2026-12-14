import {
  readKeptSellForm,
  keepSellForm,
  forgetKeptSellForm,
  hasTypedSomething,
} from './capeswapSellFormKeep';

// User friction #38: a new listing's details are kept in this browser until the first "Next"
describe('capeswapSellFormKeep', () => {
  beforeEach(() => window.localStorage.clear());

  it('keeps what was typed, for the same person only', () => {
    keepSellForm('user-a', { title: 'Amazing Spider-Man 300', categoryLevel1: 'comics' }, {});
    expect(readKeptSellForm('user-a')).toEqual({
      title: 'Amazing Spider-Man 300',
      categoryLevel1: 'comics',
    });
    expect(readKeptSellForm('user-b')).toBeNull();
  });

  it("doesn't keep a form that is only its start", () => {
    keepSellForm('user-a', { title: 'x' }, {});
    keepSellForm('user-a', { title: '', listingType: 'sell' }, { listingType: 'sell' });
    expect(readKeptSellForm('user-a')).toBeNull();
  });

  it('forgets on request, and after 14 days', () => {
    const now = Date.now();
    keepSellForm('user-a', { title: 'x' }, {}, now);
    expect(readKeptSellForm('user-a', now + 13 * 864e5)).toEqual({ title: 'x' });
    expect(readKeptSellForm('user-a', now + 15 * 864e5)).toBeNull();

    keepSellForm('user-a', { title: 'y' }, {});
    forgetKeptSellForm('user-a');
    expect(readKeptSellForm('user-a')).toBeNull();
  });

  it('tells typed values from empty ones', () => {
    expect(hasTypedSomething({ title: '', tags: [], inHand: false }, {})).toBe(false);
    expect(hasTypedSomething({ tags: ['key-issue'] }, {})).toBe(true);
    expect(hasTypedSomething({ listingType: 'sell' }, { listingType: 'sell' })).toBe(false);
  });
});
