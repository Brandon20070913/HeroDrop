/**
 * CapeSwap new 12 (7): sideways scrolling that also works on right-to-left pages (Arabic).
 *
 * On a right-to-left page a row starts at its right edge, the browser counts scrollLeft from 0
 * there down to negative numbers, and "next" lies to the left. Left-to-right rows are unchanged:
 * the sign is 1 and the position is scrollLeft itself.
 */

/**
 * @param {Element?} element
 * @returns {boolean} true when the element reads right to left
 */
export const isRightToLeftElement = element =>
  !!element &&
  typeof window !== 'undefined' &&
  typeof window.getComputedStyle === 'function' &&
  window.getComputedStyle(element).direction === 'rtl';

/**
 * 1 on a left-to-right row, -1 on a right-to-left one: multiply a "forward" scroll amount by it.
 *
 * @param {Element?} element
 */
export const forwardSign = element => (isRightToLeftElement(element) ? -1 : 1);

/**
 * How far the row has scrolled from its start, always 0 or more.
 *
 * @param {Element} element
 */
export const scrolledFromStart = element => Math.abs(element?.scrollLeft || 0);
