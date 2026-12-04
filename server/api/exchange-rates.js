const { getExchangeRates } = require('../api-util/exchangeRates');
const log = require('../log');

// Browsers may reuse one answer for this long before asking again, in seconds
const BROWSER_CACHE_SECONDS = 60 * 60;

/**
 * HeroDrop display currency: the website asks here for today's exchange rates.
 *
 * The answer is { base: 'USD', date: '2026-12-04', rates: { CAD: 1.42, ... } }, with a rate
 * for every currency of src/config/configDisplayCurrency.js that the rate source knows.
 * When there are no rates, the answer is an error (503) and the website shows US dollars only.
 *
 * The rates are only used to show estimates. No price, order or payment is worked out from
 * them.
 */
module.exports = (req, res) => {
  getExchangeRates()
    .then(({ base, date, rates }) => {
      res
        .status(200)
        .set('Cache-Control', `public, max-age=${BROWSER_CACHE_SECONDS}`)
        .json({ base, date, rates })
        .end();
    })
    .catch(e => {
      log.error(e, 'exchange-rates-failed');
      res
        .status(503)
        .set('Cache-Control', 'no-store')
        .json({ error: 'rates-unavailable' })
        .end();
    });
};
