import { fakeIntl } from './testData';
import {
  cleanSearchFilterParams,
  fitsSearchFilters,
  gradeText,
  gradeTimes10OfText,
  withSearchFilters,
} from './capeswapSearchFilters';

const listing = publicData => ({ attributes: { publicData } });
const clean = (params, offersOn = true) => cleanSearchFilterParams(params, { offersOn });

describe('the grade, maker and offers filters (RR-12)', () => {
  it('adds the filters at their places, "Accepts offers" only while offers are on', () => {
    const config = {
      listing: {
        listingFields: ['universe', 'condition', 'gradingCompany', 'box'].map(key => ({ key })),
      },
    };
    const keys = offersOn =>
      withSearchFilters(config, { offersOn, intl: fakeIntl }).listing.listingFields.map(f => f.key);
    expect(keys(false)).toEqual([
      'universe',
      'maker',
      'condition',
      'gradingCompany',
      'gradeTimes10',
      'box',
    ]);
    expect(keys(true)[0]).toBe('capeswapOffersOff');
    // The site's own settings are not changed
    expect(config.listing.listingFields).toHaveLength(4);
  });

  it('keeps the grade range for Comics, Trading cards or a grading company only', () => {
    const range = { pub_gradeTimes10: '96,98' };
    expect(clean({ ...range, pub_categoryLevel1: 'comics' })).toHaveProperty('pub_gradeTimes10');
    expect(clean({ ...range, pub_categoryLevel1: 'trading-cards' })).toHaveProperty(
      'pub_gradeTimes10'
    );
    expect(clean({ ...range, pub_gradingCompany: 'cgc' })).toHaveProperty('pub_gradeTimes10');
    expect(clean({ ...range, pub_categoryLevel1: 'lego-sets' })).toEqual({
      pub_categoryLevel1: 'lego-sets',
    });
    expect(clean(range)).toEqual({});
  });

  it.each(['98,96', '9.6,9.8', '96', 'abc', '0,98', '96,101', '96,98,99'])(
    'drops the range "%s", which the filter could not have made',
    value => {
      expect(clean({ pub_gradingCompany: 'cgc', pub_gradeTimes10: value })).toEqual({
        pub_gradingCompany: 'cgc',
      });
    }
  );

  it('goes to 100 when only AFA is picked', () => {
    const range = { pub_gradeTimes10: '800,900' };
    expect(clean({ ...range, pub_gradingCompany: 'afa' })).toHaveProperty('pub_gradeTimes10');
    expect(clean({ ...range, pub_gradingCompany: 'afa,cgc' })).not.toHaveProperty(
      'pub_gradeTimes10'
    );
  });

  it('keeps known makers, and none for Comics', () => {
    expect(clean({ pub_maker: 'lego,nobody,funko' })).toEqual({ pub_maker: 'lego,funko' });
    expect(clean({ pub_maker: 'lego', pub_categoryLevel1: 'comics' })).toEqual({
      pub_categoryLevel1: 'comics',
    });
  });

  it('keeps "Accepts offers" while offers are on', () => {
    expect(clean({ pub_capeswapOffersOff: 'false' })).toEqual({ pub_capeswapOffersOff: 'false' });
    expect(clean({ pub_capeswapOffersOff: 'true' })).toEqual({});
    expect(clean({ pub_capeswapOffersOff: 'false' }, false)).toEqual({});
  });

  it('knows which listings fit', () => {
    const params = {
      pub_categoryLevel1: 'comics',
      pub_gradeTimes10: '96,98',
      pub_capeswapOffersOff: 'false',
    };
    const fits = publicData => fitsSearchFilters(listing(publicData), params);
    expect(fits({ gradeTimes10: 96 })).toBe(true);
    expect(fits({ gradeTimes10: 98, capeswapOffersOff: null })).toBe(true);
    expect(fits({ gradeTimes10: 94 })).toBe(false);
    expect(fits({ gradeTimes10: 100 })).toBe(false);
    expect(fits({})).toBe(false);
    expect(fits({ gradeTimes10: 98, capeswapOffersOff: true })).toBe(false);
    expect(fitsSearchFilters(listing({ maker: 'lego' }), { pub_maker: 'funko,lego' })).toBe(true);
    expect(fitsSearchFilters(listing({}), { pub_maker: 'funko' })).toBe(false);
    expect(fitsSearchFilters(listing({}), {})).toBe(true);
  });

  it('reads and writes grades the way people do', () => {
    expect([98, 100, 5, 850].map(gradeText)).toEqual(['9.8', '10', '0.5', '85']);
    expect(['9.8', '10', ' 9,6 ', '9.', 'x', ''].map(gradeTimes10OfText)).toEqual([
      98,
      100,
      96,
      null,
      null,
      null,
    ]);
  });
});
