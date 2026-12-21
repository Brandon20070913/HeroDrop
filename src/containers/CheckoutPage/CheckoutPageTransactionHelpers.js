// Import contexts and util modules
import { findRouteByRouteName, pathByRouteName } from '../../util/routes';
import { ensureStripeCustomer, ensureTransaction } from '../../util/data';
import { formatMoney } from '../../util/currency';
import { PAYMENT_METHOD_CARD, PAYMENT_METHOD_KLARNA } from '../../transactions/paymentMethods';
import { isStripePushPaymentMethod } from '../../transactions/transaction';
import { storeData } from './CheckoutPageSessionHelpers';
import { EVENTS, trackEvent } from '../../util/capeswapAnalytics';
import {
  EXPRESS_PROBLEM_CARD_ONLY,
  EXPRESS_PROBLEM_NOT_STARTED,
  expressProblemError,
  keepsCardForLater,
} from '../../util/capeswapWalletsExpressCore';
import { usStateCodeOf, usesUsStates } from '../../util/capeswapUsStates';
import { checkPaymentForReview } from '../../util/capeswapAntiScam';

// Stripe PaymentIntent statuses where customer actions are already completed
// https://stripe.com/docs/payments/payment-intents/status
export const STRIPE_PI_USER_ACTIONS_DONE_STATUSES = ['processing', 'requires_capture', 'succeeded'];

export const getCheckoutTransitions = (process, tx, checkoutPaymentMethod) =>
  process.getCheckoutPaymentTransitions(tx, {
    paymentProcessor: 'stripe',
    paymentMethod: checkoutPaymentMethod,
  });

/**
 * Extract relevant transaction type data from listing type
 * Note: this is saved to protectedData of the transaction entity
 *       therefore, we don't need the process name (nor alias)
 *
 * @param {Object} listingType
 * @param {String} unitTypeInPublicData
 * @param {Object} config
 * @returns object containing unitType etc. - or an empty object.
 */
export const getTransactionTypeData = (listingType, unitTypeInPublicData, config) => {
  const listingTypeConfig = config.listing.listingTypes.find(lt => lt.listingType === listingType);
  const { process, alias, unitType, ...rest } = listingTypeConfig?.transactionType || {};
  // Note: we want to rely on unitType written in public data of the listing entity.
  //       The listingType configuration might have changed on the fly.
  return unitTypeInPublicData ? { unitType: unitTypeInPublicData, ...rest } : {};
};

/**
 * This just makes it easier to transfrom bookingDates object if needed
 * (or manibulate bookingStart and bookingEnd)
 *
 * @param {Object} bookingDates
 * @returns object containing bookingDates or an empty object.
 */
export const bookingDatesMaybe = bookingDates => {
  return bookingDates ? { bookingDates } : {};
};

/**
 * Construct billing details (JSON-like object) for the Stripe API
 *
 * @param {Object} formValues object containing name, addressLine1, addressLine2, postal, city, state, country
 * @param {Object} currentUser
 * @returns Object that contains name, email and potentially address data for the Stripe API
 */
export const getBillingDetails = (formValues, currentUser) => {
  const { name, addressLine1, addressLine2, postal, city, state, country } = formValues;

  // Billing address is recommended.
  // However, let's not assume that <StripePaymentAddress> data is among formValues.
  // Read more about this from Stripe's docs
  // https://stripe.com/docs/stripe-js/reference#stripe-handle-card-payment-no-element
  const addressMaybe =
    addressLine1 && postal
      ? {
          address: {
            city: city,
            country: country,
            line1: addressLine1,
            line2: addressLine2,
            postal_code: postal,
            state: state,
          },
        }
      : {};
  return {
    name,
    email: currentUser?.attributes?.email,
    ...addressMaybe,
  };
};

/**
 * Get formatted total price (payinTotal)
 *
 * @param {Object} transaction
 * @param {Object} intl
 * @returns formatted money as a string.
 */
export const getFormattedTotalPrice = (transaction, intl) => {
  const totalPrice = transaction.attributes.payinTotal;
  return formatMoney(intl, totalPrice);
};

/**
 * Construct shipping details (JSON-like object)
 *
 * @param {Object} formValues object containing saveAfterOnetimePayment, recipientName,
 * recipientPhoneNumber, recipientAddressLine1, recipientAddressLine2, recipientPostal,
 * recipientCity, recipientState, and recipientCountry.
 * @returns shippingDetails object containing name, phoneNumber and address
 */
export const getShippingDetailsMaybe = formValues => {
  const {
    saveAfterOnetimePayment: saveAfterOnetimePaymentRaw,
    recipientName,
    recipientPhoneNumber,
    recipientAddressLine1,
    recipientAddressLine2,
    recipientPostal,
    recipientCity,
    recipientState,
    recipientCountry,
  } = formValues;

  return recipientName && recipientAddressLine1 && recipientPostal
    ? {
        shippingDetails: {
          name: recipientName,
          phoneNumber: recipientPhoneNumber,
          address: {
            city: recipientCity,
            country: recipientCountry,
            line1: recipientAddressLine1,
            line2: recipientAddressLine2,
            postalCode: recipientPostal,
            // CapeSwap: a US state as its code ("CA"), the way the state dropdown keeps it
            state:
              (usesUsStates(recipientCountry) ? usStateCodeOf(recipientState) : null) ||
              recipientState,
          },
        },
      }
    : {};
};

/**
 * Check if the default payment method exists for the currentUser
 * @param {Boolean} stripeCustomerFetched
 * @param {Object} currentUser
 * @returns true if default payment method has been set
 */
export const hasDefaultPaymentMethod = (stripeCustomerFetched, currentUser) =>
  !!(
    stripeCustomerFetched &&
    currentUser?.stripeCustomer?.attributes?.stripeCustomerId &&
    currentUser?.stripeCustomer?.defaultPaymentMethod?.id
  );

/**
 * Check if the transaction has passed PENDING_PAYMENT state (assumes that process has that state)
 * @param {Object} tx
 * @param {Object} process
 * @returns true if the transaction has passed that state
 */
export const hasTransactionPassedPendingPayment = (tx, process) => {
  // CapeSwap offers (Build 6): the payment of an accepted offer waits in its own state
  const offerPayment = process.states.OFFER_PENDING_PAYMENT;
  // Klarna at checkout (CHECKOUT_KLARNA): so does a Klarna payment
  const klarnaPayment = process.states.KLARNA_PENDING_PAYMENT;
  return (
    process.hasPassedState(process.states.PENDING_PAYMENT, tx) ||
    (!!offerPayment && process.hasPassedState(offerPayment, tx)) ||
    (!!klarnaPayment && process.hasPassedState(klarnaPayment, tx))
  );
};

export const persistTransaction = (order, pageData, storeData, setPageData, sessionStorageKey) => {
  // Store the returned transaction (order)
  if (order?.id) {
    // Store order.
    const { orderData, listing } = pageData;
    storeData(orderData, listing, order, sessionStorageKey);
    setPageData({ ...pageData, transaction: order });
  }
};

/**
 * Stripe appends these query params when the customer returns from a bank/wallet redirect
 * (e.g. iDEAL). Absent params mean this is a normal checkout page load.
 *
 * @param {string} search - `location.search`
 * @returns {{ redirectStatus: string|null, paymentIntentClientSecret: string|null }}
 */
export const getStripeRedirectReturnParams = search => {
  // Push payments (redirect): an example how to parse Stripe return query params after bank/app redirect. Unused by default.
  const searchParams = new URLSearchParams(search);
  return {
    redirectStatus: searchParams.get('redirect_status'),
    paymentIntentClientSecret: searchParams.get('payment_intent_client_secret'),
  };
};

/**
 * Map an unexpected PaymentIntent status to a redirect payment status for checkout UI.
 * `requires_payment_method` / `canceled` are recoverable (customer can retry).
 * Other incomplete statuses surface as `pending`.
 *
 * @param {string|undefined} paymentIntentStatus
 * @returns {string} redirect payment status (`requires_payment_method` | `canceled` | `pending`)
 */
const toRedirectPaymentStatus = paymentIntentStatus => {
  const isRecoverableFailure = ['requires_payment_method', 'canceled'].includes(
    paymentIntentStatus
  );
  return isRecoverableFailure ? paymentIntentStatus : 'pending';
};

// Push payments (redirect): an example how to get completed payment intent (or reject). Unused by default.
export const getCompletedPaymentIntentOrReject = (paymentIntent, fallbackStatus) => {
  if (paymentIntent && STRIPE_PI_USER_ACTIONS_DONE_STATUSES.includes(paymentIntent.status)) {
    return paymentIntent;
  }

  const error = new Error(
    `Unexpected PaymentIntent status after redirect return: ${paymentIntent?.status ||
      fallbackStatus}`
  );
  // Attached for CheckoutPageRedirectReturn (recoverable → bounce to checkout; else stay + retry).
  error.redirectPaymentStatus = toRedirectPaymentStatus(paymentIntent?.status || fallbackStatus);
  throw error;
};

/**
 * CapeSwap anti-scam layer 3: after the bank said yes and before the payment is taken, this
 * site's server checks the card (and the address and phone) against banned buyers. A match
 * stops here: the order is never confirmed, so the payment is never taken, and the hold on the
 * card ends when the order expires. Anything else, a failed check included, goes on. While
 * ANTI_SCAM_BURNER_BLOCK is off the server only answers "not checked".
 *
 * @param {Object} fnParams { transactionId, paymentIntent } from the step before
 * @returns {Promise<Object>} fnParams, for the next step
 */
export const checkedBeforeCapture = fnParams => {
  const ref = fnParams?.transactionId;
  const txId = ref?.uuid || (typeof ref === 'string' ? ref : null);
  if (!txId) {
    return Promise.resolve(fnParams);
  }
  return checkPaymentForReview(txId).then(answer => {
    if (answer?.ok === false && answer.error === 'review') {
      const e = new Error('capeswapAccountReview');
      e.status = 403;
      e.statusText = 'capeswapAccountReview';
      throw e;
    }
    return fnParams;
  });
};

/**
 * Create call sequence for checkout with Stripe PaymentIntents.
 *
 * Submit path for checkout with Stripe PaymentIntents.
 *
 * @param {Object} orderParams contains params for the initial order itself
 * @param {Object} extraPaymentParams contains extra params needed by one of the following calls in the checkout sequence
 * @returns Promise that goes through each step in the checkout sequence.
 */
export const processCheckoutWithPayment = (orderParams, extraPaymentParams) => {
  const {
    hasPaymentIntentUserActionsDone,
    isPaymentFlowUseSavedCard,
    isPaymentFlowPayAndSaveCard,
    onConfirmCardPayment,
    onConfirmRedirectPayment,
    onConfirmPayment,
    onInitiateOrder,
    onSavePaymentMethod,
    pageData,
    paymentIntent,
    process,
    setPageData,
    sessionStorageKey,
    stripeCustomer,
    stripePaymentMethodId,
    checkoutPaymentMethod = PAYMENT_METHOD_CARD,
    checkoutPageReturnUrl,
    // Klarna at checkout (CHECKOUT_KLARNA): where Klarna sends the buyer back to (a function of
    // the new order's ID), what Klarna is told about the buyer, and a last thing to do before
    // the buyer leaves for Klarna
    klarnaReturnUrlFor,
    klarnaBillingDetails,
    beforeKlarnaRedirect,
  } = extraPaymentParams;
  const isKlarnaPayment = checkoutPaymentMethod === PAYMENT_METHOD_KLARNA;
  const isStripePushPayment = isStripePushPaymentMethod(process, checkoutPaymentMethod);
  const storedTx = ensureTransaction(pageData.transaction);
  const { requestPaymentTransition, confirmPaymentTransition } = getCheckoutTransitions(
    process,
    storedTx,
    checkoutPaymentMethod
  );

  const ensuredStripeCustomer = ensureStripeCustomer(stripeCustomer);
  const processAlias = pageData?.listing?.attributes?.publicData?.transactionProcessAlias;

  let createdPaymentIntent = null;

  const getStripePaymentIntentClientSecret = order => {
    const hasPaymentIntents = order?.attributes?.protectedData?.stripePaymentIntents;
    if (!hasPaymentIntents) {
      throw new Error(
        `Missing StripePaymentIntents key in transaction's protectedData. Check that your transaction process is configured to use payment intents.`
      );
    }
    return order.attributes.protectedData.stripePaymentIntents.default
      .stripePaymentIntentClientSecret;
  };

  ////////////////////////////////////////////////
  // Step 1: initiate order                     //
  // by requesting payment from Marketplace API //
  ////////////////////////////////////////////////
  const fnRequestPayment = fnParams => {
    // fnParams should be { listingId, deliveryMethod?, quantity?, bookingDates?, paymentMethod?.setupPaymentMethodForSaving?, protectedData }
    const hasPaymentIntents = storedTx.attributes.protectedData?.stripePaymentIntents;

    const isPrivileged = process.isPrivileged(requestPaymentTransition);

    // If paymentIntent exists, order has been initiated previously.
    const orderPromise = hasPaymentIntents
      ? Promise.resolve(storedTx)
      : onInitiateOrder(
          fnParams,
          processAlias,
          storedTx.id,
          requestPaymentTransition,
          isPrivileged
        );

    return orderPromise.then(order => {
      // Store the returned transaction (order)
      persistTransaction(order, pageData, storeData, setPageData, sessionStorageKey);
      return order;
    });
  };

  ////////////////////////////////////////////////////////
  // Step 2 (card): confirm card payment via Stripe SDK //
  ////////////////////////////////////////////////////////
  const fnConfirmCardPayment = fnParams => {
    // fnParams should be returned transaction entity
    const order = fnParams;
    const stripePaymentIntentClientSecret = getStripePaymentIntentClientSecret(order);
    const { stripe, card, billingDetails, paymentIntent: paymentIntentState } = extraPaymentParams;

    const stripeElementMaybe = !isPaymentFlowUseSavedCard ? { card } : {};

    // Note: For basic USE_SAVED_CARD scenario, we have set it already on API side, when PaymentIntent was created.
    // However, the payment_method is save here for USE_SAVED_CARD flow if customer first attempted onetime payment
    const paymentParams = !isPaymentFlowUseSavedCard
      ? {
          payment_method: {
            billing_details: billingDetails,
            card: card,
          },
        }
      : { payment_method: stripePaymentMethodId };

    const params = {
      stripePaymentIntentClientSecret,
      orderId: order?.id,
      stripe,
      ...stripeElementMaybe,
      paymentParams,
    };

    return hasPaymentIntentUserActionsDone
      ? Promise.resolve({ transactionId: order?.id, paymentIntent: paymentIntentState })
      : onConfirmCardPayment(params);
  };

  //////////////////////////////////////////////////////////////////////
  // Step 2 (push): confirm redirect payment method via Stripe SDK    //
  // Browser usually navigates away to return_url. If Stripe does not //
  // redirect (PI already past confirm), handleSubmit sends the user  //
  // to CheckoutPageRedirectReturn to finish Marketplace confirm.     //
  // Push payments (redirect): a draft of the redirection flow.       //
  //////////////////////////////////////////////////////////////////////
  const fnConfirmRedirectPayment = fnParams => {
    // fnParams should be returned transaction entity
    const order = fnParams;
    const { stripe, billingDetails } = extraPaymentParams;
    const returnUrl =
      isKlarnaPayment && klarnaReturnUrlFor && order?.id?.uuid
        ? klarnaReturnUrlFor(order.id.uuid)
        : checkoutPageReturnUrl;

    if (!returnUrl) {
      throw new Error('Return URL is required for redirect payment methods');
    }

    const stripePaymentIntentClientSecret = getStripePaymentIntentClientSecret(order);
    const params = {
      stripe,
      stripePaymentIntentClientSecret,
      orderId: order?.id,
      billingDetails:
        isKlarnaPayment && klarnaBillingDetails ? klarnaBillingDetails : billingDetails,
      returnUrl,
      checkoutPaymentMethod,
    };

    // (a failure here never stops the payment)
    const before =
      isKlarnaPayment && beforeKlarnaRedirect
        ? Promise.resolve()
            .then(() => beforeKlarnaRedirect(order))
            .catch(() => {})
        : Promise.resolve();
    return before.then(() => onConfirmRedirectPayment(params));
  };

  ///////////////////////////////////////////////////
  // Step 3: complete order                        //
  // by confirming payment against Marketplace API //
  ///////////////////////////////////////////////////
  const fnConfirmPayment = fnParams => {
    // fnParams should contain { paymentIntent, transactionId } returned in step 2
    // Remember the created PaymentIntent for step 5
    createdPaymentIntent = fnParams.paymentIntent;
    const transactionId = fnParams.transactionId;
    const isTransitionedAlready = storedTx?.attributes?.lastTransition === confirmPaymentTransition;
    const orderPromise = isTransitionedAlready
      ? Promise.resolve(storedTx)
      : onConfirmPayment(transactionId, confirmPaymentTransition, {});

    return orderPromise.then(order => {
      // Store the returned transaction (order)
      persistTransaction(order, pageData, storeData, setPageData, sessionStorageKey);
      return order;
    });
  };

  //////////////////////////////////////////////////////////
  // Step 4: optionally save card as defaultPaymentMethod //
  //////////////////////////////////////////////////////////
  const fnSavePaymentMethod = fnParams => {
    const pi = createdPaymentIntent || paymentIntent;
    const orderId = fnParams?.id;

    if (isPaymentFlowPayAndSaveCard) {
      return onSavePaymentMethod(ensuredStripeCustomer, pi.payment_method)
        .then(response => {
          if (response.errors) {
            return { orderId, paymentMethodSaved: false };
          }
          return { orderId, paymentMethodSaved: true };
        })
        .catch(e => {
          // Real error cases are catched already in paymentMethods page.
          return { orderId, paymentMethodSaved: false };
        });
    } else {
      return Promise.resolve({ orderId, paymentMethodSaved: true });
    }
  };

  // Here we create promise calls in sequence
  // This is pretty much the same as:
  // fnRequestPayment({...initialParams})
  //   .then(result => fnConfirmCardPayment({...result}))
  //   .then(result => fnConfirmPayment({...result}))
  const applyAsync = (acc, val) => acc.then(val);
  const composeAsync = (...funcs) => x => funcs.reduce(applyAsync, Promise.resolve(x));

  // Card flow may optionally save the payment method; push/redirect methods cannot.
  const handlePaymentIntentCreationWithCard = composeAsync(
    fnRequestPayment,
    fnConfirmCardPayment,
    checkedBeforeCapture,
    fnConfirmPayment,
    fnSavePaymentMethod
  );

  // Push payments (redirect): handle payment intent creation with push payment. Unused by default.
  // Push/redirect: only initiate + Stripe confirm with return_url.
  // Marketplace confirm-payment runs on CheckoutPageRedirectReturn after the bank redirect
  // (or after handleSubmit routes there when Stripe did not navigate away).
  const handlePaymentIntentCreationWithPushPayment = composeAsync(
    fnRequestPayment,
    fnConfirmRedirectPayment
  );

  // Push payments (redirect): choose the payment method flow.
  return isStripePushPayment
    ? handlePaymentIntentCreationWithPushPayment(orderParams)
    : handlePaymentIntentCreationWithCard(orderParams);
};

// CapeSwap Apple Pay and Google Pay, both of Stripe's buttons: an order that was started with a
// typed card and "Save this card" keeps its card for later at Stripe. A wallet's card is never
// saved, so that order is finished with a card. This asks Stripe about an order that was
// started earlier, and answers true when it keeps its card. (When Stripe does not answer, the
// confirmation that follows asks it again.)
const walletOrderKeepsCard = (startedEarlier, stripe, clientSecret) =>
  startedEarlier
    ? Promise.resolve()
        .then(() => stripe.retrievePaymentIntent(clientSecret))
        .then(response => keepsCardForLater(response?.paymentIntent), () => false)
    : Promise.resolve(false);

// What the page is told when such an order is stopped
const cardOnlyError = () =>
  expressProblemError(
    EXPRESS_PROBLEM_CARD_ONLY,
    'This order keeps its card for later, so a wallet cannot pay it.'
  );

/**
 * CapeSwap Apple Pay and Google Pay (Build 2): the checkout sequence for Stripe's Payment
 * Request Button, as in Sharetribe's guide:
 * https://www.sharetribe.com/docs/how-to/payments/payment-request-button/
 *
 * It is the card sequence with one other step in the middle. The order is started and finished
 * with the same two Marketplace API transitions as a card payment, so the payment itself is
 * made by Sharetribe's own Stripe actions. Nothing is created at Stripe from here: this only
 * confirms, with the wallet's card, the payment Sharetribe made for the order.
 *
 * @param {Object} orderParams the same order params the card sequence gets
 * @param {Object} extraPaymentParams what the card sequence gets, and "ev": the wallet's
 *   "paymentmethod" event. Its complete('success' | 'fail') closes the wallet's sheet.
 * @returns Promise that goes through each step in the checkout sequence.
 */
export const processCheckoutWithPRBPayment = (orderParams, extraPaymentParams) => {
  const {
    ev,
    hasPaymentIntentUserActionsDone,
    onConfirmCardPayment,
    onConfirmPayment,
    onInitiateOrder,
    pageData,
    paymentIntent,
    process,
    setPageData,
    sessionStorageKey,
    stripe,
  } = extraPaymentParams;
  const storedTx = ensureTransaction(pageData.transaction);
  // A wallet pays with a card, so the card's transitions are used
  const { requestPaymentTransition, confirmPaymentTransition } = getCheckoutTransitions(
    process,
    storedTx,
    PAYMENT_METHOD_CARD
  );
  const processAlias = pageData?.listing?.attributes?.publicData?.transactionProcessAlias;
  // The order was started by an earlier press (a card that was declined, say)
  const startedEarlier = !!storedTx.attributes.protectedData?.stripePaymentIntents;

  // Step 1: initiate order by requesting payment from Marketplace API (the same as with a card)
  const fnRequestPayment = fnParams => {
    const hasPaymentIntents = storedTx.attributes.protectedData?.stripePaymentIntents;
    const isPrivileged = process.isPrivileged(requestPaymentTransition);

    // If paymentIntent exists, order has been initiated previously.
    const orderPromise = hasPaymentIntents
      ? Promise.resolve(storedTx)
      : onInitiateOrder(
          fnParams,
          processAlias,
          storedTx.id,
          requestPaymentTransition,
          isPrivileged
        );

    return orderPromise.then(order => {
      persistTransaction(order, pageData, storeData, setPageData, sessionStorageKey);
      return order;
    });
  };

  // Step 2: confirm the payment with the wallet's card via Stripe SDK, in two phases
  const fnConfirmCardPaymentPRB = fnParams => {
    const order = fnParams;
    const hasPaymentIntents = order?.attributes?.protectedData?.stripePaymentIntents;
    if (!hasPaymentIntents) {
      throw new Error(
        `Missing StripePaymentIntents key in transaction's protectedData. Check that your transaction process is configured to use payment intents.`
      );
    }
    const {
      stripePaymentIntentClientSecret,
    } = order.attributes.protectedData.stripePaymentIntents.default;

    if (hasPaymentIntentUserActionsDone) {
      ev.complete('success');
      return Promise.resolve({ transactionId: order?.id, paymentIntent });
    }

    // An order that was started with a typed card and "Save this card" keeps its card for
    // later. A wallet's card is never saved: that order is finished with a card.
    return walletOrderKeepsCard(startedEarlier, stripe, stripePaymentIntentClientSecret).then(
      keepsCard => {
        if (keepsCard) {
          ev.complete('fail');
          throw cardOnlyError();
        }
        // Phase 1: confirm with the wallet's payment method, without letting Stripe.js open
        // anything on top of the wallet's sheet. Then the sheet is told how it went, right
        // away.
        return onConfirmCardPayment({
          stripe,
          stripePaymentIntentClientSecret,
          paymentParams: { payment_method: ev.paymentMethod.id },
          confirmOptions: { handleActions: false },
          orderId: order?.id,
        }).then(
          firstResult => {
            ev.complete('success');
            // Phase 2: the bank wants one more step from the buyer (3D Secure). The sheet has
            // closed, so Stripe.js can show it now.
            if (firstResult?.paymentIntent?.status === 'requires_action') {
              return onConfirmCardPayment({
                stripe,
                stripePaymentIntentClientSecret,
                orderId: order?.id,
              });
            }
            return firstResult;
          },
          err => {
            ev.complete('fail');
            throw err;
          }
        );
      }
    );
  };

  // Step 3: complete order by confirming payment against Marketplace API (the same as with a
  // card)
  const fnConfirmPayment = fnParams => {
    const transactionId = fnParams.transactionId;
    const isTransitionedAlready = storedTx?.attributes?.lastTransition === confirmPaymentTransition;
    const orderPromise = isTransitionedAlready
      ? Promise.resolve(storedTx)
      : onConfirmPayment(transactionId, confirmPaymentTransition, {});

    return orderPromise.then(order => {
      persistTransaction(order, pageData, storeData, setPageData, sessionStorageKey);
      return order;
    });
  };

  // A wallet's card cannot be saved as the buyer's default card, so there is no step 4
  const fnResult = order => ({ orderId: order?.id, paymentMethodSaved: true });

  const applyAsync = (acc, val) => acc.then(val);
  const composeAsync = (...funcs) => x => funcs.reduce(applyAsync, Promise.resolve(x));

  return composeAsync(
    fnRequestPayment,
    fnConfirmCardPaymentPRB,
    checkedBeforeCapture,
    fnConfirmPayment,
    fnResult
  )(orderParams);
};

/**
 * CapeSwap Apple Pay and Google Pay on Stripe's Express Checkout Element
 * (CHECKOUT_WALLETS_EXPRESS). The same order steps as processCheckoutWithPRBPayment above; what
 * differs is how Stripe is asked to confirm, which is the way Stripe's own guide gives for
 * this button:
 * https://docs.stripe.com/elements/express-checkout-element/migration
 *
 * 0. Stripe checks what the buyer approved in the wallet (elements.submit()). Nothing is
 *    started when that fails.
 * 1. The order is started: Sharetribe's own Stripe action makes the payment (the same as with
 *    a card).
 * 2. Stripe confirms that payment with the wallet's card:
 *    stripe.confirmPayment({ elements, clientSecret }). No payment is made here. The bank's
 *    extra check (3D Secure), when there is one, opens on top of the page.
 * 3. The order is confirmed against the Marketplace API (the same as with a card).
 *
 * A wallet's card is never saved, so there is no step 4.
 *
 * @param {Object} orderParams contains params for the initial order itself
 * @param {Object} extraPaymentParams the same as for a card, plus "ev" (the button's event, see
 *   expressEventOf) and "elements" (the button's own Stripe Elements)
 * @returns {Promise<{ orderId: Object, paymentMethodSaved: boolean }>}
 */
export const processCheckoutWithExpressPayment = (orderParams, extraPaymentParams) => {
  const {
    checkoutPageReturnUrl,
    elements,
    ev,
    hasPaymentIntentUserActionsDone,
    onConfirmCardPayment,
    onConfirmPayment,
    onInitiateOrder,
    pageData,
    paymentIntent,
    process,
    setPageData,
    sessionStorageKey,
    stripe,
  } = extraPaymentParams;
  const storedTx = ensureTransaction(pageData.transaction);
  // A wallet pays with a card, so the card's transitions are used
  const { requestPaymentTransition, confirmPaymentTransition } = getCheckoutTransitions(
    process,
    storedTx,
    PAYMENT_METHOD_CARD
  );
  const processAlias = pageData?.listing?.attributes?.publicData?.transactionProcessAlias;
  // The order was started by an earlier press (a card that was declined, say)
  const startedEarlier = !!storedTx.attributes.protectedData?.stripePaymentIntents;

  // Step 0: Stripe checks what the buyer approved in the wallet's sheet. Stripe's guide asks
  // for this before any payment is made.
  const fnSubmitWallet = fnParams => {
    if (hasPaymentIntentUserActionsDone) {
      return fnParams;
    }
    return Promise.resolve()
      .then(() => elements.submit())
      .then(
        result => {
          if (result?.error) {
            // Stripe shows the reason in the wallet's sheet
            ev.complete('closed');
            throw expressProblemError(
              EXPRESS_PROBLEM_NOT_STARTED,
              result.error.message || 'The wallet payment could not be checked.'
            );
          }
          return fnParams;
        },
        () => {
          ev.complete('fail');
          throw expressProblemError(
            EXPRESS_PROBLEM_NOT_STARTED,
            'The wallet payment could not be checked.'
          );
        }
      );
  };

  // Step 1: initiate order by requesting payment from Marketplace API (the same as with a card)
  const fnRequestPayment = fnParams => {
    const isPrivileged = process.isPrivileged(requestPaymentTransition);

    // If paymentIntent exists, order has been initiated previously.
    const orderPromise = startedEarlier
      ? Promise.resolve(storedTx)
      : onInitiateOrder(
          fnParams,
          processAlias,
          storedTx.id,
          requestPaymentTransition,
          isPrivileged
        );

    return orderPromise.then(order => {
      persistTransaction(order, pageData, storeData, setPageData, sessionStorageKey);
      return order;
    });
  };

  // Step 2: Stripe confirms Sharetribe's payment with the wallet's card
  const fnConfirmExpressPayment = fnParams => {
    const order = fnParams;
    const hasPaymentIntents = order?.attributes?.protectedData?.stripePaymentIntents;
    if (!hasPaymentIntents) {
      throw new Error(
        `Missing StripePaymentIntents key in transaction's protectedData. Check that your transaction process is configured to use payment intents.`
      );
    }
    const {
      stripePaymentIntentClientSecret,
    } = order.attributes.protectedData.stripePaymentIntents.default;

    if (hasPaymentIntentUserActionsDone) {
      ev.complete('success');
      return Promise.resolve({ transactionId: order?.id, paymentIntent });
    }

    // An order that was started with a typed card and "Save this card" keeps its card for
    // later. A wallet's card is never saved: that order is finished with a card.
    const savesCard = walletOrderKeepsCard(startedEarlier, stripe, stripePaymentIntentClientSecret);

    return savesCard.then(keepsCard => {
      if (keepsCard) {
        ev.complete('fail');
        throw cardOnlyError();
      }
      return onConfirmCardPayment({
        stripe,
        elements,
        stripePaymentIntentClientSecret,
        // Card payments stay on this page. Stripe still wants a page to come back to: the one
        // that finishes an order after a visit to a bank.
        ...(checkoutPageReturnUrl ? { confirmParams: { return_url: checkoutPageReturnUrl } } : {}),
        orderId: order?.id,
      }).then(
        result => {
          ev.complete('success');
          return result;
        },
        err => {
          // Stripe refused, and has shown that in the wallet's sheet
          ev.complete('closed');
          throw err;
        }
      );
    });
  };

  // Step 3: complete order by confirming payment against Marketplace API (the same as with a
  // card)
  const fnConfirmPayment = fnParams => {
    const transactionId = fnParams.transactionId;
    const isTransitionedAlready = storedTx?.attributes?.lastTransition === confirmPaymentTransition;
    const orderPromise = isTransitionedAlready
      ? Promise.resolve(storedTx)
      : onConfirmPayment(transactionId, confirmPaymentTransition, {});

    return orderPromise.then(order => {
      persistTransaction(order, pageData, storeData, setPageData, sessionStorageKey);
      return order;
    });
  };

  // A wallet's card cannot be saved as the buyer's default card, so there is no step 4
  const fnResult = order => ({ orderId: order?.id, paymentMethodSaved: true });

  const applyAsync = (acc, val) => acc.then(val);
  const composeAsync = (...funcs) => x => funcs.reduce(applyAsync, Promise.resolve(x));

  return composeAsync(
    fnSubmitWallet,
    fnRequestPayment,
    fnConfirmExpressPayment,
    checkedBeforeCapture,
    fnConfirmPayment,
    fnResult
  )(orderParams);
};

/**
 * Initialize OrderDetailsPage with given initialValues.
 *
 * @param {Object} initialValues
 * @param {Object} routes
 * @param {Function} dispatch
 */
export const setOrderPageInitialValues = (initialValues, routes, dispatch) => {
  const OrderPage = findRouteByRouteName('OrderDetailsPage', routes);

  // Transaction is already created
  dispatch(OrderPage.setInitialValues(initialValues));
};

/**
 * Shared post-checkout navigation used by card submit and Stripe redirect return.
 *
 * @param {Object} params
 * @param {Object} params.response - checkout sequence result (`{ orderId }` or transaction entity)
 * @param {Object} params.history
 * @param {Object} params.routeConfiguration
 * @param {Function} params.dispatch
 * @param {Function} params.onSubmitCallback
 */
export const completeCheckoutNavigation = ({
  response,
  history,
  routeConfiguration,
  dispatch,
  onSubmitCallback,
}) => {
  const orderId = response.orderId || response.id;
  const savePaymentMethodFailed =
    typeof response.paymentMethodSaved === 'boolean' ? !response.paymentMethodSaved : false;

  setOrderPageInitialValues({ savePaymentMethodFailed }, routeConfiguration, dispatch);
  onSubmitCallback();
  // CapeSwap (fix #46): the "Order placed" analytics event
  trackEvent(EVENTS.orderPlaced, orderId.uuid);

  const orderDetailsPath = pathByRouteName('OrderDetailsPage', routeConfiguration, {
    id: orderId.uuid,
  });
  history.push(orderDetailsPath);
};
