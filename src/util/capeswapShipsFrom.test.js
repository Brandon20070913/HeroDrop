import { createCurrentUser } from './testData';
import {
  US_REGIONS,
  cleanShipsFrom,
  saveShipsFromDefault,
  shipsFromInitialValues,
  shipsFromNames,
  shipsFromOf,
  shipsFromUpdate,
} from './capeswapShipsFrom';

const sellerWith = privateData => {
  const user = createCurrentUser('seller-1');
  return {
    ...user,
    attributes: { ...user.attributes, profile: { ...user.attributes.profile, privateData } },
  };
};

describe('CapeSwap new 12 (4): Ships from', () => {
  it('lists the 50 states, DC and Puerto Rico', () => {
    expect(US_REGIONS).toHaveLength(52);
    expect(new Set(US_REGIONS.map(r => r.code)).size).toBe(52);
  });

  it('keeps only a usable place', () => {
    expect(cleanShipsFrom({ country: 'US', region: 'TX' })).toEqual({
      country: 'US',
      region: 'TX',
    });
    expect(cleanShipsFrom({ country: 'US' })).toBe(null);
    expect(cleanShipsFrom({ country: 'US', region: 'XX' })).toBe(null);
    // US-only launch rule: a place in another country, saved before it, counts as not given
    expect(cleanShipsFrom({ country: 'CA', region: 'TX' })).toBe(null);
    expect(cleanShipsFrom({ country: 'CA' })).toBe(null);
    expect(cleanShipsFrom({ country: 'ZZ' })).toBe(null);
    expect(cleanShipsFrom(null)).toBe(null);
  });

  it('shows only for a listing that ships', () => {
    const place = { country: 'US', region: 'TX' };
    expect(shipsFromOf({ shippingEnabled: true, shipsFrom: place })).toEqual(place);
    expect(shipsFromOf({ shippingEnabled: false, shipsFrom: place })).toBe(null);
  });

  it('names a state with its country, and a short state code', () => {
    expect(shipsFromNames({ country: 'US', region: 'TX' }, 'en')).toEqual({
      long: 'Texas, United States',
      short: 'TX',
    });
    expect(shipsFromNames({ country: 'CA' }, 'en')).toBe(null);
  });

  it("starts from the listing's place, else the seller's last one, else the US", () => {
    const seller = sellerWith({ capeswapShipsFrom: { country: 'US', region: 'NY' } });
    expect(shipsFromInitialValues({ shipsFrom: { country: 'US', region: 'TX' } }, seller)).toEqual({
      capeswapShipsFromCountry: 'US',
      capeswapShipsFromRegion: 'TX',
    });
    expect(shipsFromInitialValues({}, seller)).toEqual({
      capeswapShipsFromCountry: 'US',
      capeswapShipsFromRegion: 'NY',
    });
    expect(shipsFromInitialValues({}, null)).toEqual({
      capeswapShipsFromCountry: 'US',
      capeswapShipsFromRegion: '',
    });
  });

  it('saves the place, clears it without a state, and saves nothing while off', () => {
    const values = { capeswapShipsFromCountry: 'US', capeswapShipsFromRegion: 'TX' };
    expect(shipsFromUpdate(values, true, true)).toEqual({
      shipsFrom: { country: 'US', region: 'TX' },
    });
    expect(shipsFromUpdate({ capeswapShipsFromCountry: 'US' }, true, true)).toEqual({
      shipsFrom: null,
    });
    expect(shipsFromUpdate(values, false, true)).toEqual({});
    expect(shipsFromUpdate(values, true, false)).toEqual({});
  });

  it("keeps the seller's choice for their next listing, once", async () => {
    const updateProfile = jest.fn(() => Promise.resolve({}));
    const sdk = { currentUser: { updateProfile } };
    const place = { country: 'US', region: 'TX' };
    await saveShipsFromDefault(place)(
      jest.fn(),
      () => ({ user: { currentUser: sellerWith({}) } }),
      sdk
    );
    expect(updateProfile).toHaveBeenCalledWith({ privateData: { capeswapShipsFrom: place } });
    await saveShipsFromDefault(place)(
      jest.fn(),
      () => ({ user: { currentUser: sellerWith({ capeswapShipsFrom: place }) } }),
      sdk
    );
    expect(updateProfile).toHaveBeenCalledTimes(1);
  });
});
