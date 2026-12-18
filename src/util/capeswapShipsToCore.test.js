import configFeatures22 from '../config/configFeatures22';
import {
  SHIPS_TO_OFFERED,
  shipsToOf,
  storedShipsToOf,
  shipsToCountry,
  countriesOf,
} from './capeswapShipsToCore';

describe('Ships to: the US-only launch rule', () => {
  it('offers sellers the same choices in the sell form and in the shared rules', () => {
    expect(configFeatures22.shipsToOptions).toEqual(SHIPS_TO_OFFERED);
    expect(SHIPS_TO_OFFERED).toEqual(['us-only']);
  });

  it('reads a listing that picked Canada or worldwide earlier as United States only', () => {
    expect(shipsToOf({ shipsTo: 'us-canada' })).toBe('us-only');
    expect(shipsToOf({ shipsTo: 'worldwide' })).toBe('us-only');
    expect(shipsToOf({ shipsInternationally: 'yes' })).toBe('us-only');
    expect(shipsToOf({})).toBe('us-only');
    expect(countriesOf(shipsToOf({ shipsTo: 'worldwide' }))).toEqual(['US']);
    expect(shipsToCountry(shipsToOf({ shipsTo: 'us-canada' }), 'CA')).toBe(false);
    expect(shipsToCountry(shipsToOf({ shipsTo: 'us-canada' }), 'US')).toBe(true);
  });

  it('still knows what the seller stored, for the one-time listing update', () => {
    expect(storedShipsToOf({ shipsTo: 'us-canada' })).toBe('us-canada');
    expect(storedShipsToOf({ shipsInternationally: 'yes' })).toBe('worldwide');
  });
});
