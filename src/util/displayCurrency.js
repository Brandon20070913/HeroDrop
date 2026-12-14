// HeroDrop display currency: the helpers the currency button, the pop-up and the price
// estimates share. The settings are in config/configDisplayCurrency.js.
//
// Everything here is for showing estimates. HeroDrop's real currency is the base currency
// (US dollars): nothing in this file changes a price, an order or a payment.
import settings from '../config/configDisplayCurrency';
import { convertMoneyToNumber } from './currency';

const CODE_PATTERN = /^[A-Z]{3}$/;
const FLAG_PATTERN = /^[a-z]{2}$/;

/**
 * The currency of the real prices, for example 'USD'.
 *
 * @returns {string}
 */
export const getBaseCurrency = () => settings.baseCurrency;

/**
 * Is the display currency feature switched on in the settings file?
 *
 * @returns {boolean}
 */
export const isDisplayCurrencyOn = () => settings.on === true;

// User friction #18: the class on <html> that keeps prices invisible until they show in the
// visitor's picked currency. The same name is in server/renderer.js and
// src/styles/capeswapDisplayCurrency.css.
export const PRICE_PENDING_CLASS = 'capeswapPricePending';

/**
 * The prices are shown in the picked currency now (or can't be): let them be seen.
 */
export const showPendingPrices = () => {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.classList.remove(PRICE_PENDING_CLASS);
  }
};

// Spread on an element that shows a price which becomes an estimate in the picked currency
export const PRICE_MARK = { 'data-capeswap-price': '' };

/**
 * User friction #18: an amount that stays in US dollars (a tile's "Under $25"), said so while
 * the visitor sees the other prices in the currency they picked: "US$25".
 *
 * @param {string} text the amount as written, for example "$25"
 * @param {string} activeCode the currency prices are shown in (useDisplayCurrency().active)
 * @returns {string}
 */
export const labelBaseAmount = (text, activeCode) => {
  const base = getBaseCurrency();
  const marked = base === 'USD' && activeCode && activeCode !== base && /^\$/.test(text || '');
  return marked ? `US${text}` : text;
};

/**
 * Every currency of the settings file, in the order of the pop-up: the pinned ones first, in
 * their own order, then the rest from A to Z by name. Lines that are not filled in properly
 * (no 3-letter code, no name, no 2-letter flag) and repeated codes are left out.
 *
 * @returns {Array<{ code: string, name: string, flag: string }>}
 */
export const getCurrencyList = () => {
  const seen = new Set();
  const valid = (settings.currencies || []).filter(c => {
    const isValid =
      !!c &&
      CODE_PATTERN.test(c.code) &&
      typeof c.name === 'string' &&
      c.name.trim().length > 0 &&
      FLAG_PATTERN.test(c.flag) &&
      !seen.has(c.code);
    if (isValid) {
      seen.add(c.code);
    }
    return isValid;
  });

  const pinnedCodes = (settings.pinned || []).filter(code => seen.has(code));
  const pinned = pinnedCodes.map(code => valid.find(c => c.code === code));
  const rest = valid
    .filter(c => !pinnedCodes.includes(c.code))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));

  return [...pinned, ...rest];
};

/**
 * One currency of the settings file by its code.
 *
 * @param {string} code for example 'CAD'
 * @returns {{ code: string, name: string, flag: string }|undefined}
 */
export const findCurrency = code => getCurrencyList().find(c => c.code === code);

/**
 * The address of a flag picture. The pictures are files of the site itself.
 *
 * @param {string} flag the 2-letter name from the settings file, for example 'us'
 * @returns {string} for example '/static/flags/us.svg'
 */
export const flagUrl = flag => `/static/flags/${flag}.svg`;

const isRate = value => typeof value === 'number' && Number.isFinite(value) && value > 0;

/**
 * The currencies a visitor can pick right now: the base currency, and every other currency
 * of the settings file that today's exchange rates cover.
 *
 * @param {Object?} rates today's rates, { CAD: 1.42, ... }, or nothing when there are none
 * @returns {Array<{ code: string, name: string, flag: string }>}
 */
export const getAvailableCurrencies = rates => {
  const base = getBaseCurrency();
  return getCurrencyList().filter(c => c.code === base || isRate(rates?.[c.code]));
};

// A few letters are not a plain letter with an accent on top, so they need their own rule
const PLAIN_LETTERS = { ł: 'l', ø: 'o', đ: 'd', ð: 'd', æ: 'ae', ß: 'ss' };

// "Zloty" finds "Złoty": small letters, no accents, no spaces around
const normalize = text =>
  `${text || ''}`
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[łøđðæß]/g, letter => PLAIN_LETTERS[letter])
    .trim();

/**
 * The currencies whose name or code holds the typed text. Capital letters do not matter.
 *
 * @param {Array<{ code: string, name: string }>} currencies
 * @param {string} query what the visitor typed
 * @returns {Array} the matching currencies, in the same order
 */
export const filterCurrencies = (currencies, query) => {
  const typed = normalize(query);
  if (!typed) {
    return currencies;
  }
  return currencies.filter(
    c => normalize(c.name).includes(typed) || c.code.toLowerCase().includes(typed)
  );
};

/**
 * The currency this visitor picked earlier on this device.
 *
 * @returns {string|null} a code from the settings file, or null when nothing usable is saved
 */
export const readSavedCurrency = () => {
  try {
    const saved = window.localStorage.getItem(settings.storageKey);
    return saved && findCurrency(saved) ? saved : null;
  } catch (e) {
    // The browser does not let the site remember things (private mode, blocked storage)
    return null;
  }
};

/**
 * Remember the visitor's choice on this device.
 *
 * @param {string} code a code from the settings file
 */
export const saveCurrency = code => {
  try {
    window.localStorage.setItem(settings.storageKey, code);
  } catch (e) {
    // Not remembered. The choice still holds until the page is reloaded.
  }
};

/**
 * A real price as an estimate in another currency, for example "CA$213.90".
 *
 * The number of decimals follows the other currency's own habit (two for most, none for
 * yen or won). It gives nothing when the price is not in the base currency or there is no
 * rate, so the caller shows the real price instead.
 *
 * @param {Object} intl React Intl instance
 * @param {Money} price the real price
 * @param {string} code the currency to show, for example 'CAD'
 * @param {number} rate how much of that currency one unit of the base currency is
 * @returns {string|null} the formatted estimate, or null
 */
export const formatEstimate = (intl, price, code, rate) => {
  if (!price || price.currency !== getBaseCurrency() || !CODE_PATTERN.test(code) || !isRate(rate)) {
    return null;
  }
  try {
    const estimate = convertMoneyToNumber(price) * rate;
    return intl.formatNumber(estimate, {
      style: 'currency',
      currency: code,
      currencyDisplay: 'symbol',
    });
  } catch (e) {
    return null;
  }
};
