/**
 * User friction X3: CapeSwap's rule is "chat only after purchase". An order that was never paid
 * (still waiting for payment, or the payment window lapsed) gets no chat box. Paid orders, and
 * orders canceled or refunded after payment, keep their chat as before.
 *
 * The site already shows no way to message a seller before a purchase (ListingPageCarousel.js).
 */

const PENDING_PAYMENT = 'pending-payment';
// Klarna at checkout (CHECKOUT_KLARNA): the buyer is at Klarna and has not paid yet
const KLARNA_PENDING_PAYMENT = 'klarna-pending-payment';
const PAYMENT_EXPIRED = 'payment-expired';

/**
 * Why an order's chat is closed before payment, if it is.
 *
 * @param {string?} processState the order's state, from process.getState(transaction)
 * @returns {'unpaid'|'expired'|null} 'unpaid' while it waits for payment, 'expired' once the
 *   payment window lapsed, otherwise null (the chat is open as usual)
 */
export const chatClosedBeforePayment = processState => {
  if (processState === PENDING_PAYMENT || processState === KLARNA_PENDING_PAYMENT) {
    return 'unpaid';
  }
  if (processState === PAYMENT_EXPIRED) {
    return 'expired';
  }
  return null;
};
