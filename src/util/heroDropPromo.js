import promoSettings from '../config/heroDropPromo';
import moneySettings from '../config/configMoney';
import * as core from './heroDropPromoCore';
import * as moneyCore from './capeswapMoneyCore';
import { promoBarKeyOf } from './capeswapLaunchModeCore';

/**
 * HeroDrop grand opening offer, as the website uses it.
 *
 * The settings are in config/heroDropPromo.js and the rules and math in heroDropPromoCore.js
 * (the server reads those two files as well). This file adds what only the browser needs:
 * remembering that a visitor copied the code or closed the bar.
 */

export const dayInTimeZone = core.dayInTimeZone;

/**
 * Is the grand opening offer showing right now?
 *
 * It shows when the switch in config/heroDropPromo.js is on, the settings are complete,
 * and today is not after the last day. "Today" is the day in the offer's own time zone,
 * so the server-rendered page and the page in the browser always agree.
 *
 * @param {Object?} settings offer settings. Defaults to config/heroDropPromo.js
 * @param {Date?} now the moment to check. Defaults to the current time
 * @returns {boolean} true when the bar, the home block, the item page line and the promo code box should show
 */
export const isGrandOpeningPromoOn = (settings = promoSettings, now = new Date()) =>
  core.isPromoOn(settings, now);

/**
 * Where the offer stands right now.
 *
 * @param {Object?} settings offer settings. Defaults to config/heroDropPromo.js
 * @param {Date?} now the moment to check. Defaults to the current time
 * @returns {'on'|'ended'|'off'} 'ended' after the last day, 'off' when the switch is off
 */
export const getPromoState = (settings = promoSettings, now = new Date()) =>
  core.promoState(settings, now);

/**
 * The offer's settings, for the texts that mention them.
 *
 * @param {Object?} settings offer settings. Defaults to config/heroDropPromo.js
 * @returns {{code: string, percentOff: number, maxDiscountInCents: number, endDate: string|null}}
 */
export const getPromo = (settings = promoSettings) => ({
  code: core.normalizeCode(settings?.code),
  percentOff: settings?.percentOff,
  maxDiscountInCents: settings?.maxDiscountInCents,
  endDate: core.readEndDate(settings),
});

/**
 * What an item costs with the code, in cents. Shipping is not part of it.
 * This is only for showing a price: the server works out the real discount by itself.
 * Like the server, it never takes off more than CapeSwap's fee on the item.
 *
 * @param {number} itemPriceInCents the item price in cents
 * @param {Object?} settings offer settings. Defaults to config/heroDropPromo.js
 * @param {Object?} money money settings. Defaults to config/configMoney.js
 * @returns {number} the price with the discount taken off, in cents
 */
export const promoPriceInCents = (
  itemPriceInCents,
  settings = promoSettings,
  money = moneySettings
) => {
  const discount = core.discountInCents(settings, itemPriceInCents);
  const fee = moneyCore.sellerFeeInCents(money, itemPriceInCents);
  return itemPriceInCents - Math.min(discount, fee);
};

/**
 * The offer's last day as readable text, for example "July 31, 2027".
 *
 * @param {Object} intl from useIntl()
 * @param {Object?} settings offer settings. Defaults to config/heroDropPromo.js
 * @returns {string|null} null when the settings have no last day
 */
export const formatPromoEndDate = (intl, settings = promoSettings) => {
  const endDate = core.readEndDate(settings);
  if (!endDate) {
    return null;
  }
  // Noon in UTC, shown in UTC: the text is the typed day on every machine.
  return intl.formatDate(new Date(`${endDate}T12:00:00Z`), {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
};

// ================ Answers from the server ================ //

// The server refuses a promo code with an error whose statusText starts with this.
// server/api-util/heroDropPromo.js writes the same text: keep them alike.
const PROMO_ERROR_PREFIX = 'heroDropPromo/';

/**
 * Why the server refused a promo code, read from a failed price or payment request.
 *
 * @param {Object?} error an error from the checkout page's requests
 * @returns {string|null} 'invalid', 'expired', 'used', 'pending', 'login' or 'notApplicable',
 *   or null when the error is about something else
 */
export const promoErrorReason = error => {
  const statusText = error?.statusText;
  return typeof statusText === 'string' && statusText.indexOf(PROMO_ERROR_PREFIX) === 0
    ? statusText.slice(PROMO_ERROR_PREFIX.length)
    : null;
};

// ================ What the browser remembers ================ //
//
// Call these only from event handlers and effects: they need the browser.

// Set when the visitor copied the code or clicked a "Shop now" link of the offer.
const COPIED_CODE_STORAGE_KEY = 'heroDropPromoCode';
// Set when the visitor closed the bar. server/renderer.js reads the same name: keep them alike.
export const PROMO_BAR_STORAGE_KEY = 'heroDropPromoBarClosed';
// Put on the <html> element while the bar is closed. The bar's style file hides the bar by it.
export const PROMO_BAR_CLOSED_CLASS = 'hdPromoBarClosed';

const browserStorage = () => {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch (e) {
    // Storage can be blocked (private mode, strict settings). The offer still works without it.
    return null;
  }
};

const readStored = key => {
  try {
    const storage = browserStorage();
    return storage ? storage.getItem(key) : null;
  } catch (e) {
    return null;
  }
};

const writeStored = (key, value) => {
  try {
    const storage = browserStorage();
    if (storage && value == null) {
      storage.removeItem(key);
    } else if (storage) {
      storage.setItem(key, value);
    }
  } catch (e) {
    // Nothing to do: the visitor just is not remembered.
  }
};

/**
 * Remember that this visitor picked up the code, so checkout can fill it in for them.
 *
 * @param {Object?} settings offer settings. Defaults to config/heroDropPromo.js
 */
export const rememberPromoCode = (settings = promoSettings) =>
  writeStored(COPIED_CODE_STORAGE_KEY, core.promoKey(settings));

/**
 * The code to fill in at checkout, if this visitor picked it up and the offer is still on.
 *
 * @param {Object?} settings offer settings. Defaults to config/heroDropPromo.js
 * @param {Date?} now the moment to check. Defaults to the current time
 * @returns {string|null} the code, or null
 */
export const readRememberedPromoCode = (settings = promoSettings, now = new Date()) =>
  core.isPromoOn(settings, now) && readStored(COPIED_CODE_STORAGE_KEY) === core.promoKey(settings)
    ? core.normalizeCode(settings.code)
    : null;

/** Stop filling the code in at checkout (it was used, or it cannot be used by this buyer). */
export const forgetPromoCode = () => writeStored(COPIED_CODE_STORAGE_KEY, null);

/**
 * Did this visitor close the bar of this offer?
 *
 * @param {Object?} settings offer settings. Defaults to config/heroDropPromo.js
 * @param {boolean?} buyingClosed CapeSwap launch switch: true while buying is closed
 *   (LAUNCH_MODE), when the bar says "Buying opens ..." and has its own note
 * @returns {boolean}
 */
export const isPromoBarClosed = (settings = promoSettings, buyingClosed = false) =>
  readStored(PROMO_BAR_STORAGE_KEY) === promoBarKeyOf(core.promoKey(settings), buyingClosed);

/**
 * Hide the bar now (by a class on the <html> element).
 */
export const hidePromoBar = () => {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.add(PROMO_BAR_CLOSED_CLASS);
  }
};

/**
 * Close the bar and remember it in this browser.
 *
 * @param {Object?} settings offer settings. Defaults to config/heroDropPromo.js
 * @param {boolean?} buyingClosed as for isPromoBarClosed
 */
export const closePromoBar = (settings = promoSettings, buyingClosed = false) => {
  writeStored(PROMO_BAR_STORAGE_KEY, promoBarKeyOf(core.promoKey(settings), buyingClosed));
  hidePromoBar();
};
