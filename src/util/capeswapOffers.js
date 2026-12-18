import { useEffect, useState } from 'react';

import { types as sdkTypes } from './sdkLoader';
import { firstsFetch } from './capeswapFirsts';
import { useBuying } from './capeswapBuying';
import { formatMoney } from './currency';
import { LISTING_STATE_PUBLISHED } from './types';
import * as core from './capeswapOffersCore';
import { COLLECTION_LISTING_TYPE } from './capeswapValueCore';

const { Money } = sdkTypes;

/**
 * CapeSwap offers (Build 6, OFFERS): what the pages share.
 *
 *   useOffersOn()            is the build on? (the server setting OFFERS)
 *   canTakeOffers(listing)   could this listing take an offer at all? (no person involved)
 *   checkOffer / makeOffer / answerOffer / fetchHearts / sendHeartsOffer   this site's server
 *   useHearts(listing)       the private price for Hearts, for the buyer or the seller
 *   useNow / timeLeftOf      the countdowns
 *
 * Every rule is checked again by the server. The rules are in capeswapOffersCore.js.
 */

export const FLAG_ID = 'offers';

/**
 * Hook: true while offers are on.
 */
export const useOffersOn = () => useBuying(FLAG_ID);

/**
 * Hook: true while "Pay automatically if the seller accepts" is on (Build 6B, the server
 * settings OFFERS and OFFERS_AUTOPAY, and CHECKOUT_FAST for its address book).
 */
export const useOffersAutopayOn = () => {
  const offersOn = useBuying(FLAG_ID);
  const autopayOn = useBuying('offersAutopay');
  const addressBookOn = useBuying('checkoutFast');
  return offersOn && autopayOn && addressBookOn;
};

const listingPath = (path, listingId) => `${path}?listingId=${encodeURIComponent(listingId)}`;

export const checkOffer = listingId =>
  firstsFetch(listingPath('/api/capeswap/offers/check', listingId));
export const makeOffer = body => firstsFetch('/api/capeswap/offers/make', body);
export const answerOffer = body => firstsFetch('/api/capeswap/offers/answer', body);
export const fetchHearts = listingId =>
  firstsFetch(listingPath('/api/capeswap/offers/hearts', listingId));
export const sendHeartsOffer = body => firstsFetch('/api/capeswap/offers/hearts', body);

/**
 * "$85.00" for 8500. Offers are always in US dollars, the money an order is paid in.
 */
export const formatCents = (intl, cents) =>
  Number.isInteger(cents) ? formatMoney(intl, new Money(cents, 'USD')) : '';

/**
 * The amount a person typed, in whole cents: "85", "$85.50", "1,200". null when it is not one.
 *
 * @param {string} text
 * @returns {number|null}
 */
export const centsOfText = text => {
  const clean = `${text == null ? '' : text}`.replace(/[$,\s]/g, '');
  if (!/^\d{1,7}(\.\d{0,2})?$/.test(clean)) {
    return null;
  }
  const cents = Math.round(Number(clean) * 100);
  return cents > 0 ? cents : null;
};

const usdCentsOf = money =>
  money?.currency === 'USD' && Number.isInteger(money.amount) && money.amount > 0
    ? money.amount
    : null;

/**
 * Could this listing take an offer at all? An item for sale in US dollars whose seller left
 * "Allow offers" on. Who is looking, and the stock, are not part of this answer.
 *
 * @param {Object} listing
 * @returns {boolean}
 */
export const canTakeOffers = listing => {
  const attributes = listing?.attributes || {};
  const publicData = attributes.publicData || {};
  return (
    attributes.state === LISTING_STATE_PUBLISHED &&
    publicData.unitType === 'item' &&
    publicData.listingType !== COLLECTION_LISTING_TYPE &&
    usdCentsOf(attributes.price) != null &&
    core.offersAllowed(publicData)
  );
};

/**
 * The listing's hold, while it runs and no unit is left: the time it ends (ISO), else null.
 */
export const holdUntilOf = (listing, now = Date.now()) =>
  listing?.currentStock?.attributes?.quantity === 0
    ? core.holdOf(listing?.attributes?.metadata, now)
    : null;

/**
 * Hook: the time now, read again every half minute (for countdowns). null until the page is
 * in the browser, so the server and the browser draw the same thing first.
 *
 * @returns {number|null}
 */
export const useNow = (everyMs = 30000, active = true) => {
  const [now, setNow] = useState(null);
  useEffect(() => {
    if (!active) {
      setNow(null);
      return undefined;
    }
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(timer);
  }, [everyMs, active]);
  return now;
};

// The longest wait a browser timer takes
const MAX_TIMER_MS = 2147483647;

/**
 * Hook: is this listing on hold for a buyer whose offer was accepted? The time the hold ends
 * (ISO) while it runs, else null. Known only in the browser (it depends on the time), and it
 * turns back to null by itself when the hold is over. Nothing runs while offers are off or the
 * listing has no hold.
 *
 * @param {Object} listing the listing, loaded with its stock
 * @returns {string|null}
 */
export const useHoldUntil = listing => {
  const isOn = useOffersOn();
  const [until, setUntil] = useState(null);
  const stock = listing?.currentStock?.attributes?.quantity;
  const noted = core.holdOf(listing?.attributes?.metadata, 0);
  useEffect(() => {
    const found = isOn && stock === 0 && noted && Date.parse(noted) > Date.now() ? noted : null;
    setUntil(found);
    if (!found) {
      return undefined;
    }
    const wait = Math.min(Date.parse(found) - Date.now() + 1000, MAX_TIMER_MS);
    const timer = window.setTimeout(() => setUntil(null), wait);
    return () => window.clearTimeout(timer);
  }, [isOn, stock, noted]);
  return until;
};

/**
 * How long until a time: { over, hours, minutes }.
 *
 * @param {string|null} until ISO time
 * @param {number|null} now
 * @param {number?} longestMs how long the clock runs in all (24 hours). A phone whose clock is
 *   a little behind the server's would otherwise show "24 h 1 min left" right after a step.
 * @returns {{ over: boolean, hours: number, minutes: number }|null} null: not known (yet)
 */
export const timeLeftOf = (until, now, longestMs = null) => {
  const end = typeof until === 'string' ? Date.parse(until) : NaN;
  if (!Number.isFinite(end) || now == null) {
    return null;
  }
  const left = longestMs > 0 ? Math.min(end - now, longestMs) : end - now;
  if (left <= 0) {
    return { over: true, hours: 0, minutes: 0 };
  }
  const minutesLeft = Math.ceil(left / 60000);
  return { over: false, hours: Math.floor(minutesLeft / 60), minutes: minutesLeft % 60 };
};

/**
 * The words for a countdown: "23 h 5 min left", "5 min left", "Time is up".
 */
export const timeLeftText = (intl, left) => {
  if (!left) {
    return '';
  }
  if (left.over) {
    return intl.formatMessage({ id: 'HeroDrop.offers.time.over' });
  }
  return left.hours > 0
    ? intl.formatMessage(
        { id: 'HeroDrop.offers.time.hoursLeft' },
        { hours: left.hours, minutes: left.minutes }
      )
    : intl.formatMessage({ id: 'HeroDrop.offers.time.minutesLeft' }, { minutes: left.minutes });
};

/**
 * Hook: the private price for Hearts on a listing.
 *
 * For a buyer: { price: { priceInCents, until } | null }. For the seller of the listing:
 * { seller: { canSend, nextAt, maxInCents, hearts, active } }. Asked only in the browser, only
 * while offers are on, and (for a buyer) only when the listing says a private price runs.
 *
 * @param {Object} listing
 * @param {Object} options { isOwnListing, isSignedIn }
 * @returns {{ ready: boolean, price: Object|null, seller: Object|null, reload: Function }}
 */
export const useHearts = (listing, { isOwnListing = false, isSignedIn = false } = {}) => {
  const isOn = useOffersOn();
  const listingId = listing?.id?.uuid;
  const runsUntil = core.heartsOfferOf(listing?.attributes?.metadata)?.until || null;
  const [state, setState] = useState({ ready: false, price: null, seller: null });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    const wanted = isOn && !!listingId && isSignedIn && (isOwnListing || !!runsUntil);
    if (!wanted || typeof window === 'undefined') {
      setState({ ready: true, price: null, seller: null });
      return undefined;
    }
    let active = true;
    fetchHearts(listingId).then(answer => {
      if (!active) {
        return;
      }
      setState({
        ready: true,
        price: answer?.ok && answer.role === 'buyer' ? answer.price || null : null,
        seller: answer?.ok && answer.role === 'seller' ? answer : null,
      });
    });
    return () => {
      active = false;
    };
  }, [isOn, listingId, isOwnListing, isSignedIn, runsUntil, turn]);
  return { ...state, reload: () => setTurn(n => n + 1) };
};

/**
 * What the checkout page needs to pay an accepted offer (the same values the order page hands
 * over for any order that waits for its payment).
 *
 * While the offer is accepted and no payment was started, the order's price lines are left
 * out: the checkout then asks the server for the lines to pay (with the buyer's own discount,
 * if one applies), the same way it does for a new order.
 *
 * @param {Object} transaction the order, as the order page has it
 * @param {Object} listing
 * @returns {{ listing, transaction, orderData, confirmPaymentError: null }}
 */
export const checkoutValuesForOffer = (transaction, listing) => {
  const paymentStarted = transaction?.attributes?.lastTransition === core.REQUEST_PAYMENT_FOR_OFFER;
  const publicData = listing?.attributes?.publicData || {};
  const ships =
    publicData.shippingEnabled !== false &&
    Number.isInteger(publicData.shippingPriceInSubunitsOneItem);
  return {
    listing,
    transaction: paymentStarted
      ? transaction
      : {
          ...transaction,
          attributes: { ...transaction.attributes, lineItems: [], payinTotal: null },
        },
    orderData: paymentStarted ? {} : { quantity: 1, deliveryMethod: ships ? 'shipping' : 'pickup' },
    confirmPaymentError: null,
  };
};
