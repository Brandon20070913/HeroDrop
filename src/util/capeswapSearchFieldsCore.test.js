import { gradeTimes10Of, hasMaker, makerOf } from './capeswapSearchFieldsCore';

describe('search fields (RR-12)', () => {
  it.each([
    ['Hot Toys', 'hot-toys'],
    ['HOT-TOYS Ltd.', 'hot-toys'],
    ['HotToys', 'hot-toys'],
    ['Sideshow Collectibles', 'sideshow'],
    ['Hasbro Marvel Legends', 'hasbro'],
    ['funko', 'funko'],
    ['The LEGO Group', 'lego'],
    ['NECA', 'other'],
    // The name has to be a word of its own
    ['Legolas Toys', 'other'],
    ['', null],
    ['  ', null],
    [undefined, null],
  ])('"%s" goes under %s', (brand, maker) => {
    expect(makerOf(brand, 'action-figures')).toBe(maker);
  });

  it('gives a comic no maker: it has a publisher', () => {
    expect(hasMaker('comics')).toBe(false);
    expect(makerOf('Marvel', 'comics')).toBe(null);
  });

  it('saves every grade as its whole number', () => {
    // Every grade from 0.5 to 10, none lost to rounding
    for (let times10 = 5; times10 <= 100; times10 += 1) {
      expect(gradeTimes10Of(Number((times10 / 10).toFixed(1)))).toBe(times10);
    }
    expect(gradeTimes10Of(85)).toBe(850);
    // Never up: a 9.75 is not a 9.8
    expect(gradeTimes10Of(9.75)).toBe(97);
    expect(gradeTimes10Of(null)).toBe(null);
  });
});
