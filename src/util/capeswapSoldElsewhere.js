/**
 * CapeSwap Sold somewhere else (fix #32 of the "50 fixes" job).
 *
 * A seller who sold an item on another site closes the CapeSwap listing in one tap, with an
 * undo. Listings that came in with the eBay import get an "Also on eBay?" reminder on "Your
 * listings" once a week, until the seller turns it off. The reminder's state is kept in the
 * seller's own private profile data, so it follows them to other devices.
 */

// How often the "Also on eBay?" reminder comes back after "Got it", in days
export const EBAY_REMINDER_EVERY_DAYS = 7;

// The key in the seller's private profile data
export const EBAY_REMINDER_KEY = 'capeswapEbayReminder';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Did this listing come in with the eBay import? The import marks it in the listing's private
 * data, so only the seller's own listings can tell.
 *
 * @param {Object} listing an own listing
 * @returns {boolean}
 */
export const isFromEbay = listing =>
  listing?.attributes?.privateData?.capeswapAi?.source === 'ebay';

/**
 * Is the "Also on eBay?" reminder due?
 *
 * @param {Object?} reminder { seenAt: ISO date, off: true } from the seller's private data
 * @param {Date} now
 * @returns {boolean}
 */
export const isEbayReminderDue = (reminder, now = new Date()) => {
  if (reminder?.off === true) {
    return false;
  }
  const seenAt = reminder?.seenAt ? Date.parse(reminder.seenAt) : NaN;
  return Number.isNaN(seenAt) || now.getTime() - seenAt >= EBAY_REMINDER_EVERY_DAYS * DAY_MS;
};
