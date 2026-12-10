/**
 * CapeSwap trust rebuild (1-8 and 4-5): the CapeSwap Verified inspection notices.
 *
 * Display only. CapeSwap has no inspection service yet, so both switches are off
 * (configCapeSwapTrust.js, verifiedNotice and verifiedSellNotice). While they are off, nothing
 * on the site says or hints that CapeSwap inspects items. Even while on, nothing is charged:
 * the fee is shown in the explanation and never added to a total.
 */
import trust from '../config/configCapeSwapTrust';
import { types as sdkTypes } from './sdkLoader';
import { convertUnitToSubUnit, formatMoney, formatMoneyShort, unitDivisor } from './currency';
import { useEstimateFormatter } from '../context/displayCurrencyContext';

const { Money } = sdkTypes;

const rules = () => trust.inspection || {};

/**
 * 1-8: the notice under the buy buttons on the listing page.
 */
export const isVerifiedNoticeOn = () => trust.switches?.verifiedNotice === true;

/**
 * 4-5: the notice under the price on the sell form.
 */
export const isVerifiedSellNoticeOn = () => trust.switches?.verifiedSellNotice === true;

const isAmount = v => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/**
 * An amount from the settings as money, in the settings' currency. Null without a valid one.
 *
 * @param {number} amount in whole units, for example 300 for $300
 * @returns {Money|null}
 */
const moneyOf = amount => {
  const { currency } = rules();
  if (!isAmount(amount) || typeof currency !== 'string') {
    return null;
  }
  try {
    return new Money(convertUnitToSubUnit(amount, unitDivisor(currency)), currency);
  } catch (e) {
    return null;
  }
};

/**
 * The price from which an item is inspected (inspection.minPrice), as money.
 *
 * @returns {Money|null}
 */
export const minPriceMoney = () => moneyOf(rules().minPrice);

/**
 * The inspection fee the buyer pays (inspection.fee), as money.
 *
 * @returns {Money|null}
 */
export const feeMoney = () => moneyOf(rules().fee);

/**
 * True when a price is at or above the inspection threshold, in the same currency. A price in
 * another currency, or none, is never inspected.
 *
 * @param {Object?} price money, { amount, currency }
 * @returns {boolean}
 */
export const isInspectedPrice = price => {
  const min = minPriceMoney();
  return (
    !!min &&
    Number.isInteger(price?.amount) &&
    price.currency === min.currency &&
    price.amount >= min.amount
  );
};

/**
 * The inspection days from the settings: { min, max }, or null without valid ones.
 *
 * @returns {{ min: number, max: number }|null}
 */
export const inspectionDays = () => {
  const { minDays, maxDays } = rules();
  const ok = n => Number.isInteger(n) && n > 0;
  if (!ok(minDays) || !ok(maxDays) || maxDays < minDays) {
    return null;
  }
  return { min: minDays, max: maxDays };
};

const plainPrice = (intl, money, short) => {
  if (short) {
    try {
      return formatMoneyShort(intl, money);
    } catch (e) {
      // the full form below
    }
  }
  return formatMoney(intl, money);
};

/**
 * Hook: an amount in a sentence, "$300" (or "$15.00" for the fee), or in the currency the
 * visitor picked in the header, "about €276" (an estimate: everyone pays in US dollars).
 *
 * @param {Object} intl
 * @returns {Function} (money, { short }) => string|null
 */
export const useInspectionMoneyText = intl => {
  const formatEstimate = useEstimateFormatter(intl);
  return (money, { short = false } = {}) => {
    if (!money) {
      return null;
    }
    const estimate = formatEstimate(money);
    return estimate
      ? intl.formatMessage({ id: 'HeroDrop.inspection.priceAbout' }, { price: estimate })
      : plainPrice(intl, money, short);
  };
};
