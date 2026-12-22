import React from 'react';

import { FormattedDate, FormattedMessage } from '../../util/reactIntl';
import configHeroDrop from '../../config/configHeroDrop';
import {
  isTransactionInitiateAmountTooLowError,
  isTransactionInitiateMissingStripeAccountError,
  isTransactionInitiateBookingTimeNotAvailableError,
  isTransactionInitiateListingInsufficientStockError,
  isTransactionChargeDisabledError,
  isTransactionZeroPaymentError,
  isTransitionQuantityInfoMissingError,
  isTooManyRequestsError,
  transactionInitiateOrderStripeErrors,
  isProviderCommissionBiggerThanMinPrice,
} from '../../util/errors';

import { isBlockedOrderError } from '../../util/capeswapSafety';
// CapeSwap launch switch (LAUNCH_MODE): buying closed while this page was open
import { isBuyingClosedError } from '../../util/capeswapLaunchMode';
import { pauseOfError } from '../../util/capeswapBuyerPauseCore';
import { checkoutRefusalOf } from '../../util/capeswapSealed';
import { NamedLink } from '../../components';
import IdCheck from '../../components/CapeSwapAntiScam/IdCheck';

// CapeSwap Ships to my country (22 features, 12): the server refused the address's country
const isShipsToOrderError = error =>
  !!error &&
  (error.statusText === 'capeswap-ships-to-country' ||
    error.message === 'capeswap-ships-to-country' ||
    error.data?.capeswapShipsToError === 'country');

// CapeSwap US address: the server refused a US shipping address with no state or no 5-digit
// ZIP code (the page asks for both, so this is for a page that was open before that rule)
const isUsAddressOrderError = error =>
  !!error &&
  (error.statusText === 'capeswap-us-address' ||
    error.message === 'capeswap-us-address' ||
    Array.isArray(error.data?.capeswapAddressError));

// CapeSwap Bundle and save (22 features, 7): the server refused the bundle as asked (an item
// sold in the meantime, or the seller stopped offering bundles)
const isBundleOrderError = error =>
  !!error &&
  (`${error.statusText || ''}`.indexOf('capeswapBundle/') === 0 ||
    `${error.message || ''}`.indexOf('capeswapBundle/') === 0 ||
    !!error.data?.capeswapBundleError);

import css from './CheckoutPage.module.css';

// Klarna at checkout (CHECKOUT_KLARNA): the server refused to start the order with Klarna (the
// switch is off, or the order does not fit Klarna's rules)
const isKlarnaOrderError = error =>
  !!error &&
  (`${error.statusText || ''}`.indexOf('capeswapKlarna/') === 0 ||
    `${error.message || ''}`.indexOf('capeswapKlarna/') === 0 ||
    !!error.data?.capeswapKlarnaError);

// CapeSwap buyer pause (new 12, feature 10): the server refused the order because the buyer is
// paused for failed deals (the Terms, 13.4). Only the server sends this, and only while the
// feature is on.
const buyerPauseMessage = pause =>
  pause.state === 'days' ? (
    <FormattedMessage
      id="HeroDrop.new12.buyerPause.checkout.days"
      values={{
        date: <FormattedDate value={pause.until} year="numeric" month="long" day="numeric" />,
        email: configHeroDrop.supportEmail,
      }}
    />
  ) : (
    <FormattedMessage
      id="HeroDrop.new12.buyerPause.checkout.untilContact"
      values={{ email: configHeroDrop.supportEmail }}
    />
  );

// User friction #31: the server's guard found that the total changed between the page and the
// payment (server/api-util/assertExpectedPayinTotal.js). Nothing was charged.
const PAYIN_TOTAL_CHANGED = 'Payin total has changed';
const isPayinTotalChangedError = error =>
  !!error &&
  error.status === 409 &&
  (error.statusText === PAYIN_TOTAL_CHANGED || error.data?.message === PAYIN_TOTAL_CHANGED);

// CapeSwap faster checkout (CHECKOUT_FAST): the buyer's sign-in ran out before the order started
const isSignedOutError = error => !!error && error.status === 401;

// CapeSwap faster checkout: a few words about what happened, above what to do
const problemBox = (titleId, message) => (
  <div className={css.fastProblem} role="alert">
    <p className={css.fastProblemTitle}>
      <FormattedMessage id={titleId} />
    </p>
    <p className={css.fastProblemText}>{message}</p>
  </div>
);

// Collect error message checks to a single function.
// options.fast (CapeSwap faster checkout): the item that sold, the checkout that timed out and
// the sign-in that ran out get a box with a few words on top. Without it nothing changes.
export const getErrorMessages = (
  listingNotFound,
  initiateOrderError,
  isPaymentExpired,
  retrievePaymentIntentError,
  speculateTransactionError,
  listingLink,
  soldOutNext = null,
  options = {}
) => {
  const fast = options.fast === true;
  // Klarna at checkout: the buyer had picked Klarna for this order
  const klarna = options.klarna === true;
  const klarnaMessage = (
    <FormattedMessage id="HeroDrop.checkoutKlarna.orderError" values={{ listingLink }} />
  );
  // The few words on top of an error, while faster checkout is on
  let initiateOrderErrorTitle = null;
  let speculateErrorTitle = null;
  // User friction #27: after "this item just sold", a way on (back to the cart, or shopping)
  const soldOut = (
    <>
      <FormattedMessage id="HeroDrop.checkout.soldOut" />
      {soldOutNext ? <> {soldOutNext}</> : null}
    </>
  );
  let listingNotFoundErrorMessage = null;
  let initiateOrderErrorMessage = null;
  let speculateErrorMessage = null;

  const isAmountTooLowError = isTransactionInitiateAmountTooLowError(initiateOrderError);
  const isChargeDisabledError = isTransactionChargeDisabledError(initiateOrderError);
  const stripeErrors = transactionInitiateOrderStripeErrors(initiateOrderError);

  const initiatePause = pauseOfError(initiateOrderError);
  const speculatePause = pauseOfError(speculateTransactionError);
  // CapeSwap sealed item protection: "trusted buyers only", or the unboxing video box
  const initiateRefusal = checkoutRefusalOf(initiateOrderError);
  const speculateRefusal = checkoutRefusalOf(speculateTransactionError);
  const refusalMessage = refusal =>
    // CapeSwap anti-scam layer 3: the same plain words for every match, nothing about why
    refusal.kind === 'review' ? (
      <FormattedMessage id="CapeSwapAntiScam.review.checkout" />
    ) : // Anti-scam layer 5: the one-time ID check
    refusal.kind === 'idCheck' ? (
      <IdCheck refusal={refusal} />
    ) : // Protection suite 4.2: a new seller has no room for another order right now
    refusal.kind === 'sellerCap' ? (
      <FormattedMessage id="CapeSwapProtection.sellerCap.checkout" />
    ) : refusal.kind === 'sealed' ? (
      <FormattedMessage id="CapeSwapSealed.checkout.ackMissing" />
    ) : refusal.hasLostClaim ? (
      <FormattedMessage id="CapeSwapSealed.trusted.checkoutLostClaim" />
    ) : (
      <FormattedMessage
        id="CapeSwapSealed.trusted.checkout"
        values={{ count: refusal.purchasesNeeded }}
      />
    );

  // We want to show one error at a time for the real transition
  if (listingNotFound) {
    listingNotFoundErrorMessage = <FormattedMessage id="CheckoutPage.listingNotFoundError" />;
  } else if (isBuyingClosedError(initiateOrderError)) {
    // CapeSwap launch switch: the server refused because buying closed after the page opened
    initiateOrderErrorMessage = <FormattedMessage id="HeroDrop.launchMode.checkoutError" />;
  } else if (fast && isSignedOutError(initiateOrderError)) {
    initiateOrderErrorTitle = 'HeroDrop.checkoutFast.problem.signedOut.title';
    initiateOrderErrorMessage = (
      <FormattedMessage
        id="HeroDrop.checkoutFast.problem.signedOut.text"
        values={{
          loginLink: (
            <NamedLink name="LoginPage">
              <FormattedMessage id="HeroDrop.checkoutFast.problem.signedOut.link" />
            </NamedLink>
          ),
        }}
      />
    );
  } else if (initiatePause) {
    initiateOrderErrorMessage = buyerPauseMessage(initiatePause);
  } else if (initiateRefusal) {
    initiateOrderErrorMessage = refusalMessage(initiateRefusal);
  } else if (isBlockedOrderError(initiateOrderError)) {
    // CapeSwap Block (22 features, 5): the seller blocked this buyer
    initiateOrderErrorMessage = <FormattedMessage id="HeroDrop.safety.blocked.checkout" />;
  } else if (isShipsToOrderError(initiateOrderError)) {
    initiateOrderErrorMessage = <FormattedMessage id="HeroDrop.shipsTo.checkout.error" />;
  } else if (isUsAddressOrderError(initiateOrderError)) {
    initiateOrderErrorMessage = <FormattedMessage id="HeroDrop.checkout.address.serverRefused" />;
  } else if (isBundleOrderError(initiateOrderError)) {
    initiateOrderErrorMessage = <FormattedMessage id="HeroDrop.bundle.checkout.error" />;
  } else if (isAmountTooLowError) {
    initiateOrderErrorMessage = <FormattedMessage id="CheckoutPage.initiateOrderAmountTooLow" />;
  } else if (isTransactionInitiateBookingTimeNotAvailableError(initiateOrderError)) {
    // If bookings are used, there could be error related to those
    initiateOrderErrorMessage = (
      <FormattedMessage id="CheckoutPage.bookingTimeNotAvailableMessage" />
    );
  } else if (isTransitionQuantityInfoMissingError(initiateOrderError)) {
    initiateOrderErrorMessage = (
      <FormattedMessage id="CheckoutPage.correctQuantityInformationMissing" />
    );
  } else if (isTransactionInitiateListingInsufficientStockError(initiateOrderError)) {
    // If stock management is used, there could be error related to that
    // User friction #31: say what happened and that nothing was charged
    initiateOrderErrorMessage = soldOut;
    initiateOrderErrorTitle = 'HeroDrop.checkoutFast.problem.sold.title';
  } else if (isPayinTotalChangedError(initiateOrderError)) {
    initiateOrderErrorMessage = <FormattedMessage id="HeroDrop.checkout.totalChanged" />;
  } else if (isKlarnaOrderError(initiateOrderError)) {
    initiateOrderErrorMessage = klarnaMessage;
  } else if (isChargeDisabledError) {
    // User friction #31 follow-up: the seller's Stripe account can't take payments. Plain words,
    // the same as when Stripe says so at Pay (StripePaymentForm).
    initiateOrderErrorMessage = <FormattedMessage id="HeroDrop.checkout.sellerCantTakePayments" />;
  } else if (klarna && stripeErrors && stripeErrors.length > 0) {
    // Klarna at checkout: Stripe could not prepare a Klarna payment for this seller. Plain
    // words and a way on, not Stripe's own note.
    initiateOrderErrorMessage = klarnaMessage;
  } else if (stripeErrors && stripeErrors.length > 0) {
    const noAccountMsg =
      'Your destination account needs to have at least one of the following capabilities enabled';
    if (stripeErrors.length === 1 && stripeErrors[0].indexOf(noAccountMsg) > -1) {
      initiateOrderErrorMessage = (
        <FormattedMessage id="CheckoutPage.destinationAccountNotCompleteStripeError" />
      );
    } else {
      // NOTE: Error messages from Stripes are not part of translations.
      // By default they are in English.
      const stripeErrorsAsString = stripeErrors.join(', ');
      initiateOrderErrorMessage = (
        <FormattedMessage
          id="CheckoutPage.initiateOrderStripeError"
          values={{ stripeErrors: stripeErrorsAsString }}
        />
      );
    }
  } else if (isTooManyRequestsError(initiateOrderError)) {
    // 429 Too Many Requests
    initiateOrderErrorMessage = <FormattedMessage id="CheckoutPage.tooManyRequestsError" />;
  } else if (isProviderCommissionBiggerThanMinPrice(initiateOrderError)) {
    speculateErrorMessage = (
      <FormattedMessage id="CheckoutPage.providerCommissionBiggerThanMinPrice" />
    );
  } else if (initiateOrderError && klarna) {
    // Klarna at checkout: the order could not be started with Klarna
    initiateOrderErrorMessage = klarnaMessage;
  } else if (initiateOrderError) {
    // Generic initiate order error
    // User friction #31: say that nothing was charged and what to do
    initiateOrderErrorMessage = (
      <FormattedMessage id="HeroDrop.checkout.initiateOrderError" values={{ listingLink }} />
    );
  }

  // We want to show one error at a time for speculateTransition
  if (isBuyingClosedError(speculateTransactionError)) {
    speculateErrorMessage = <FormattedMessage id="HeroDrop.launchMode.checkoutError" />;
  } else if (speculatePause) {
    speculateErrorMessage = buyerPauseMessage(speculatePause);
  } else if (speculateRefusal) {
    speculateErrorMessage = refusalMessage(speculateRefusal);
  } else if (isBlockedOrderError(speculateTransactionError)) {
    // CapeSwap Block (22 features, 5): the seller blocked this buyer
    speculateErrorMessage = <FormattedMessage id="HeroDrop.safety.blocked.checkout" />;
  } else if (isBundleOrderError(speculateTransactionError)) {
    speculateErrorMessage = <FormattedMessage id="HeroDrop.bundle.checkout.error" />;
  } else if (isTransactionInitiateMissingStripeAccountError(speculateTransactionError)) {
    speculateErrorMessage = (
      <FormattedMessage id="CheckoutPage.providerStripeAccountMissingError" />
    );
  } else if (isTransactionInitiateBookingTimeNotAvailableError(speculateTransactionError)) {
    speculateErrorMessage = <FormattedMessage id="CheckoutPage.bookingTimeNotAvailableMessage" />;
  } else if (isTransactionInitiateListingInsufficientStockError(speculateTransactionError)) {
    speculateErrorMessage = soldOut;
    speculateErrorTitle = 'HeroDrop.checkoutFast.problem.sold.title';
  } else if (isTransactionZeroPaymentError(speculateTransactionError)) {
    speculateErrorMessage = <FormattedMessage id="CheckoutPage.initiateOrderAmountTooLow" />;
  } else if (isTransitionQuantityInfoMissingError(speculateTransactionError)) {
    speculateErrorMessage = (
      <FormattedMessage id="CheckoutPage.correctQuantityInformationMissing" />
    );
  } else if (isProviderCommissionBiggerThanMinPrice(speculateTransactionError)) {
    speculateErrorMessage = (
      <FormattedMessage id="CheckoutPage.providerCommissionBiggerThanMinPrice" />
    );
  } else if (speculateTransactionError) {
    speculateErrorMessage = <FormattedMessage id="CheckoutPage.speculateFailedMessage" />;
  }

  // Add paragraph-container for the error message, if it exists
  const listingNotFoundErrorMessageParagraph = listingNotFoundErrorMessage ? (
    <p className={css.notFoundError}>{listingNotFoundErrorMessage}</p>
  ) : null;
  const initiateOrderErrorMessageParagraph =
    initiateOrderErrorMessage && fast && initiateOrderErrorTitle ? (
      problemBox(initiateOrderErrorTitle, initiateOrderErrorMessage)
    ) : initiateOrderErrorMessage ? (
      <p className={css.orderError} role="alert">
        {initiateOrderErrorMessage}
      </p>
    ) : null;
  const speculateErrorMessageParagraph =
    speculateErrorMessage && fast && speculateErrorTitle ? (
      problemBox(speculateErrorTitle, speculateErrorMessage)
    ) : speculateErrorMessage ? (
      <p className={css.orderError} role="alert">
        {speculateErrorMessage}
      </p>
    ) : null;
  const speculateTransactionErrorMessageParagraph =
    speculateTransactionError &&
    !speculatePause &&
    !speculateRefusal &&
    !isTransactionInitiateMissingStripeAccountError(speculateTransactionError) ? (
      <p className={css.speculateError}>
        <FormattedMessage id="CheckoutPage.speculateTransactionError" />
      </p>
    ) : null;

  // Stripe might throw error when retrieving payment intent
  const retrievePaymentIntentErrorMessageParagraph = retrievePaymentIntentError ? (
    <p className={css.orderError}>
      <FormattedMessage
        id="CheckoutPage.retrievingStripePaymentIntentFailed"
        values={{ listingLink }}
      />
    </p>
  ) : null;

  // Stripe related processes expire unpaid checkouts via the transaction process
  const paymentExpiredMessageParagraph =
    isPaymentExpired && fast ? (
      problemBox(
        'HeroDrop.checkoutFast.problem.expired.title',
        <FormattedMessage
          id="HeroDrop.checkoutFast.problem.expired.text"
          values={{ listingLink }}
        />
      )
    ) : isPaymentExpired ? (
      <p className={css.orderError}>
        <FormattedMessage id="CheckoutPage.paymentExpiredMessage" values={{ listingLink }} />
      </p>
    ) : null;

  return {
    listingNotFoundErrorMessage: listingNotFoundErrorMessageParagraph,
    initiateOrderErrorMessage: initiateOrderErrorMessageParagraph,
    paymentExpiredMessage: paymentExpiredMessageParagraph,
    retrievePaymentIntentErrorMessage: retrievePaymentIntentErrorMessageParagraph,
    speculateErrorMessage: speculateErrorMessageParagraph,
    speculateTransactionErrorMessage: speculateTransactionErrorMessageParagraph,
  };
};
