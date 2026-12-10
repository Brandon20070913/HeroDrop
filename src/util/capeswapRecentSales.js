import { useEffect, useState } from 'react';

import { apiBaseUrl } from './api';
import { types as sdkTypes } from './sdkLoader';
import { formatMoney, formatMoneyShort } from './currency';
import { useEstimateFormatter } from '../context/displayCurrencyContext';
import { gradeBandLabel, gradeName, gradedLabelOf } from './capeswapGrades';
import { isRecentSalesOn } from './capeswapRecentSalesCore';

const { Money } = sdkTypes;

// One listing's answer is asked once and shared by the price line and the table. Kept a
// minute, so a seller who changes the condition and comes back sees the new range.
const KEEP_MS = 60 * 1000;
const asked = new Map(); // listingId => { at, promise }

const fetchRecentSales = listingId => {
  const kept = asked.get(listingId);
  if (kept && Date.now() - kept.at < KEEP_MS) {
    return kept.promise;
  }
  const promise = window
    .fetch(`${apiBaseUrl()}/api/capeswap/recent-sales?listingId=${encodeURIComponent(listingId)}`, {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    })
    .then(res => (res.ok ? res.json() : null))
    .catch(() => null)
    .then(data => (data?.ok && data.available ? data : null));
  asked.set(listingId, { at: Date.now(), promise });
  return promise;
};

/**
 * CapeSwap trust rebuild (1-7): recent sales of a listing's item, from the server. Asked only
 * in the browser after the page is drawn (the server draws the page without it), and only
 * while the "recentSales" switch is on.
 *
 * @param {string?} listingId
 * @returns {Object|null} null until there is an answer, or when there is none:
 *   { count, days, sales: [{ soldOn, amount, facts }], range: { low, high, count, condition,
 *   band? } | null }
 */
export const useRecentSales = listingId => {
  const [answer, setAnswer] = useState(null);
  useEffect(() => {
    const canAsk =
      isRecentSalesOn() &&
      !!listingId &&
      typeof window !== 'undefined' &&
      typeof window.fetch === 'function';
    if (!canAsk) {
      setAnswer(null);
      return undefined;
    }
    let active = true;
    fetchRecentSales(listingId).then(data => {
      if (active) {
        setAnswer(data);
      }
    });
    return () => {
      active = false;
    };
  }, [listingId]);
  return answer;
};

const usdOf = cents => new Money(cents, 'USD');

const plainPrice = (intl, money) => {
  try {
    return formatMoneyShort(intl, money);
  } catch (e) {
    return formatMoney(intl, money);
  }
};

/**
 * Hook: a price range in a sentence, "$40 to $55", or in the currency the visitor picked in the
 * header, "about €37 to €51" (an estimate: everyone pays in US dollars).
 *
 * @param {Object} intl
 * @returns {Function} ({ low, high }) => string, in US cents
 */
export const useRangeText = intl => {
  const formatEstimate = useEstimateFormatter(intl);
  return ({ low, high }) => {
    const lowEstimate = formatEstimate(usdOf(low));
    const highEstimate = formatEstimate(usdOf(high));
    if (lowEstimate && highEstimate) {
      return low === high
        ? intl.formatMessage({ id: 'HeroDrop.recentSales.priceAbout' }, { price: lowEstimate })
        : intl.formatMessage(
            { id: 'HeroDrop.recentSales.rangeAbout' },
            { low: lowEstimate, high: highEstimate }
          );
    }
    const lowText = plainPrice(intl, usdOf(low));
    return low === high
      ? lowText
      : intl.formatMessage(
          { id: 'HeroDrop.recentSales.range' },
          { low: lowText, high: plainPrice(intl, usdOf(high)) }
        );
  };
};

/**
 * The condition a range is for: "Very Good", or for a graded item its score band, "Graded 9.5
 * to 9.9".
 *
 * @param {Object} range from the server
 * @param {Object} intl
 * @param {Array<Object>?} listingFields
 * @returns {string|null}
 */
export const rangeConditionLabel = (range, intl, listingFields) => {
  if (range?.condition === 'graded') {
    const band = gradeBandLabel(listingFields, range.band, intl);
    return band
      ? intl.formatMessage({ id: 'HeroDrop.grades.gradedScoreOnly' }, { score: band })
      : null;
  }
  return gradeName(intl, range?.condition);
};

/**
 * What one sale's "Condition" cell says: "Very Good", or "CGC 9.8" for a graded item.
 *
 * @param {Object} facts the sale's facts from the server
 * @param {Object} intl
 * @param {Array<Object>?} listingFields
 * @returns {string|null}
 */
export const saleConditionLabel = (facts, intl, listingFields) =>
  gradedLabelOf(facts, intl, listingFields) || gradeName(intl, facts?.condition);

// Tests only
export const clearRecentSalesForTests = () => asked.clear();
