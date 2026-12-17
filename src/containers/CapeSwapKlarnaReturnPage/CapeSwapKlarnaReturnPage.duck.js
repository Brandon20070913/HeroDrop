/**
 * Klarna at checkout (CHECKOUT_KLARNA): what the "back from Klarna" page asks Sharetribe.
 * Nothing is kept in the store: the page holds what it reads.
 */
import { denormalisedResponseEntities } from '../../util/data';
import { CONFIRM_KLARNA_PAYMENT } from '../../util/capeswapKlarnaCore';

/**
 * The buyer's order, with its listing. Only the buyer and the seller of an order can read it.
 *
 * @param {UUID} id the order's ID
 * @returns {Promise<Object>} the order (a transaction with "listing")
 */
export const readKlarnaOrder = id => (dispatch, getState, sdk) =>
  sdk.transactions
    .show({ id, include: ['listing'] }, { expand: true })
    .then(response => denormalisedResponseEntities(response)[0] || null);

/**
 * Finish a Klarna order whose payment went through (the buyer's own step). Sharetribe checks
 * the payment with Stripe itself before the order becomes paid.
 *
 * @param {UUID} id the order's ID
 * @returns {Promise}
 */
export const finishKlarnaOrder = id => (dispatch, getState, sdk) =>
  sdk.transactions.transition(
    { id, transition: CONFIRM_KLARNA_PAYMENT, params: {} },
    { expand: true }
  );
