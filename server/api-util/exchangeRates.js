/**
 * HeroDrop display currency: the server's side.
 *
 * The website shows prices in a visitor's chosen currency as estimates. The exchange rates for
 * that come from one outside source (see ratesUrl in src/config/configDisplayCurrency.js).
 * Only this file talks to that source. Browsers ask this server instead (/api/exchange-rates),
 * so no outside address and no key ever has to be in the website's own code.
 *
 * One set of rates is kept in memory for about a day. When asking for new rates fails, the
 * last good set stays in use for a while longer. After that there are no rates, and the
 * website shows US dollars only.
 *
 * Nothing here touches checkout, payments or the prices saved in Sharetribe.
 */
const settings = require('../../src/config/configDisplayCurrency');

const HOUR_MS = 60 * 60 * 1000;
// How long to wait for the source before giving up on one try
const FETCH_TIMEOUT_MS = 8000;
// After a failed try, wait this long before asking the source again
const RETRY_AFTER_FAILURE_MS = 10 * 60 * 1000;

// The set of rates in use: { base, date, fetchedAt, rates: { CAD: 1.42, ... } }
let cached = null;
// The request to the source that is under way, if any
let inFlight = null;
// When the last try failed (0: the last try worked, or there was none)
let lastFailureAt = 0;

const hoursToMs = (hours, fallbackHours) =>
  (Number.isFinite(hours) && hours > 0 ? hours : fallbackHours) * HOUR_MS;

const isRate = value => typeof value === 'number' && Number.isFinite(value) && value > 0;

/**
 * Turn the source's answer into a plain list of rates for the currencies in the settings file.
 *
 * Two answer shapes are understood:
 * - a list of rows: [{ date, base, quote, rate }, ...]            (Frankfurter, version 2)
 * - one object:     { base, date, rates: { CAD: 1.42, ... } }      (many other sources)
 *
 * Anything that is not a rate against the base currency, is not a currency from the settings
 * file, or is not a positive number is left out.
 *
 * @param {*} body the source's answer, already read as JSON
 * @returns {{ rates: Object, date: string|null }}
 */
const parseRates = body => {
  const base = settings.baseCurrency;
  const wanted = new Set(
    (settings.currencies || []).map(c => c.code).filter(code => code && code !== base)
  );
  const rates = {};
  let date = null;

  if (Array.isArray(body)) {
    body.forEach(row => {
      if (row && row.base === base && wanted.has(row.quote) && isRate(row.rate)) {
        rates[row.quote] = row.rate;
        if (typeof row.date === 'string' && (!date || row.date > date)) {
          date = row.date;
        }
      }
    });
  } else if (body && typeof body === 'object' && body.rates && typeof body.rates === 'object') {
    const answerBase = body.base || body.base_code;
    if (answerBase === base) {
      Object.keys(body.rates).forEach(code => {
        if (wanted.has(code) && isRate(body.rates[code])) {
          rates[code] = body.rates[code];
        }
      });
      date = typeof body.date === 'string' ? body.date : null;
    }
  }

  return { rates, date };
};

// Ask the source once. Gives a new set of rates, or fails.
const fetchRates = async () => {
  const response = await fetch(settings.ratesUrl, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Exchange rate source answered with status ${response.status}`);
  }
  const { rates, date } = parseRates(await response.json());
  if (Object.keys(rates).length === 0) {
    throw new Error('Exchange rate source answered without any usable rate');
  }
  return { base: settings.baseCurrency, date, fetchedAt: Date.now(), rates };
};

// Ask the source, unless a request is already under way. Remembers the result either way.
const refresh = () => {
  if (!inFlight) {
    inFlight = fetchRates()
      .then(result => {
        cached = result;
        lastFailureAt = 0;
        return result;
      })
      .catch(e => {
        lastFailureAt = Date.now();
        throw e;
      })
      .finally(() => {
        inFlight = null;
      });
  }
  return inFlight;
};

/**
 * The exchange rates to use right now.
 *
 * - A set younger than "ratesFreshForHours" is given as it is.
 * - An older set that is still inside "ratesUsableForHours" is given at once, and new rates
 *   are asked for in the background.
 * - With no usable set, the source is asked and the answer is waited for. If that fails,
 *   this fails too, and the website shows US dollars only.
 *
 * @returns {Promise<{ base: string, date: string|null, fetchedAt: number, rates: Object }>}
 */
const getExchangeRates = async () => {
  if (!settings.on) {
    throw new Error('Display currency is switched off');
  }

  const now = Date.now();
  const freshMs = hoursToMs(settings.ratesFreshForHours, 24);
  const usableMs = Math.max(freshMs, hoursToMs(settings.ratesUsableForHours, 72));
  const age = cached ? now - cached.fetchedAt : Infinity;

  if (age < freshMs) {
    return cached;
  }

  const failedRecently = lastFailureAt > 0 && now - lastFailureAt < RETRY_AFTER_FAILURE_MS;

  if (age < usableMs) {
    if (!failedRecently) {
      // Nobody waits for this one. A failure is remembered and tried again later.
      refresh().catch(() => {});
    }
    return cached;
  }

  if (failedRecently) {
    throw new Error('Exchange rates are not available right now');
  }
  return refresh();
};

// For tests only: forget everything.
const resetForTests = () => {
  cached = null;
  inFlight = null;
  lastFailureAt = 0;
};

module.exports = { getExchangeRates, parseRates, resetForTests, RETRY_AFTER_FAILURE_MS };
