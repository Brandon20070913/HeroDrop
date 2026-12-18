/**
 * CapeSwap launch switch (LAUNCH_MODE), in the browser.
 *
 * While buying is closed (sellers_only), Buy now, cart checkout and offers say
 * "Buying opens <date>" instead. The server refuses every purchase and offer anyway
 * (server/api-util/capeswapLaunchMode.js); this only keeps the page honest about it.
 */
import { useSelector } from 'react-redux';
import { isBuyingClosedMode } from './capeswapLaunchModeCore';

// The error code of the server's refusal (server/api-util/capeswapLaunchMode.js)
export const BUYING_CLOSED_CODE = 'capeswap-buying-closed';

const launchOf = state => state?.capeswapLaunchMode?.launch || null;

/**
 * Is buying closed? Without the server's answer (tests, the style guide) it counts as open.
 *
 * @param {Object} state the Redux state
 * @returns {boolean}
 */
export const isBuyingClosedInState = state => {
  const launch = launchOf(state);
  return !!launch && isBuyingClosedMode(launch.mode);
};

/** The day buying opens (YYYY-MM-DD), or null without the server's answer. */
export const buyingOpensInState = state => launchOf(state)?.buyingOpens || null;

export const useBuyingClosed = () => useSelector(isBuyingClosedInState);
export const useBuyingOpens = () => useSelector(buyingOpensInState);

/**
 * "January 20", from YYYY-MM-DD, in the page's language. The day is read as a calendar day, so
 * it never moves by a time zone.
 *
 * @param {Object} intl react-intl
 * @param {string?} ymd e.g. '2027-01-20'
 * @returns {string|null}
 */
export const formatBuyingOpens = (intl, ymd) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(`${ymd || ''}`);
  if (!match || !intl?.formatDate) {
    return null;
  }
  const [, y, m, d] = match.map(Number);
  return intl.formatDate(new Date(Date.UTC(y, m - 1, d, 12)), {
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
};

/**
 * Was this error the server's "buying is closed" refusal?
 *
 * @param {Object?} error a storable error, or the SDK's error
 * @returns {boolean}
 */
export const isBuyingClosedError = error => {
  const data = error?.apiErrors?.[0]?.data || error?.data || error?.response?.data?.data || null;
  return data?.code === BUYING_CLOSED_CODE || error?.name === 'BuyingClosed';
};
