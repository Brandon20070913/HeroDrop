import { createIntl } from 'react-intl';

import { types as sdkTypes } from './sdkLoader';
import {
  filterCurrencies,
  findCurrency,
  flagUrl,
  formatEstimate,
  getAvailableCurrencies,
  getBaseCurrency,
  getCurrencyList,
  isDisplayCurrencyOn,
  labelBaseAmount,
  readSavedCurrency,
  saveCurrency,
} from './displayCurrency';

// A small list of its own, so these tests do not change when the owner edits the real one.
jest.mock('../config/configDisplayCurrency', () => ({
  on: true,
  baseCurrency: 'USD',
  pinned: ['USD', 'GBP', 'XXX'],
  currencies: [
    { code: 'MXN', name: 'Mexican Peso', flag: 'mx' },
    { code: 'USD', name: 'US Dollar', flag: 'us' },
    { code: 'PLN', name: 'Polish Złoty', flag: 'pl' },
    { code: 'GBP', name: 'Pound Sterling', flag: 'gb' },
    { code: 'CLP', name: 'Chilean Peso', flag: 'cl' },
    { code: 'JPY', name: 'Japanese Yen', flag: 'jp' },
    // lines that are not filled in properly are left out
    { code: 'eur', name: 'Lowercase code', flag: 'eu' },
    { code: 'CAD', name: '', flag: 'ca' },
    { code: 'AUD', name: 'No flag' },
    { code: 'MXN', name: 'A second Mexican Peso', flag: 'mx' },
  ],
  storageKey: 'testDisplayCurrency',
}));

const { Money } = sdkTypes;
const intl = createIntl({ locale: 'en-US', messages: {} });
const codes = list => list.map(c => c.code);

describe('displayCurrency', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('reads the base currency and the switch from the settings', () => {
    expect(getBaseCurrency()).toEqual('USD');
    expect(isDisplayCurrencyOn()).toEqual(true);
  });

  describe('getCurrencyList', () => {
    it('puts the pinned currencies first, in their order, then the rest from A to Z', () => {
      expect(codes(getCurrencyList())).toEqual(['USD', 'GBP', 'CLP', 'JPY', 'MXN', 'PLN']);
    });

    it('finds one currency by its code', () => {
      expect(findCurrency('GBP')).toEqual({ code: 'GBP', name: 'Pound Sterling', flag: 'gb' });
      expect(findCurrency('EUR')).toBeUndefined();
    });
  });

  it('points a flag at a picture of the site itself', () => {
    expect(flagUrl('us')).toEqual('/static/flags/us.svg');
  });

  describe('getAvailableCurrencies', () => {
    it('lists only the base currency and currencies with a rate', () => {
      const rates = { GBP: 0.77, MXN: 19.7, JPY: 0, PLN: 'x', EUR: 0.92 };
      expect(codes(getAvailableCurrencies(rates))).toEqual(['USD', 'GBP', 'MXN']);
    });

    it('lists only the base currency without rates', () => {
      expect(codes(getAvailableCurrencies(null))).toEqual(['USD']);
    });
  });

  describe('filterCurrencies', () => {
    const list = getCurrencyList();

    it('matches on the name, capital letters and accents aside', () => {
      expect(codes(filterCurrencies(list, 'PESO'))).toEqual(['CLP', 'MXN']);
      expect(codes(filterCurrencies(list, 'zloty'))).toEqual(['PLN']);
    });

    it('matches on the code', () => {
      expect(codes(filterCurrencies(list, 'gb'))).toEqual(['GBP']);
    });

    it('gives the whole list for an empty search and nothing for no match', () => {
      expect(filterCurrencies(list, '   ')).toEqual(list);
      expect(filterCurrencies(list, 'zzz')).toEqual([]);
    });
  });

  describe('the remembered choice', () => {
    it('remembers a currency on this device', () => {
      expect(readSavedCurrency()).toBeNull();
      saveCurrency('GBP');
      expect(readSavedCurrency()).toEqual('GBP');
    });

    it('ignores a saved value that is not in the settings', () => {
      window.localStorage.setItem('testDisplayCurrency', 'EUR');
      expect(readSavedCurrency()).toBeNull();
    });
  });

  describe('formatEstimate', () => {
    const price = new Money(15000, 'USD');

    it('converts a real price and writes it the way of the other currency', () => {
      expect(formatEstimate(intl, price, 'GBP', 0.77)).toEqual('£115.50');
      expect(formatEstimate(intl, price, 'MXN', 19.7255)).toEqual('MX$2,958.83');
    });

    it('uses no decimals for currencies that have none', () => {
      expect(formatEstimate(intl, price, 'JPY', 160.78)).toEqual('¥24,117');
    });

    it('gives nothing without a usable rate or for a price in another currency', () => {
      expect(formatEstimate(intl, price, 'GBP', null)).toBeNull();
      expect(formatEstimate(intl, price, 'GBP', 0)).toBeNull();
      expect(formatEstimate(intl, price, 'pounds', 0.77)).toBeNull();
      expect(formatEstimate(intl, new Money(15000, 'EUR'), 'GBP', 0.77)).toBeNull();
      expect(formatEstimate(intl, null, 'GBP', 0.77)).toBeNull();
    });
  });
});

// User friction #18: an amount that stays in dollars says so next to prices in another currency
describe('labelBaseAmount', () => {
  it('writes US$ only while another currency is shown', () => {
    expect(labelBaseAmount('$25', 'CAD')).toBe('US$25');
    expect(labelBaseAmount('$25', 'USD')).toBe('$25');
    expect(labelBaseAmount('$25', null)).toBe('$25');
    expect(labelBaseAmount('', 'CAD')).toBe('');
  });
});
