jest.mock('../../src/config/configDisplayCurrency', () => ({
  on: true,
  baseCurrency: 'USD',
  pinned: ['USD', 'CAD'],
  currencies: [
    { code: 'USD', name: 'US Dollar', flag: 'us' },
    { code: 'CAD', name: 'Canadian Dollar', flag: 'ca' },
    { code: 'EUR', name: 'Euro', flag: 'eu' },
    { code: 'JPY', name: 'Japanese Yen', flag: 'jp' },
  ],
  ratesUrl: 'https://rates.example/latest',
  ratesFreshForHours: 24,
  ratesUsableForHours: 72,
  storageKey: 'test',
}));

const settings = require('../../src/config/configDisplayCurrency');
const {
  getExchangeRates,
  parseRates,
  resetForTests,
  RETRY_AFTER_FAILURE_MS,
} = require('./exchangeRates');

const HOUR_MS = 60 * 60 * 1000;
const START = new Date('2026-12-04T12:00:00Z').getTime();

const rows = [
  { date: '2026-12-04', base: 'USD', quote: 'CAD', rate: 1.4 },
  { date: '2026-12-03', base: 'USD', quote: 'EUR', rate: 0.9 },
  { date: '2026-12-04', base: 'USD', quote: 'JPY', rate: 160 },
  // not in the settings file
  { date: '2026-12-04', base: 'USD', quote: 'BTC', rate: 0.00001 },
  // not against the base currency
  { date: '2026-12-04', base: 'EUR', quote: 'CAD', rate: 1.5 },
];

const okAnswer = body => ({ ok: true, status: 200, json: () => Promise.resolve(body) });

describe('exchangeRates', () => {
  let now;
  let dateSpy;

  beforeEach(() => {
    resetForTests();
    settings.on = true;
    now = START;
    dateSpy = jest.spyOn(Date, 'now').mockImplementation(() => now);
    global.fetch = jest.fn();
  });

  afterEach(() => {
    dateSpy.mockRestore();
    delete global.fetch;
  });

  describe('parseRates', () => {
    it('reads a list of rows and keeps only listed currencies against the base', () => {
      expect(parseRates(rows)).toEqual({
        rates: { CAD: 1.4, EUR: 0.9, JPY: 160 },
        date: '2026-12-04',
      });
    });

    it('reads the one-object shape too', () => {
      const body = { base: 'USD', date: '2026-12-04', rates: { CAD: 1.4, GBP: 0.8, EUR: 0.9 } };
      expect(parseRates(body)).toEqual({ rates: { CAD: 1.4, EUR: 0.9 }, date: '2026-12-04' });
    });

    it('leaves out rates that are not positive numbers', () => {
      const body = [
        { date: '2026-12-04', base: 'USD', quote: 'CAD', rate: 0 },
        { date: '2026-12-04', base: 'USD', quote: 'EUR', rate: '0.9' },
        { date: '2026-12-04', base: 'USD', quote: 'JPY', rate: -3 },
      ];
      expect(parseRates(body).rates).toEqual({});
    });

    it('gives nothing for an answer against another base or in an unknown shape', () => {
      expect(parseRates({ base: 'EUR', rates: { CAD: 1.5 } }).rates).toEqual({});
      expect(parseRates('nope').rates).toEqual({});
      expect(parseRates(null).rates).toEqual({});
    });
  });

  describe('getExchangeRates', () => {
    it('asks the source once and reuses the answer for a day', async () => {
      global.fetch.mockResolvedValue(okAnswer(rows));

      const first = await getExchangeRates();
      expect(first.base).toEqual('USD');
      expect(first.rates).toEqual({ CAD: 1.4, EUR: 0.9, JPY: 160 });
      expect(global.fetch).toHaveBeenCalledTimes(1);
      expect(global.fetch.mock.calls[0][0]).toEqual('https://rates.example/latest');

      now = START + 23 * HOUR_MS;
      const second = await getExchangeRates();
      expect(second).toBe(first);
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('asks only once when several visitors arrive together', async () => {
      global.fetch.mockResolvedValue(okAnswer(rows));
      const [a, b] = await Promise.all([getExchangeRates(), getExchangeRates()]);
      expect(a).toBe(b);
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('gives the old set at once after a day and fetches a new one in the background', async () => {
      global.fetch.mockResolvedValueOnce(okAnswer(rows));
      const first = await getExchangeRates();

      now = START + 25 * HOUR_MS;
      const newRows = [{ date: '2026-12-05', base: 'USD', quote: 'CAD', rate: 1.5 }];
      global.fetch.mockResolvedValueOnce(okAnswer(newRows));

      const second = await getExchangeRates();
      expect(second).toBe(first);
      expect(global.fetch).toHaveBeenCalledTimes(2);

      // let the background request finish
      await new Promise(resolve => setImmediate(resolve));
      const third = await getExchangeRates();
      expect(third.rates).toEqual({ CAD: 1.5 });
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    it('keeps the last good set when the source fails, and does not ask again right away', async () => {
      global.fetch.mockResolvedValueOnce(okAnswer(rows));
      const first = await getExchangeRates();

      now = START + 30 * HOUR_MS;
      global.fetch.mockRejectedValue(new Error('network down'));

      expect(await getExchangeRates()).toBe(first);
      await new Promise(resolve => setImmediate(resolve));
      expect(global.fetch).toHaveBeenCalledTimes(2);

      // a minute later: still the old set, and no new try yet
      now += 60 * 1000;
      expect(await getExchangeRates()).toBe(first);
      expect(global.fetch).toHaveBeenCalledTimes(2);

      // after the waiting time it tries again
      now += RETRY_AFTER_FAILURE_MS;
      expect(await getExchangeRates()).toBe(first);
      expect(global.fetch).toHaveBeenCalledTimes(3);
    });

    it('fails once the last good set is too old', async () => {
      global.fetch.mockResolvedValueOnce(okAnswer(rows));
      await getExchangeRates();

      now = START + 73 * HOUR_MS;
      global.fetch.mockRejectedValue(new Error('network down'));
      await expect(getExchangeRates()).rejects.toThrow('network down');

      // right after a failure it does not even ask
      now += 1000;
      await expect(getExchangeRates()).rejects.toThrow('not available');
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    it('fails when the source has never answered', async () => {
      global.fetch.mockResolvedValue({ ok: false, status: 500, json: () => Promise.resolve({}) });
      await expect(getExchangeRates()).rejects.toThrow('status 500');
    });

    it('fails when the answer holds no usable rate', async () => {
      global.fetch.mockResolvedValue(okAnswer([{ base: 'USD', quote: 'BTC', rate: 1 }]));
      await expect(getExchangeRates()).rejects.toThrow('without any usable rate');
    });

    it('recovers when the source works again', async () => {
      global.fetch.mockRejectedValueOnce(new Error('network down'));
      await expect(getExchangeRates()).rejects.toThrow('network down');

      now += RETRY_AFTER_FAILURE_MS + 1;
      global.fetch.mockResolvedValueOnce(okAnswer(rows));
      const result = await getExchangeRates();
      expect(result.rates.CAD).toEqual(1.4);
    });

    it('gives nothing while the feature is switched off', async () => {
      settings.on = false;
      await expect(getExchangeRates()).rejects.toThrow('switched off');
      expect(global.fetch).not.toHaveBeenCalled();
    });
  });
});
