/**
 * CapeSwap tracking links (fix #26 of the "50 fixes" job).
 *
 * Sellers send the tracking number in the order chat the day the order ships (CapeSwap's
 * shipping rules). These helpers find tracking numbers in a message, tell the carrier from the
 * number's format and give the carrier's tracking page, so both the buyer and the seller see a
 * link.
 *
 * Formats:
 * - UPS: "1Z" and 16 letters or digits
 * - USPS: 20 to 22 digits starting 91 to 95, or 2 letters, 9 digits and "US"
 * - FedEx: 12 or 15 digits, or 22 digits starting 96
 * - DHL Express: 10 digits, only when the message says "DHL" (US phone numbers are 10 digits too)
 *
 * Numbers may be written in groups of 4 with single spaces ("9400 1000 0000 0000 0000 00").
 */

export const CARRIERS = {
  ups: { name: 'UPS', url: n => `https://www.ups.com/track?tracknum=${n}` },
  usps: { name: 'USPS', url: n => `https://tools.usps.com/go/TrackConfirmAction?tLabels=${n}` },
  fedex: { name: 'FedEx', url: n => `https://www.fedex.com/fedextrack/?trknbr=${n}` },
  dhl: {
    name: 'DHL',
    url: n => `https://www.dhl.com/us-en/home/tracking/tracking-express.html?tracking-id=${n}`,
  },
};

/**
 * The carrier of one tracking number, or null.
 *
 * @param {string} number spaces already taken out
 * @param {Object} options
 * @param {boolean} options.dhlMentioned the message says "DHL"
 * @returns {string|null} 'ups', 'usps', 'fedex', 'dhl' or null
 */
export const carrierOf = (number, { dhlMentioned = false } = {}) => {
  const n = `${number || ''}`.toUpperCase();
  if (/^1Z[0-9A-Z]{16}$/.test(n)) {
    return 'ups';
  }
  if (/^9[1-5]\d{18,20}$/.test(n) || /^[A-Z]{2}\d{9}US$/.test(n)) {
    return 'usps';
  }
  if (/^(\d{12}|\d{15}|96\d{20})$/.test(n)) {
    return 'fedex';
  }
  if (dhlMentioned && /^\d{10}$/.test(n)) {
    return 'dhl';
  }
  return null;
};

// A whole word: UPS and USPS letter forms, plain digits, or digits in groups of 4
const CANDIDATE = /\b(1Z[0-9A-Z]{16}|[A-Z]{2}\d{9}US|\d{4}(?: \d{4}){2,5}(?: \d{2})?|\d{10,22})\b/gi;

/**
 * The tracking numbers in a message, in order.
 *
 * @param {string} text the message
 * @returns {Array<{ start: number, end: number, written: string, number: string,
 *   carrier: string, url: string }>} where each number is in the text, as written and without
 *   spaces, with its carrier and tracking page
 */
export const findTrackingNumbers = text => {
  if (typeof text !== 'string' || text === '') {
    return [];
  }
  const dhlMentioned = /\bDHL\b/i.test(text);
  const found = [];
  let match;
  CANDIDATE.lastIndex = 0;
  while ((match = CANDIDATE.exec(text)) !== null) {
    const written = match[0];
    const number = written.replace(/ /g, '').toUpperCase();
    const carrier = carrierOf(number, { dhlMentioned });
    if (carrier) {
      found.push({
        start: match.index,
        end: match.index + written.length,
        written,
        number,
        carrier,
        url: CARRIERS[carrier].url(encodeURIComponent(number)),
      });
    }
  }
  return found;
};
