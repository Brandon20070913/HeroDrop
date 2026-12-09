import { useEffect } from 'react';

/**
 * CapeSwap analytics events (fix #46 of the "50 fixes" job).
 *
 * The site's analytics is Plausible: no cookies and nothing that identifies a person, so no
 * cookie banner is needed. It is on only when REACT_APP_PLAUSIBLE_DOMAINS is set (see
 * .env-template); then util/includeScripts.js adds Plausible's script, which counts page views
 * by itself, also when the page changes inside the site.
 *
 * On top of page views the site sends exactly 4 events, with no details about the person or the
 * item: "Listing viewed", "Added to cart", "Checkout started" and "Order placed". In Plausible,
 * add them under Site settings > Goals > Add goal > Custom event, with these names.
 */
export const EVENTS = {
  listingViewed: 'Listing viewed',
  addedToCart: 'Added to cart',
  checkoutStarted: 'Checkout started',
  orderPlaced: 'Order placed',
};

// What this tab already sent once, like "Listing viewed" for one listing
const sent = new Set();

const hasPlausible = () =>
  typeof window !== 'undefined' &&
  (typeof window.plausible === 'function' ||
    !!document.querySelector('script[data-domain][src*="plausible"]'));

/**
 * Sends one event to Plausible. Does nothing while Plausible isn't set up. An event sent before
 * the script has loaded waits in Plausible's own queue (window.plausible.q).
 *
 * @param {string} name one of EVENTS
 * @param {string?} onceKey send it only once per tab for this key
 */
export const trackEvent = (name, onceKey) => {
  if (!Object.values(EVENTS).includes(name) || !hasPlausible()) {
    return;
  }
  if (onceKey) {
    const key = `${name}:${onceKey}`;
    if (sent.has(key)) {
      return;
    }
    sent.add(key);
  }
  if (typeof window.plausible !== 'function') {
    window.plausible = function plausibleQueue() {
      (window.plausible.q = window.plausible.q || []).push(arguments); // eslint-disable-line prefer-rest-params
    };
  }
  try {
    window.plausible(name);
  } catch (e) {
    // Analytics never stops the page
  }
};

/**
 * "Listing viewed", once per listing and tab, for a published listing that isn't the viewer's
 * own.
 *
 * @param {Object?} listing
 * @param {boolean} isOwnListing
 */
export const useTrackListingViewed = (listing, isOwnListing) => {
  const id = listing?.id?.uuid;
  const state = listing?.attributes?.state;
  useEffect(() => {
    if (id && state === 'published' && !isOwnListing) {
      trackEvent(EVENTS.listingViewed, id);
    }
  }, [id, state, isOwnListing]);
};

/**
 * Forget what was sent. For tests.
 */
export const clearSentEventsForTests = () => sent.clear();
