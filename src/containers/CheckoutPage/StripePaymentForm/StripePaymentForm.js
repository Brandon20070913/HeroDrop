/**
 * Note: This form is using card from Stripe Elements https://stripe.com/docs/stripe-js#elements
 * Card is not a Final Form field so it's not available trough Final Form.
 * It's also handled separately in handleSubmit function.
 *
 * HeroDrop: the card is asked with Stripe's three separate secure fields (card number, expiry
 * date, security code) instead of the one combined card box. See util/stripeCardFields.js.
 * Nothing about taking the payment is different: the card number field is handed on as "card".
 */
import React, { Component } from 'react';
import { Form as FinalForm } from 'react-final-form';
import arrayMutators from 'final-form-arrays';
import classNames from 'classnames';

import { FormattedMessage, injectIntl } from '../../../util/reactIntl';
import { propTypes } from '../../../util/types';
import { ensurePaymentMethodCard } from '../../../util/data';
import { isStripeChargeDisabledMessage } from '../../../util/errors';
import { getPropsForCustomTransactionFieldInputs } from '../../../util/fieldHelpers';
import { STRIPE_JS_LOADED_EVENT } from '../../../util/includeScripts';
import { createCardFields, noCardErrors, CARD_FIELD_KEYS } from '../../../util/stripeCardFields';
import { PAYMENT_METHOD_CARD, PAYMENT_METHOD_KLARNA } from '../../../transactions/paymentMethods';
import {
  isDownloadProcess,
  isBookingProcess,
  getProcess,
  isStripePushPaymentMethod,
} from '../../../transactions/transaction';

import {
  ArrivalEstimate,
  Heading,
  Form,
  PrimaryButton,
  FieldCheckbox,
  FieldTextInput,
  IconSpinner,
  PaymentMethodPicker,
  StripeCardFields,
  StripePaymentAddress,
  CustomExtendedDataField,
  MissingFieldsNote,
} from '../../../components';

import ShippingDetails from '../ShippingDetails/ShippingDetails';
// CapeSwap faster checkout (CHECKOUT_FAST): the address picker around the same fields
import CheckoutAddress, { LockedAddress } from '../ShippingDetails/CheckoutAddress';
// Klarna at checkout (CHECKOUT_KLARNA): "Card" or "Klarna", above the card form
import KlarnaChoice from './KlarnaChoice';
import { klarnaShipsTo } from '../../../util/capeswapKlarna';
import { errorFieldNames } from '../../../components/MissingFieldsNote/MissingFieldsNote';
// CapeSwap Local pickup (22 features, 9)
import { PickupCheckoutNote } from '../../../components/CapeSwapPickup/PickupNotes';
// CapeSwap Apple Pay and Google Pay (CHECKOUT_WALLETS)
import configBuying from '../../../config/configCapeSwapBuying';
import {
  completeOnce,
  walletBlockOf,
  walletOf,
  walletTotalOf,
} from '../../../util/capeswapWalletsCore';
import { readWalletSeen, rememberWalletSeen } from '../../../util/capeswapWallets';
// Page moves happen at once for a buyer whose device is set to reduce motion
import { scrollBehaviorNow } from '../../../util/capeswapMotion';
// ... and the same button on Stripe's Express Checkout Element (CHECKOUT_WALLETS_EXPRESS)
import { expressEventOf } from '../../../util/capeswapWalletsExpressCore';
import { createExpressButton } from '../../../util/capeswapWalletsExpress';

import css from './StripePaymentForm.module.css';

/**
 * Resolve translated label (and optional hint) for a checkout payment method option.
 * Message keys follow StripePaymentForm.paymentMethod.{methodId}[.hint].
 * Catalog / availability live in paymentMethods.js.
 *
 * Card is special: PaymentMethodPicker owns saved/new-card UI and its own copy, so
 * card is filtered out of additionalPaymentOptions and has no StripePaymentForm.paymentMethod.card key.
 *
 * @param {Object} intl - react-intl object
 * @param {{ value: string }} option - checkout payment method option
 * @returns {{ value: string, label: string, hint?: string }}
 */
const withPaymentMethodMessages = (intl, option) => {
  const methodId = option.value;
  const labelId = `StripePaymentForm.paymentMethod.${methodId}`;
  const hintId = `StripePaymentForm.paymentMethod.${methodId}.hint`;
  const label = Object.prototype.hasOwnProperty.call(intl.messages, labelId)
    ? intl.formatMessage({ id: labelId })
    : methodId;
  const hint = Object.prototype.hasOwnProperty.call(intl.messages, hintId)
    ? intl.formatMessage({ id: hintId })
    : undefined;
  return hint ? { value: methodId, label, hint } : { value: methodId, label };
};

// Push payments (redirect): an example how to check if the process supports push payments.
// Ensure that the process supports the given payment method.
const isStripePushPaymentForProcess = (
  processName,
  checkoutPaymentMethod = PAYMENT_METHOD_CARD
) => {
  if (!processName) {
    return false;
  }
  return isStripePushPaymentMethod(getProcess(processName), checkoutPaymentMethod);
};

/**
 * Translate a Stripe API error object.
 *
 * To keep up with possible keys from the Stripe API, see:
 *
 * https://stripe.com/docs/api#errors
 *
 * Note that at least at moment, the above link doesn't list all the
 * error codes that the API returns.
 *
 * @param {Object} intl - react-intl object from injectIntl
 * @param {Object} stripeError - error object from Stripe API
 *
 * @return {String} translation message for the specific Stripe error,
 * or the given error message (not translated) if the specific error
 * type/code is not defined in the translations
 *
 */
const stripeErrorTranslation = (intl, stripeError) => {
  const { message, code, type } = stripeError;

  if (!code || !type) {
    // Not a proper Stripe error object
    return intl.formatMessage({ id: 'StripePaymentForm.genericError' });
  }

  const translationId =
    type === 'validation_error'
      ? `StripePaymentForm.stripe.validation_error.${code}`
      : `StripePaymentForm.stripe.${type}`;

  return intl.formatMessage({
    id: translationId,
    defaultMessage: message,
  });
};

// HeroDrop: the "Credit card" part. The cardholder name comes first, then Stripe's three secure
// fields (the look of their text is set in util/stripeCardFields.js), then the secure line.
const OneTimePaymentWithCardElement = props => {
  const {
    formId,
    handleStripeElementRef,
    cardErrors,
    cardholderNameField,
    label,
    intl,
    marketplaceName,
  } = props;
  const labelText =
    label || intl.formatMessage({ id: 'StripePaymentForm.saveAfterOnetimePayment' });
  return (
    <React.Fragment>
      <StripeCardFields
        formId={formId}
        fieldsRef={handleStripeElementRef}
        errors={cardErrors}
        nameField={cardholderNameField}
      />
      <div className={css.saveForLaterUse}>
        <FieldCheckbox
          className={css.saveForLaterUseCheckbox}
          textClassName={css.saveForLaterUseLabel}
          id="saveAfterOnetimePayment"
          name="saveAfterOnetimePayment"
          label={labelText}
          value="saveAfterOnetimePayment"
          useSuccessColor
        />
        <span className={css.saveForLaterUseLegalInfo}>
          {/* Fix round 3: US spelling ("authorize"). A new key: Console's text wins over en.json */}
          <FormattedMessage id="HeroDrop.payment.cardAuthorization" values={{ marketplaceName }} />
        </span>
      </div>
    </React.Fragment>
  );
};

const CARD_MENU_VALUES = ['defaultCard', 'replaceCard', 'onetimeCardPayment'];

/**
 * Checkout wrapper around PaymentMethodPicker: maps catalog method (card/ideal/…)
 * to card UX mode (defaultCard/replaceCard/onetimeCardPayment), and shows the
 * Card Element or push-method hint as needed.
 */
const PaymentMethodSelector = props => {
  const {
    formId,
    changeCardPaymentMode,
    defaultPaymentMethod,
    handleStripeElementRef,
    cardErrors,
    cardholderNameField,
    cardPaymentMode,
    intl,
    marketplaceName,
    checkoutPaymentOptions = [],
    checkoutPaymentMethod = PAYMENT_METHOD_CARD,
    onCheckoutPaymentMethodChange,
    paymentMethodHint,
  } = props;

  const hasDefaultPaymentMethod = !!defaultPaymentMethod?.id;
  const usesCardPayment = checkoutPaymentMethod === PAYMENT_METHOD_CARD;
  // Push payments (redirect): an example how to include push payment options.
  const additionalPaymentOptions = checkoutPaymentOptions.filter(
    option => option.value !== PAYMENT_METHOD_CARD
  );

  const handlePaymentMethodChange = value => {
    if (CARD_MENU_VALUES.includes(value)) {
      if (onCheckoutPaymentMethodChange) {
        onCheckoutPaymentMethodChange(PAYMENT_METHOD_CARD);
      }
      changeCardPaymentMode(value);
      return;
    }

    if (onCheckoutPaymentMethodChange) {
      onCheckoutPaymentMethodChange(value);
    }
    changeCardPaymentMode('onetimeCardPayment');
  };

  const selectedValue = (() => {
    if (!usesCardPayment) {
      return checkoutPaymentMethod;
    }
    if (!hasDefaultPaymentMethod) {
      return 'onetimeCardPayment';
    }
    if (cardPaymentMode === 'replaceCard') {
      return 'replaceCard';
    }
    return 'defaultCard';
  })();

  const showCardElement =
    usesCardPayment &&
    (cardPaymentMode === 'replaceCard' ||
      cardPaymentMode === 'onetimeCardPayment' ||
      !hasDefaultPaymentMethod);

  const last4Digits = defaultPaymentMethod?.attributes?.card?.last4Digits;
  const labelText = last4Digits
    ? intl.formatMessage({ id: 'StripePaymentForm.replaceAfterOnetimePayment' }, { last4Digits })
    : undefined;

  return (
    <React.Fragment>
      <Heading as="h3" rootClassName={css.heading}>
        <FormattedMessage id="StripePaymentForm.payWithHeading" />
      </Heading>
      <div className={css.paymentMethodSelector}>
        <PaymentMethodPicker
          card={hasDefaultPaymentMethod ? defaultPaymentMethod.attributes.card : null}
          onChange={handlePaymentMethodChange}
          additionalPaymentOptions={additionalPaymentOptions}
          selectedValue={selectedValue}
        />
        {paymentMethodHint ? <p className={css.paymentMethodHint}>{paymentMethodHint}</p> : null}
      </div>
      {showCardElement ? (
        <OneTimePaymentWithCardElement
          formId={formId}
          handleStripeElementRef={handleStripeElementRef}
          cardErrors={cardErrors}
          cardholderNameField={cardholderNameField}
          label={labelText}
          intl={intl}
          marketplaceName={marketplaceName}
        />
      ) : null}
    </React.Fragment>
  );
};

const getCardPaymentMode = (cardPaymentMode, hasDefaultPaymentMethod) => {
  return cardPaymentMode == null && hasDefaultPaymentMethod
    ? 'defaultCard'
    : cardPaymentMode == null
    ? 'onetimeCardPayment'
    : cardPaymentMode;
};

// Should we show onetime payment fields and does StripeElements card need attention.
// Card-only — callers handle push methods separately (no card element).
const checkOnetimePaymentFields = (
  cardValueValid,
  cardPaymentMode,
  hasDefaultPaymentMethod,
  hasHandledCardPayment
) => {
  const useDefaultPaymentMethod = cardPaymentMode === 'defaultCard' && hasDefaultPaymentMethod;
  // Billing details are known if we have already handled card payment or existing default payment method is used.
  const billingDetailsKnown = hasHandledCardPayment || useDefaultPaymentMethod;

  // If onetime payment is used, check that the StripeElements card has valid value.
  const oneTimePaymentModes = ['onetimeCardPayment', 'replaceCard'];
  const useOnetimePaymentMode = oneTimePaymentModes.includes(cardPaymentMode);
  const onetimePaymentNeedsAttention =
    !billingDetailsKnown && !(useOnetimePaymentMode && cardValueValid);

  return {
    onetimePaymentNeedsAttention,
    showOnetimePaymentFields: useOnetimePaymentMode,
  };
};

const LocationOrShippingDetails = props => {
  const {
    askShippingDetails,
    showPickUpLocation,
    showLocation,
    listingLocation,
    formApi,
    locale,
    isFuzzyLocation,
    intl,
    fieldId,
    shipsTo,
    country,
    pickupArea,
    fast,
    registerPayGuard,
    disabled,
  } = props;

  const locationDetails = listingLocation?.building
    ? `${listingLocation.building}, ${listingLocation.address}`
    : listingLocation?.address
    ? listingLocation.address
    : intl.formatMessage({ id: 'StripePaymentForm.locationUnknown' });

  return fast?.lockedAddress && !askShippingDetails ? (
    // CapeSwap faster checkout: the order was already started (for example the card was
    // declined). Its address can only be read. (While the review screen is paying, the review
    // screen itself shows the address.)
    fast.reviewMode ? null : (
      <LockedAddress address={fast.lockedAddress} />
    )
  ) : askShippingDetails && fast ? (
    // CapeSwap faster checkout: saved addresses, "Use a different address", "Save this address"
    <CheckoutAddress
      intl={intl}
      formApi={formApi}
      locale={locale}
      fieldId={fieldId}
      shipsTo={shipsTo}
      country={country}
      fast={fast}
      registerPayGuard={registerPayGuard}
      disabled={disabled}
    />
  ) : askShippingDetails ? (
    // fieldId gives the fields real ids in place of "undefined.recipientName" (fix #50)
    <ShippingDetails
      intl={intl}
      formApi={formApi}
      locale={locale}
      fieldId={fieldId}
      shipsTo={shipsTo}
      country={country}
    />
  ) : showPickUpLocation ? (
    // CapeSwap Local pickup (22 features, 9): the pickup address is only shown after the
    // order is paid. While the feature is off, the template's own box shows.
    <PickupCheckoutNote area={pickupArea}>
      <div className={css.locationWrapper}>
        <Heading as="h3" rootClassName={css.heading}>
          <FormattedMessage id="StripePaymentForm.pickupDetailsTitle" />
        </Heading>
        <p className={css.locationDetails}>{locationDetails}</p>
      </div>
    </PickupCheckoutNote>
  ) : showLocation && !isFuzzyLocation ? (
    <div className={css.locationWrapper}>
      <Heading as="h3" rootClassName={css.heading}>
        <FormattedMessage id="StripePaymentForm.locationDetailsTitle" />
      </Heading>
      <p className={css.locationDetails}>{locationDetails}</p>
    </div>
  ) : null;
};

// CapeSwap faster checkout: none of the three card fields is filled in yet
const noCardFilled = () => ({ number: false, expiry: false, cvc: false });

// CapeSwap faster checkout: a few words above the reason a payment failed
const paymentErrorTitleId = (error, isAuthenticationFailure, isSellerChargeDisabled) => {
  if (isAuthenticationFailure) {
    return 'HeroDrop.checkoutFast.problem.bankCheck.title';
  }
  if (isSellerChargeDisabled) {
    return 'HeroDrop.checkoutFast.problem.seller.title';
  }
  if (error?.type === 'card_error') {
    return error.code === 'expired_card'
      ? 'HeroDrop.checkoutFast.problem.expiredCard.title'
      : ['incorrect_cvc', 'invalid_cvc'].includes(error.code)
      ? 'HeroDrop.checkoutFast.problem.securityCode.title'
      : error.code === 'processing_error'
      ? 'HeroDrop.checkoutFast.problem.payment.title'
      : 'HeroDrop.checkoutFast.problem.declined.title';
  }
  return error
    ? 'HeroDrop.checkoutFast.problem.payment.title'
    : 'HeroDrop.checkoutFast.problem.confirm.title';
};

const initialState = {
  // HeroDrop: the message under each of the three card fields, or null
  cardErrors: noCardErrors(),
  cardValueValid: false,
  // CapeSwap faster checkout: which card fields are filled in, and whether "Enter your card
  // number" and the like are showing (after a Pay press with the card missing)
  cardFilled: noCardFilled(),
  cardNeededShown: false,
  // Card UX mode: 'onetimeCardPayment', 'defaultCard', or 'replaceCard'
  // Check PaymentMethodPicker component for more information
  cardPaymentMode: null,
  // CapeSwap Apple Pay and Google Pay (only used while CHECKOUT_WALLETS is on): Stripe was asked
  // whether this browser has a wallet (prChecked), it has one (prCanMakePayment), which one
  // ('applePay' or 'googlePay'), and which one this browser had at its last checkout.
  // walletBlock: what a tap on the button found missing ('address' or 'fields'), until it is
  // filled in.
  // walletNudge (CHECKOUT_WALLETS_EXPRESS only): "Now tap Apple Pay to pay." shows, after
  // "Buy anyway" on the budget note.
  // walletWaitOver: Stripe took too long to say whether this browser has a wallet, so the
  // place that was kept free for the button has been given back.
  prChecked: false,
  prCanMakePayment: false,
  prWallet: null,
  walletSeen: null,
  walletWaitOver: false,
  walletBlock: null,
  walletNudge: false,
};

/**
 * Payment form that asks for credit card info using Stripe Elements.
 *
 * When the card is valid and the user submits the form, a request is
 * sent to the Stripe API to handle payment. `stripe.confirmCardPayment`
 * may ask more details from cardholder if 3D security steps are needed.
 *
 * See: https://stripe.com/docs/payments/payment-intents
 *      https://stripe.com/docs/elements
 *
 * @component
 * @param {Object} props
 * @param {string} props.className - The class name for the payment form
 * @param {string} props.rootClassName - The root class that overrides the default class for the payment form
 * @param {boolean} props.inProgress - Whether the form is in progress
 * @param {boolean} props.loadingData - Whether the data is loading
 * @param {propTypes.error} props.initiateOrderError - The error that occurs when initiating the order
 * @param {propTypes.error} props.confirmCardPaymentError - The error that occurs when confirming the card payment
 * @param {propTypes.error} props.confirmPaymentError - The error that occurs when confirming the payment
 * @param {string} props.formId - The form ID
 * @param {Function} props.onSubmit - The function to call when the form is submitted
 * @param {string} props.authorDisplayName - The author display name
 * @param {boolean} props.showInitialMessageInput - Whether to show the initial message input
 * @param {string} props.stripePublishableKey - The Stripe publishable key
 * @param {Function} props.onStripeInitialized - The function to call when Stripe is initialized
 * @param {boolean} props.hasHandledCardPayment - Whether the card payment has been handled
 * @param {Object} props.defaultPaymentMethod - The default payment method
 * @param {boolean} props.askShippingDetails - Whether to ask for shipping details
 * @param {number?} props.arrivalShipDays - CapeSwap: the seller's business days to ship, for the arrival estimate
 * @param {string?} props.shipsTo - CapeSwap: where the listing ships ('us-only', 'us-canada', 'worldwide'); null while the feature is off
 * @param {string?} props.arrivalShipAfter - CapeSwap: the buyer's "Ship after" day (YYYY-MM-DD)
 * @param {boolean} props.showPickUpLocation - Whether to show the pickup location
 * @param {boolean} props.showLocation - Whether to show the location address
 * @param {string} props.totalPrice - The total price
 * @param {string} props.locale - The locale
 * @param {Object} props.listingLocation - The listing location
 * @param {Object} props.listingLocation.building - The building
 * @param {Object} props.listingLocation.address - The address
 * @param {string} props.processName - The transaction process name
 * @param {boolean} props.isFuzzyLocation - Whether the location is fuzzy
 * @param {Object} props.intl - The intl object
 */
class StripePaymentForm extends Component {
  constructor(props) {
    super(props);
    this.state = initialState;
    this.updateBillingDetailsToMatchShippingAddress = this.updateBillingDetailsToMatchShippingAddress.bind(
      this
    );
    this.handleCardValueChange = this.handleCardValueChange.bind(this);
    this.handleSubmit = this.handleSubmit.bind(this);
    this.paymentForm = this.paymentForm.bind(this);
    this.initializeStripeElement = this.initializeStripeElement.bind(this);
    this.removeStripeElement = this.removeStripeElement.bind(this);
    this.handleStripeElementRef = this.handleStripeElementRef.bind(this);
    this.changeCardPaymentMode = this.changeCardPaymentMode.bind(this);
    this.handleStripeJsLoadedEvent = this.handleStripeJsLoadedEvent.bind(this);
    // CapeSwap faster checkout (only used while CHECKOUT_FAST is on)
    this.registerPayGuard = this.registerPayGuard.bind(this);
    this.setFormElement = this.setFormElement.bind(this);
    this.payGuard = null;
    this.formEl = null;
    this.paySectionEl = null;
    this.errorEl = null;
    this.finalFormAPI = null;
    this.cardContainer = null;
    // CapeSwap Apple Pay and Google Pay (only used while CHECKOUT_WALLETS is on): Stripe's
    // payment request, its button, the place the button is drawn in, and the total the wallet
    // was last given
    this.initializePRButton = this.initializePRButton.bind(this);
    this.handlePRButtonRef = this.handlePRButtonRef.bind(this);
    this.handlePRButtonClick = this.handlePRButtonClick.bind(this);
    this.handlePRBPaymentMethod = this.handlePRBPaymentMethod.bind(this);
    this.handlePRCancel = this.handlePRCancel.bind(this);
    this.openWallet = this.openWallet.bind(this);
    this.showWalletBlock = this.showWalletBlock.bind(this);
    this.clearWalletBlock = this.clearWalletBlock.bind(this);
    this.walletBlockOff = null;
    this.pr = null;
    this.prButton = null;
    this.prButtonMounted = false;
    this.prContainer = null;
    this.prAmount = null;
    this.prCurrency = null;
    this.prSheetOpen = false;
    this.prUsed = false;
    this.prFailed = false;
    // The same button on Stripe's Express Checkout Element (only used while
    // CHECKOUT_WALLETS_EXPRESS is on too): the button and the place it is drawn in
    this.initializeExpressButton = this.initializeExpressButton.bind(this);
    this.handleExpressRef = this.handleExpressRef.bind(this);
    // How long the button's place is kept free while Stripe is asked
    this.handleWalletPlaceRef = this.handleWalletPlaceRef.bind(this);
    this.walletWaitTimer = null;
    this.handleExpressWallets = this.handleExpressWallets.bind(this);
    this.handleExpressPress = this.handleExpressPress.bind(this);
    this.handleExpressConfirm = this.handleExpressConfirm.bind(this);
    this.handleExpressCancel = this.handleExpressCancel.bind(this);
    this.express = null;
    this.expressMounted = false;
    this.expressContainer = null;
    this.expressFailed = false;
    // From the buyer's approval in the wallet until that payment has ended
    this.expressPaying = false;
    // HeroDrop: Stripe's three card fields, and the one of them that is handed on as "card"
    this.cardFields = null;
    this.card = null;
  }

  handleStripeJsLoadedEvent() {
    if (this.stripe || typeof window === 'undefined' || !window.Stripe) {
      return;
    }
    const publishableKey = this.props.stripePublishableKey;
    if (!publishableKey) {
      return;
    }

    window.removeEventListener(STRIPE_JS_LOADED_EVENT, this.handleStripeJsLoadedEvent);

    const {
      onStripeInitialized,
      hasHandledCardPayment,
      defaultPaymentMethod,
      loadingData,
      checkoutPaymentMethod,
    } = this.props;
    this.stripe = window.Stripe(publishableKey);
    onStripeInitialized(this.stripe);

    if (
      !(hasHandledCardPayment || defaultPaymentMethod || loadingData) &&
      checkoutPaymentMethod === PAYMENT_METHOD_CARD
    ) {
      this.initializeStripeElement();
    }

    // CapeSwap Apple Pay and Google Pay (it does nothing while CHECKOUT_WALLETS is off). Only
    // one of the two makes a button: the second one while CHECKOUT_WALLETS_EXPRESS is on too.
    this.initializePRButton();
    this.initializeExpressButton();
  }

  componentDidMount() {
    const publishableKey = this.props.stripePublishableKey;
    if (!publishableKey) {
      return;
    }

    // CapeSwap Apple Pay and Google Pay
    const { wallets } = this.props;
    if (wallets) {
      this.setState({ walletSeen: readWalletSeen() });
      if (wallets.registerOpen) {
        wallets.registerOpen(this.openWallet);
      }
    }

    window.addEventListener(STRIPE_JS_LOADED_EVENT, this.handleStripeJsLoadedEvent);
    this.handleStripeJsLoadedEvent();
  }

  componentDidUpdate(prevProps) {
    const {
      checkoutPaymentMethod,
      hasHandledCardPayment,
      defaultPaymentMethod,
      loadingData,
    } = this.props;

    const prevUsedCardPayment = prevProps.checkoutPaymentMethod === PAYMENT_METHOD_CARD;
    const usesCardPayment = checkoutPaymentMethod === PAYMENT_METHOD_CARD;
    if (!prevUsedCardPayment && usesCardPayment) {
      if (
        !(hasHandledCardPayment || defaultPaymentMethod || loadingData) &&
        !this.card &&
        this.cardContainer
      ) {
        this.initializeStripeElement();
      }
    }

    if (prevUsedCardPayment && !usesCardPayment && this.card) {
      this.removeStripeElement();
      this.setState({
        cardValueValid: false,
        cardErrors: noCardErrors(),
        cardFilled: noCardFilled(),
        cardNeededShown: false,
      });
    }

    // CapeSwap faster checkout
    const { fast, confirmCardPaymentError, confirmPaymentError } = this.props;
    if (fast) {
      // A payment that failed is brought into view: the Pay button may be far from the message
      const error = confirmCardPaymentError || confirmPaymentError;
      const prevError = prevProps.confirmCardPaymentError || prevProps.confirmPaymentError;
      // (also once the review screen has opened up after a saved card failed: the card part
      // that appears pushes the message down the page)
      const leftReview = !!prevProps.fast?.reviewMode && !fast.reviewMode;
      if (
        error &&
        (error !== prevError || leftReview) &&
        this.errorEl &&
        this.errorEl.scrollIntoView
      ) {
        this.errorEl.scrollIntoView({ block: 'center', behavior: scrollBehaviorNow() });
      }
      // "Change" next to the card on the review screen: go to the card part
      if (fast.cardSignal !== prevProps.fast?.cardSignal && this.paySectionEl) {
        if (this.paySectionEl.scrollIntoView) {
          this.paySectionEl.scrollIntoView({ block: 'start', behavior: scrollBehaviorNow() });
        }
        this.paySectionEl.focus({ preventScroll: true });
      }
    }

    // CapeSwap Apple Pay and Google Pay
    if (this.props.wallets) {
      if (this.props.wallets.express) {
        // Stripe's Express Checkout Element: the same two steps
        if (!this.express) {
          this.initializeExpressButton();
        } else {
          this.syncExpressTotal();
        }
      } else if (!this.pr) {
        // The order total or the seller's account has arrived
        this.initializePRButton();
      } else {
        // Keep the wallet's total in step with the order total
        this.syncPRTotal();
      }
      // A wallet payment that failed is brought into view: the wallet button is far above the
      // message. (The faster checkout does this by itself, above.)
      const error = confirmCardPaymentError || confirmPaymentError;
      const prevError = prevProps.confirmCardPaymentError || prevProps.confirmPaymentError;
      if (!fast && this.prUsed && error && error !== prevError && this.errorEl?.scrollIntoView) {
        this.errorEl.scrollIntoView({ block: 'center', behavior: scrollBehaviorNow() });
      }
    }
  }

  componentWillUnmount() {
    window.removeEventListener(STRIPE_JS_LOADED_EVENT, this.handleStripeJsLoadedEvent);
    this.removeStripeElement();
    this.removePRButton();
    this.removeExpressButton();
    this.clearWalletBlock({ gone: true });
    this.clearWalletWait();
  }

  // ================ CapeSwap Apple Pay and Google Pay (Build 2) ================ //
  // Stripe's Payment Request Button, as in Sharetribe's guide:
  // https://www.sharetribe.com/docs/how-to/payments/payment-request-button/
  // None of it runs while CHECKOUT_WALLETS is off: the page then passes no "wallets" and no
  // seller account.

  initializePRButton() {
    const {
      payinTotal,
      stripeCountry,
      providerStripeAccountId,
      marketplaceName,
      wallets,
    } = this.props;
    const total = walletTotalOf(payinTotal, marketplaceName);
    if (
      !wallets ||
      // (with CHECKOUT_WALLETS_EXPRESS on, Stripe's other element draws the button)
      wallets.express ||
      !total ||
      !this.stripe ||
      this.pr ||
      this.prFailed ||
      !providerStripeAccountId
    ) {
      return;
    }

    let pr;
    try {
      pr = this.stripe.paymentRequest({
        country: stripeCountry,
        currency: total.currency,
        total: total.total,
        requestPayerEmail: true,
        // The payment is made on behalf of the seller: the same account Sharetribe puts on it
        onBehalfOf: providerStripeAccountId,
        // Only Apple Pay and Google Pay. No Link, no cards saved in the browser.
        disableWallets: configBuying.wallets.disableWallets,
      });
    } catch (e) {
      // Stripe would not make a wallet payment of this order (a currency or a country it has
      // no wallet for). The card form is not touched by that: there is just no wallet button.
      this.prFailed = true;
      this.setState({ prChecked: true });
      return;
    }
    this.pr = pr;
    this.prAmount = total.total.amount;
    this.prCurrency = total.currency;

    pr.canMakePayment()
      .then(result => {
        if (this.pr !== pr) {
          // The form is gone
          return;
        }
        let wallet = walletOf(result);
        if (wallet) {
          try {
            const elements = this.stripe.elements();
            const prButton = elements.create('paymentRequestButton', {
              paymentRequest: pr,
              style: {
                paymentRequestButton: { height: `${configBuying.wallets.buttonHeight}px` },
              },
            });
            // Stripe opens the wallet's sheet after this, unless the click is stopped
            prButton.on('click', this.handlePRButtonClick);
            this.prButton = prButton;
          } catch (e) {
            // No button could be made: the card form goes on as always
            wallet = null;
          }
        }
        rememberWalletSeen(wallet);
        this.setState({ prChecked: true, prCanMakePayment: !!wallet, prWallet: wallet }, () =>
          this.mountPRButton()
        );
      })
      .catch(() => {
        if (this.pr === pr) {
          this.setState({ prChecked: true });
        }
      });

    pr.on('paymentmethod', this.handlePRBPaymentMethod);
    pr.on('cancel', this.handlePRCancel);
  }

  mountPRButton() {
    if (this.prButton && this.prContainer && !this.prButtonMounted) {
      try {
        this.prButton.mount(this.prContainer);
        this.prButtonMounted = true;
      } catch (e) {
        // Stripe could not draw its button here: the card form goes on as always
      }
    }
  }

  // The button's place is on the page from the start, before any shipping address. (It goes
  // away with the payment part, on the faster checkout's short review screen.)
  handlePRButtonRef(el) {
    if (!el && this.prButton && this.prButtonMounted) {
      try {
        this.prButton.unmount();
      } catch (e) {
        // Stripe.js is already gone
      }
      this.prButtonMounted = false;
    }
    this.prContainer = el;
    if (el) {
      if (this.stripe && !this.pr) {
        this.initializePRButton();
      }
      this.mountPRButton();
    }
  }

  removePRButton() {
    try {
      if (this.prButton && this.prButtonMounted) {
        this.prButton.unmount();
      }
      if (this.pr) {
        this.pr.off('paymentmethod', this.handlePRBPaymentMethod);
        this.pr.off('cancel', this.handlePRCancel);
      }
    } catch (e) {
      // Stripe.js is already gone: nothing to tidy up
    }
    this.pr = null;
    this.prButton = null;
    this.prButtonMounted = false;
  }

  // The button's place is kept free while Stripe is asked whether this browser has a wallet.
  // That wait has an end: counted from when the place is on the page, so that a buyer whose
  // connection or browser never lets Stripe answer is not left with a heading and a gap.
  // (A button that arrives after that still shows.)
  handleWalletPlaceRef(el) {
    if (!el) {
      this.clearWalletWait();
      return;
    }
    if (this.walletWaitTimer || this.state.prChecked || this.state.walletWaitOver) {
      return;
    }
    this.walletWaitTimer = window.setTimeout(() => {
      this.walletWaitTimer = null;
      if (!this.state.prChecked) {
        this.setState({ walletWaitOver: true });
      }
    }, configBuying.wallets.placeWaitMs);
  }

  clearWalletWait() {
    if (this.walletWaitTimer) {
      window.clearTimeout(this.walletWaitTimer);
      this.walletWaitTimer = null;
    }
  }

  // Keep the total in the wallet's sheet the same as the order total on the page. Stripe takes
  // a new total only while its sheet is closed.
  syncPRTotal() {
    const { payinTotal, marketplaceName } = this.props;
    const total = walletTotalOf(payinTotal, marketplaceName);
    if (!this.pr || !total || this.prSheetOpen) {
      return;
    }
    if (total.total.amount === this.prAmount && total.currency === this.prCurrency) {
      return;
    }
    try {
      this.pr.update({ currency: total.currency, total: total.total });
      this.prAmount = total.total.amount;
      this.prCurrency = total.currency;
    } catch (e) {
      // Stripe refused: the press on the button checks the total again and stays closed
    }
  }

  // What the order still needs before the wallet may open. It reads what the form already
  // knows: the same field checks a press on Pay runs. Nothing is asked of a server here.
  walletBlockNow(formState) {
    const state = formState || (this.finalFormAPI ? this.finalFormAPI.getState() : {});
    return walletBlockOf({
      values: state.values,
      errors: state.errors,
      askShippingDetails: this.props.askShippingDetails,
    });
  }

  // A tap on the wallet button with something still missing: say so under the button, show
  // each missing field its own message, and go to the first one. The message goes away by
  // itself once nothing is missing.
  showWalletBlock(block) {
    const formApi = this.finalFormAPI;
    const missing = name => block.fields.includes(name.split(/[.[]/)[0]);
    if (formApi) {
      // A field shows its message once the form counts it as visited
      const names = errorFieldNames(formApi.getState().errors).filter(missing);
      formApi.batch(() =>
        [...new Set([...block.fields, ...names])].forEach(name => formApi.blur(name))
      );
      if (!this.walletBlockOff) {
        this.walletBlockOff = formApi.subscribe(
          state => {
            if (!this.walletBlockNow(state)) {
              this.clearWalletBlock();
            }
          },
          { values: true, errors: true }
        );
      }
    }
    this.setState({ walletBlock: block.reason });
    if (!this.focusFirstError(missing) && this.formEl && this.formEl.scrollIntoView) {
      // No field to put the cursor in: the address part is the first thing in the form
      this.formEl.scrollIntoView({ block: 'start', behavior: scrollBehaviorNow() });
    }
  }

  clearWalletBlock({ gone = false } = {}) {
    if (this.walletBlockOff) {
      this.walletBlockOff();
      this.walletBlockOff = null;
    }
    if (!gone && this.state.walletBlock) {
      this.setState({ walletBlock: null });
    }
  }

  // A press on the wallet button. The sheet opens only when the order is ready to be paid: the
  // same checks a press on Pay goes through, before any wallet is shown. Stripe opens the sheet
  // unless the press is stopped right here, so everything below is decided at once, from what
  // the page already has.
  handlePRButtonClick(event) {
    const { inProgress, payinTotal, marketplaceName, fast, wallets } = this.props;
    if (inProgress || this.prSheetOpen) {
      event.preventDefault();
      return;
    }
    // The shipping address first (and anything else the order cannot do without)
    const block = this.walletBlockNow();
    if (block) {
      event.preventDefault();
      this.showWalletBlock(block);
      return;
    }
    const total = walletTotalOf(payinTotal, marketplaceName);
    this.syncPRTotal();
    const staysClosed =
      !total ||
      total.total.amount !== this.prAmount ||
      total.currency !== this.prCurrency ||
      // CapeSwap faster checkout: "Did you mean this address?" is answered before paying
      !!(fast && this.payGuard && this.payGuard()) ||
      // The page's own checks (a gift message to fix, the budget note)
      !!(wallets?.beforeOpen && !wallets.beforeOpen());
    if (staysClosed) {
      event.preventDefault();
      return;
    }
    this.prSheetOpen = true;
  }

  // "Buy anyway" on the budget note opens the sheet the buyer had asked for
  openWallet() {
    const { inProgress, payinTotal, marketplaceName } = this.props;
    if (this.props.wallets?.express) {
      // Stripe's Express Checkout Element opens a wallet only on the buyer's own tap
      this.pointAtWallet();
      return;
    }
    if (!this.pr || !this.state.prCanMakePayment || this.prSheetOpen || inProgress) {
      return;
    }
    // The address was complete when the note came up. It still has to be.
    const block = this.walletBlockNow();
    if (block) {
      this.showWalletBlock(block);
      return;
    }
    this.syncPRTotal();
    // The sheet never opens with a total that is not the page's
    const total = walletTotalOf(payinTotal, marketplaceName);
    if (!total || total.total.amount !== this.prAmount || total.currency !== this.prCurrency) {
      return;
    }
    try {
      this.pr.show();
      this.prSheetOpen = true;
    } catch (e) {
      // The browser did not allow it: the buyer presses the wallet button again
    }
  }

  handlePRCancel() {
    this.prSheetOpen = false;
    this.syncPRTotal();
  }

  // The buyer approved the payment in the wallet's sheet
  handlePRBPaymentMethod(ev) {
    const formValues = this.finalFormAPI ? this.finalFormAPI.getState().values : {};
    const { onPRBPaymentMethod } = this.props;
    this.prUsed = true;
    // The sheet is told once how it went. After that it is closed.
    const event = completeOnce(ev, () => {
      this.prSheetOpen = false;
      this.syncPRTotal();
    });
    if (onPRBPaymentMethod) {
      // The amount the sheet showed goes along: the order has to be for exactly that
      onPRBPaymentMethod(event, this.stripe, formValues, this.prAmount);
    } else {
      event.complete('fail');
    }
  }

  // ======== The same button on Stripe's Express Checkout Element ======== //
  // Only while CHECKOUT_WALLETS_EXPRESS is on as well (the page then passes wallets.express).
  // Stripe recommends this element in place of the Payment Request Button above:
  // https://docs.stripe.com/elements/express-checkout-element/migration
  // The rules are the ones above: Apple Pay and Google Pay only, on the page from the start, a
  // tap blocked until the shipping address is complete, and the payment is the one Sharetribe
  // makes for the order. What differs is who draws the button and how the payment is confirmed.

  initializeExpressButton() {
    const { payinTotal, providerStripeAccountId, marketplaceName, wallets } = this.props;
    const total = walletTotalOf(payinTotal, marketplaceName);
    if (
      !wallets?.express ||
      !total ||
      !this.stripe ||
      this.express ||
      this.expressFailed ||
      !providerStripeAccountId
    ) {
      return;
    }
    const express = createExpressButton({
      stripe: this.stripe,
      total,
      account: providerStripeAccountId,
      marketplaceName,
      onWallets: this.handleExpressWallets,
      onPress: this.handleExpressPress,
      onConfirm: this.handleExpressConfirm,
      onCancel: this.handleExpressCancel,
    });
    if (!express) {
      // Stripe would not make a wallet payment of this order. The card form is not touched by
      // that: there is just no wallet button.
      this.expressFailed = true;
      this.setState({ prChecked: true });
      return;
    }
    this.express = express;
    this.mountExpressButton();
  }

  mountExpressButton() {
    if (this.express && this.expressContainer && !this.expressMounted) {
      this.expressMounted = this.express.mount(this.expressContainer);
    }
  }

  // The button's place is on the page from the start: Stripe says which wallets this browser
  // has only once its element is there. (It goes away with the payment part, on the faster
  // checkout's short review screen.)
  handleExpressRef(el) {
    if (!el && this.express && this.expressMounted) {
      this.express.unmount();
      this.expressMounted = false;
    }
    this.expressContainer = el;
    if (el) {
      if (this.stripe && !this.express) {
        this.initializeExpressButton();
      }
      this.mountExpressButton();
    }
  }

  removeExpressButton() {
    if (this.express) {
      this.express.destroy();
    }
    this.express = null;
    this.expressMounted = false;
  }

  // Keep the total in the wallet's sheet the same as the order total on the page (only while
  // the sheet is closed: the sheet shows one amount from open to close)
  syncExpressTotal() {
    const { payinTotal, marketplaceName } = this.props;
    const total = walletTotalOf(payinTotal, marketplaceName);
    if (!this.express || !total || this.prSheetOpen || this.expressPaying) {
      return;
    }
    this.express.setTotal(total);
  }

  // Stripe says which wallet buttons it drew: none, one, or both
  handleExpressWallets(found) {
    const first = found[0] || null;
    rememberWalletSeen(first);
    this.setState(state => ({
      prChecked: true,
      prCanMakePayment: found.length > 0,
      // (a message names the wallet that was tapped, for as long as its button is there)
      prWallet: found.includes(state.prWallet) ? state.prWallet : first,
    }));
  }

  // A press on a wallet's button. The answer decides whether the wallet's sheet opens, and
  // Stripe waits only a second for it, so everything is decided at once from what the page
  // already has: the same checks a press on Pay goes through. true: the sheet opens.
  handleExpressPress(pressed) {
    const { inProgress, payinTotal, marketplaceName, fast, wallets } = this.props;
    if (inProgress || !this.express || this.expressPaying) {
      return false;
    }
    // A new press: no sheet of an earlier press is open any more
    this.prSheetOpen = false;
    if ((pressed && pressed !== this.state.prWallet) || this.state.walletNudge) {
      this.setState({ prWallet: pressed || this.state.prWallet, walletNudge: false });
    }
    // The shipping address first (and anything else the order cannot do without)
    const block = this.walletBlockNow();
    if (block) {
      this.showWalletBlock(block);
      return false;
    }
    const total = walletTotalOf(payinTotal, marketplaceName);
    const staysClosed =
      !total ||
      // The sheet never opens with a total that is not the page's
      !this.express.setTotal(total) ||
      // CapeSwap faster checkout: "Did you mean this address?" is answered before paying
      !!(fast && this.payGuard && this.payGuard()) ||
      // The page's own checks (a gift message to fix, the budget note)
      !!(wallets?.beforeOpen && !wallets.beforeOpen());
    if (staysClosed) {
      return false;
    }
    this.prSheetOpen = true;
    return true;
  }

  // "Buy anyway" on the budget note. Stripe's newer button opens a wallet only on the buyer's
  // own tap, so the button is brought into view and the buyer is asked to tap it once more.
  pointAtWallet() {
    if (!this.express || !this.state.prCanMakePayment || this.props.inProgress) {
      return;
    }
    // The address was complete when the note came up. It still has to be.
    const block = this.walletBlockNow();
    if (block) {
      this.showWalletBlock(block);
      return;
    }
    this.setState({ walletNudge: true });
    if (this.expressContainer && this.expressContainer.scrollIntoView) {
      this.expressContainer.scrollIntoView({ block: 'center', behavior: scrollBehaviorNow() });
    }
    this.express.focus();
  }

  // The wallet's sheet was closed. (Stripe may say so after an approval too: the amount of a
  // payment that is on its way is never touched.)
  handleExpressCancel() {
    this.prSheetOpen = false;
    this.syncExpressTotal();
  }

  // The buyer approved the payment in the wallet's sheet
  handleExpressConfirm(stripeEvent) {
    const formValues = this.finalFormAPI ? this.finalFormAPI.getState().values : {};
    const { onPRBPaymentMethod } = this.props;
    this.prUsed = true;
    this.expressPaying = true;
    // The sheet is told once if nothing was paid. After that it is closed.
    const event = expressEventOf(stripeEvent, () => {
      this.expressPaying = false;
      this.prSheetOpen = false;
      this.syncExpressTotal();
    });
    if (onPRBPaymentMethod && this.express) {
      // The amount the sheet showed goes along (the order has to be for exactly that), and
      // what Stripe confirms the payment with: the button's own "elements"
      onPRBPaymentMethod(
        event,
        this.stripe,
        formValues,
        this.express.amount(),
        this.express.elements
      );
    } else {
      event.complete('fail');
    }
  }

  // HeroDrop: three separate Stripe fields. "element" is the part of the form that holds the
  // three marked places (see the StripeCardFields component).
  initializeStripeElement(element) {
    if (!this.card) {
      this.cardFields = createCardFields(this.stripe, this.handleCardValueChange);
      this.cardFields.mount(element || this.cardContainer);
      // The card number field stands for the whole card when the payment is confirmed.
      // Stripe reads the expiry date and the security code from the two fields made with it.
      this.card = this.cardFields.cardNumber;
    }
  }

  // Take the three card fields off the page
  removeStripeElement() {
    if (this.cardFields) {
      this.cardFields.unmount();
    }
    this.cardFields = null;
    this.card = null;
  }

  updateBillingDetailsToMatchShippingAddress(shouldFill) {
    // CapeSwap faster checkout: nothing is copied here. While "same as shipping" is ticked the
    // billing address fields are not on the page, and the shipping address is sent as the
    // billing address at Pay (withBillingFromShipping).
    if (this.props.fast && (this.props.askShippingDetails || this.props.fast.lockedAddress)) {
      return;
    }
    const formApi = this.finalFormAPI;
    const values = formApi.getState()?.values || {};
    formApi.batch(() => {
      formApi.change('name', shouldFill ? values.recipientName : '');
      formApi.change('addressLine1', shouldFill ? values.recipientAddressLine1 : '');
      formApi.change('addressLine2', shouldFill ? values.recipientAddressLine2 : '');
      formApi.change('postal', shouldFill ? values.recipientPostal : '');
      formApi.change('city', shouldFill ? values.recipientCity : '');
      formApi.change('state', shouldFill ? values.recipientState : '');
      formApi.change('country', shouldFill ? values.recipientCountry : '');
    });
  }

  changeCardPaymentMode(changedTo) {
    if (this.card && changedTo === 'defaultCard') {
      this.removeStripeElement();
      this.setState({
        cardValueValid: false,
        cardErrors: noCardErrors(),
        cardFilled: noCardFilled(),
        cardNeededShown: false,
      });
    }
    this.setState({ cardPaymentMode: changedTo });
    if (changedTo === 'defaultCard' && this.finalFormAPI) {
      this.finalFormAPI.change('sameAddressCheckbox', undefined);
    } else if (
      (changedTo === 'replaceCard' || changedTo === 'onetimeCardPayment') &&
      this.finalFormAPI
    ) {
      this.finalFormAPI.change('sameAddressCheckbox', ['sameAddress']);
      this.updateBillingDetailsToMatchShippingAddress(true);
    }
  }

  handleStripeElementRef(el) {
    this.cardContainer = el;
    if (this.stripe && el) {
      this.initializeStripeElement(el);
    }
  }

  // HeroDrop: called when any of the three card fields changes. "complete" is true when all
  // three are filled in correctly. "errors" has Stripe's error (or null) for each field.
  // The separate fields do not ask for a postal code: it comes from the billing address.
  handleCardValueChange({ complete, errors, filled }) {
    const { intl } = this.props;
    const cardFilled = filled || this.state.cardFilled;
    // CapeSwap faster checkout: after a Pay press with the card missing, "Enter your card
    // number" stays under a field until that field is filled in
    const neededShown = this.state.cardNeededShown;
    const cardErrors = CARD_FIELD_KEYS.reduce(
      (messages, key) => ({
        ...messages,
        [key]: errors?.[key]
          ? stripeErrorTranslation(intl, errors[key])
          : neededShown && !cardFilled[key]
          ? this.cardNeededMessage(key)
          : null,
      }),
      {}
    );

    this.setState({ cardErrors, cardValueValid: !!complete, cardFilled });
  }

  // ================ CapeSwap faster checkout (CHECKOUT_FAST) ================ //

  cardNeededMessage(key) {
    return this.props.intl.formatMessage({ id: `HeroDrop.checkoutFast.card.${key}` });
  }

  // Pay was pressed with the card missing: say so under each card field that is still empty,
  // and put the cursor in the first one
  showCardNeeded({ focus = true } = {}) {
    const { cardFilled, cardErrors } = this.state;
    this.setState({
      cardNeededShown: true,
      cardErrors: CARD_FIELD_KEYS.reduce(
        (messages, key) => ({
          ...messages,
          [key]: cardErrors[key] || (cardFilled[key] ? null : this.cardNeededMessage(key)),
        }),
        {}
      ),
    });
    const firstMissing = CARD_FIELD_KEYS.find(key => !cardFilled[key]);
    if (focus && firstMissing && this.cardFields && this.cardFields.focus) {
      this.cardFields.focus(firstMissing);
    }
  }

  // The address picker hands over a question it may still have open at Pay
  registerPayGuard(guard) {
    this.payGuard = guard;
  }

  setFormElement(el) {
    this.formEl = el;
  }

  // Put the cursor in the first field that still has a message under it.
  // Answers false when there is no such field on the page.
  // "only" (a test on the field's name) narrows it to some fields: a tap on the wallet button
  // goes to the first missing field of the shipping address this way.
  focusFirstError(only) {
    const formEl = this.formEl;
    const formApi = this.finalFormAPI;
    if (!formEl || !formApi) {
      return false;
    }
    const allNames = errorFieldNames(formApi.getState().errors);
    const names = only ? allNames.filter(only) : allNames;
    const fields = Array.from(
      formEl.querySelectorAll('input[name], select[name], textarea[name]')
    ).filter(el => names.includes(el.name) && el.type !== 'hidden');
    const target = fields.find(el => el.getClientRects().length > 0) || fields[0];
    if (!target) {
      return false;
    }
    const go = () => {
      if (target.scrollIntoView) {
        target.scrollIntoView({ block: 'center', behavior: scrollBehaviorNow() });
      }
      target.focus({ preventScroll: true });
    };
    // Wait for the messages to be drawn first, so the page doesn't move after the jump
    if (typeof window !== 'undefined' && window.requestAnimationFrame) {
      window.requestAnimationFrame(go);
    } else {
      go();
    }
    return true;
  }

  // "My billing and shipping address are the same" is ticked: the shipping address is the
  // billing address of a card that is typed in now. (A saved card has its own.)
  withBillingFromShipping(values, cardPaymentMode) {
    const { askShippingDetails, fast } = this.props;
    const sameTicked =
      Array.isArray(values.sameAddressCheckbox) &&
      values.sameAddressCheckbox.includes('sameAddress');
    // An order that was already started keeps its own shipping address
    const locked = !askShippingDetails ? fast?.lockedAddress : null;
    if ((!askShippingDetails && !locked) || !sameTicked || cardPaymentMode === 'defaultCard') {
      return values;
    }
    return locked
      ? {
          ...values,
          addressLine1: locked.line1,
          addressLine2: locked.line2 || undefined,
          postal: locked.postal,
          city: locked.city,
          state: locked.state || undefined,
          country: locked.country,
        }
      : {
          ...values,
          addressLine1: values.recipientAddressLine1,
          addressLine2: values.recipientAddressLine2,
          postal: values.recipientPostal,
          city: values.recipientCity,
          state: values.recipientState,
          country: values.recipientCountry,
        };
  }

  handleSubmit(values) {
    const {
      onSubmit,
      inProgress,
      formId,
      hasHandledCardPayment,
      defaultPaymentMethod,
      checkoutPaymentMethod = PAYMENT_METHOD_CARD,
      processName,
      fast,
    } = this.props;

    if (inProgress) {
      return;
    }

    // Push payments (redirect): only card can be saved as default payment method.
    const isStripePushPayment = isStripePushPaymentForProcess(processName, checkoutPaymentMethod);
    const hasDefaultPaymentMethod = !!defaultPaymentMethod?.id;
    const selectedCardPaymentMode = getCardPaymentMode(
      this.state.cardPaymentMode,
      hasDefaultPaymentMethod
    );

    // Push methods collect payment on Stripe's redirect — no card element to validate.
    // Card payments need a valid Elements value, or a saved default card.
    if (!isStripePushPayment) {
      const { onetimePaymentNeedsAttention } = checkOnetimePaymentFields(
        this.state.cardValueValid,
        selectedCardPaymentMode,
        hasDefaultPaymentMethod,
        hasHandledCardPayment
      );
      if (onetimePaymentNeedsAttention) {
        // CapeSwap faster checkout: say which card field is still needed
        if (fast) {
          this.showCardNeeded();
        }
        return;
      }
    }

    // CapeSwap faster checkout: "Did you mean this address?" is answered before paying
    if (fast && this.payGuard && this.payGuard()) {
      return;
    }

    const { initialMessage } = values;
    onSubmit({
      message: initialMessage ? initialMessage.trim() : null,
      card: this.card,
      formId,
      formValues: fast ? this.withBillingFromShipping(values, selectedCardPaymentMode) : values,
      // (Klarna at checkout: a payment that is not made with a card never uses the saved card)
      cardPaymentMode: isStripePushPayment ? 'onetimeCardPayment' : selectedCardPaymentMode,
      checkoutPaymentMethod,
    });
  }

  paymentForm(formRenderProps) {
    const {
      className,
      rootClassName,
      inProgress: submitInProgress,
      loadingData,
      formId,
      providerDisplayName,
      showInitialMessageInput,
      intl,
      initiateOrderError,
      confirmCardPaymentError,
      confirmPaymentError,
      invalid,
      handleSubmit,
      form: formApi,
      hasHandledCardPayment,
      defaultPaymentMethod,
      listingLocation,
      pickupArea,
      askShippingDetails,
      showLocation,
      showPickUpLocation,
      totalPrice,
      locale,
      stripePublishableKey,
      marketplaceName,
      processName,
      isFuzzyLocation,
      transactionFieldConfigs = [],
      showTransactionFields,
      values,
      checkoutPaymentOptions = [],
      checkoutPaymentMethod,
      onCheckoutPaymentMethodChange,
      arrivalShipDays,
      shipsTo,
      arrivalShipAfter,
      // CapeSwap faster checkout: null while CHECKOUT_FAST is off, and then nothing below changes
      fast = null,
      // CapeSwap Apple Pay and Google Pay: null while CHECKOUT_WALLETS is off, the same way
      wallets = null,
      // Klarna at checkout: null while CHECKOUT_KLARNA is off or the order does not fit, the
      // same way
      klarna = null,
      errors,
    } = formRenderProps;

    this.finalFormAPI = formApi;
    const hasTransactionFieldConfigs = transactionFieldConfigs.length > 0;
    const transactionFieldsProps = getPropsForCustomTransactionFieldInputs(
      transactionFieldConfigs,
      true
    );

    const ensuredDefaultPaymentMethod = ensurePaymentMethodCard(defaultPaymentMethod);
    const billingDetailsNeeded = !(hasHandledCardPayment || confirmPaymentError);

    const { cardValueValid, cardPaymentMode } = this.state;
    const hasDefaultPaymentMethod = ensuredDefaultPaymentMethod.id;
    const selectedCardPaymentMode = getCardPaymentMode(cardPaymentMode, hasDefaultPaymentMethod);
    const isStripePushPayment = isStripePushPaymentForProcess(processName, checkoutPaymentMethod);
    // Klarna at checkout: the buyer picked Klarna. Klarna asks for the billing details on its
    // own page, so none are asked here.
    const payingWithKlarna = !!klarna && checkoutPaymentMethod === PAYMENT_METHOD_KLARNA;
    // Push: no card element; still collect billing details for the PaymentIntent.
    // Card: validate Elements / saved-card mode via checkOnetimePaymentFields.
    const { onetimePaymentNeedsAttention, showOnetimePaymentFields } = isStripePushPayment
      ? { onetimePaymentNeedsAttention: false, showOnetimePaymentFields: !payingWithKlarna }
      : checkOnetimePaymentFields(
          cardValueValid,
          selectedCardPaymentMode,
          hasDefaultPaymentMethod,
          hasHandledCardPayment
        );

    // CapeSwap faster checkout: the button stays ready while fields are missing. A press then
    // shows each field's own message and goes to the first one. It waits for the total.
    const submitDisabled = fast
      ? submitInProgress || !totalPrice
      : invalid || onetimePaymentNeedsAttention || submitInProgress;
    const reviewMode = !!fast?.reviewMode;
    const sameAddressTicked =
      Array.isArray(values?.sameAddressCheckbox) &&
      values.sameAddressCheckbox.includes('sameAddress');
    // An order that is shipped: "billing address same as shipping" can be offered. (After the
    // order was started the address part is gone, but the order's own address is still known.)
    const hasShippingAddress = askShippingDetails || !!fast?.lockedAddress;
    // While "same as shipping" is ticked, the billing address is not asked a second time
    const hideBillingAddress = !!fast && hasShippingAddress && sameAddressTicked;
    // As before, card field messages are hidden while the payment is being sent
    const cardErrors = submitInProgress ? noCardErrors() : this.state.cardErrors;
    const hasPaymentErrors = confirmCardPaymentError || confirmPaymentError;
    const classes = classNames(rootClassName || css.root, className);

    // Note: totalPrice might not be available initially
    // when speculateTransaction call is in progress.
    const totalPriceMaybe = totalPrice || '';

    // TODO: confirmCardPayment can create all kinds of errors.
    // Currently, we provide translation support for one:
    // https://stripe.com/docs/error-codes
    const piAuthenticationFailure = 'payment_intent_authentication_failure';
    // User friction #31: after Stripe's own words (e.g. "Your card was declined."), say what to
    // do next. A card error means the payment didn't go through, so nothing was charged.
    const isCardError = confirmCardPaymentError?.type === 'card_error';
    const cardMessage = confirmCardPaymentError?.message || '';
    // #31 follow-up: Stripe's own note when the seller's account can't take payments is written
    // for developers ("look for requirements which restrict the card_payments feature").
    const isSellerChargeDisabled = isStripeChargeDisabledMessage(cardMessage);
    const paymentErrorMessage =
      confirmCardPaymentError && confirmCardPaymentError.code === piAuthenticationFailure
        ? intl.formatMessage({ id: 'HeroDrop.checkout.bankCheckFailed' })
        : isSellerChargeDisabled
        ? intl.formatMessage({ id: 'HeroDrop.checkout.sellerCantTakePayments' })
        : isCardError
        ? `${cardMessage} ${intl.formatMessage({ id: 'HeroDrop.checkout.cardDeclinedNext' })}`
        : confirmCardPaymentError
        ? `${cardMessage} ${intl.formatMessage({ id: 'HeroDrop.checkout.tryAgainNext' })}`
        : confirmPaymentError
        ? intl.formatMessage({ id: 'StripePaymentForm.confirmPaymentError' })
        : intl.formatMessage({ id: 'StripePaymentForm.genericError' });

    const billingDetailsNameLabel = intl.formatMessage({
      id: 'StripePaymentForm.billingDetailsNameLabel',
    });

    const billingDetailsNamePlaceholder = intl.formatMessage({
      id: 'StripePaymentForm.billingDetailsNamePlaceholder',
    });

    const messagePlaceholder = intl.formatMessage(
      { id: 'StripePaymentForm.messagePlaceholder' },
      { name: providerDisplayName }
    );

    const messageOptionalText = intl.formatMessage({
      id: 'StripePaymentForm.messageOptionalText',
    });

    // Fix round 3: "seller", not "listing owner". A new key: Console's text wins over en.json
    const initialMessageLabel = intl.formatMessage(
      { id: 'HeroDrop.checkout.messageLabel' },
      { messageOptionalText: messageOptionalText }
    );

    // Asking billing address is recommended in PaymentIntent flow.
    // In CheckoutPage, we send name and email as billing details, but address only if it exists.
    // HeroDrop: no "card" is passed. The combined card box had its own postal code inside that
    // was kept in step with this address. The separate card fields have none.
    const billingAddress = (
      <StripePaymentAddress intl={intl} form={formApi} fieldId={formId} locale={locale} />
    );

    // HeroDrop: with a card, the name is asked first in the "Credit card" part.
    // With another payment method it stays with the billing details.
    const cardholderNameField = (
      <FieldTextInput
        type="text"
        id="name"
        name="name"
        autoComplete="cc-name"
        label={billingDetailsNameLabel}
        placeholder={billingDetailsNamePlaceholder}
      />
    );

    const hasStripeKey = stripePublishableKey;

    const handleSameAddressCheckbox = event => {
      const checked = event.target.checked;
      this.updateBillingDetailsToMatchShippingAddress(checked);
    };

    // CapeSwap faster checkout: the words on the button, "Pay $65.00"
    // (Klarna at checkout: "Continue to Klarna" while Klarna is picked)
    const payLabel = payingWithKlarna ? (
      <FormattedMessage id="HeroDrop.checkoutKlarna.continue" />
    ) : !billingDetailsNeeded ? (
      <FormattedMessage
        id="StripePaymentForm.submitConfirmPaymentInfo"
        values={{
          totalPrice: totalPriceMaybe,
          isBooking: isBookingProcess(processName) ? 'yes' : 'no',
        }}
      />
    ) : totalPriceMaybe ? (
      <FormattedMessage id="HeroDrop.checkoutFast.pay" values={{ totalPrice: totalPriceMaybe }} />
    ) : (
      <FormattedMessage id="HeroDrop.checkoutFast.payNoTotal" />
    );

    // A Pay press with fields missing: every field shows its own message (the form does that
    // by itself), and the cursor goes to the first one
    const onFormSubmit = fast
      ? event => {
          const result = handleSubmit(event);
          if (formApi.getState().hasValidationErrors) {
            const focused = this.focusFirstError();
            if (onetimePaymentNeedsAttention) {
              this.showCardNeeded({ focus: !focused });
            }
          }
          return result;
        }
      : handleSubmit;
    const PaySection = fast ? 'div' : React.Fragment;
    const paySectionProps = fast
      ? {
          ref: el => {
            this.paySectionEl = el;
          },
          tabIndex: -1,
          className: css.fastPaySection,
        }
      : {};

    // ================ CapeSwap Apple Pay and Google Pay (Build 2) ================ //
    // "Express checkout", the wallet button, "Or pay with card": first in the payment part,
    // above the card form. Drawn only in a browser that has Apple Pay or Google Pay.
    const {
      prChecked,
      prCanMakePayment,
      prWallet,
      walletSeen,
      walletBlock,
      walletNudge,
      walletWaitOver,
    } = this.state;
    // While Stripe is asked whether this browser has a wallet, the button's place is kept free
    // in a browser that had one last time, so the card form does not jump when it arrives.
    // (Not for ever: see handleWalletPlaceRef.)
    const walletWaiting =
      !!wallets &&
      !prChecked &&
      !walletWaitOver &&
      !!walletSeen &&
      this.props.providerStripeAccountId !== null;
    const walletName = prWallet || walletSeen;
    // What a tap on the button found missing, for as long as it is still missing
    const walletBlockShown =
      walletBlock && prCanMakePayment
        ? walletBlockOf({ values, errors, askShippingDetails })?.reason || null
        : null;
    const walletShown = !!wallets && (prCanMakePayment || walletWaiting);
    // CHECKOUT_WALLETS_EXPRESS: Stripe's newer element says which wallets this browser has only
    // once it is on the page. So its place is on the page from the start, and takes up no room
    // until there is a wallet (or one is expected, as above).
    const expressPlace = !!wallets?.express && this.props.providerStripeAccountId !== null;
    // Under the button: "Or pay with card". With "Card" or "Klarna" right below (Klarna at
    // checkout, the same rule KlarnaChoice draws by), a card is not the only other way.
    const otherWaysBelow =
      !!klarna && klarnaShipsTo(askShippingDetails ? values?.recipientCountry : null);
    const walletSection =
      walletShown || expressPlace ? (
        <div
          ref={this.handleWalletPlaceRef}
          className={walletShown ? css.walletSection : css.walletSectionIdle}
          aria-busy={walletWaiting ? 'true' : undefined}
        >
          {walletShown ? (
            <Heading as="h3" rootClassName={css.heading}>
              <FormattedMessage id="HeroDrop.checkoutWallets.heading" />
            </Heading>
          ) : null}
          {/* The button is here from the start, before any shipping address. Its place has the
              button's height while Stripe is asked, so nothing below moves when it arrives. */}
          <div
            className={
              walletShown
                ? classNames(css.walletSlot, { [css.walletSlotWaiting]: walletWaiting })
                : undefined
            }
          >
            {wallets.express ? (
              <div
                ref={this.handleExpressRef}
                id={`${formId}-express`}
                className={classNames(css.walletButton, {
                  [css.walletButtonBusy]: submitInProgress,
                })}
              />
            ) : prCanMakePayment ? (
              <div
                ref={this.handlePRButtonRef}
                id={`${formId}-prb`}
                className={classNames(css.walletButton, {
                  [css.walletButtonBusy]: submitInProgress,
                })}
              />
            ) : (
              <div className={css.walletButton} aria-hidden="true" />
            )}
          </div>
          {/* Under the button: "Add your shipping address first. Then tap Apple Pay.", or a
              payment that was stopped. A screen reader says either one when it appears. */}
          {walletShown ? (
            <div role="alert">
              {walletBlockShown ? (
                <p className={css.walletProblem}>
                  <FormattedMessage
                    id={
                      walletBlockShown === 'address'
                        ? 'HeroDrop.checkoutWallets.addressFirst'
                        : 'HeroDrop.checkoutWallets.fieldsFirst'
                    }
                    values={{
                      wallet: intl.formatMessage({ id: `HeroDrop.checkoutWallets.${walletName}` }),
                    }}
                  />
                </p>
              ) : walletNudge && prCanMakePayment && walletName ? (
                // After "Buy anyway" on the budget note (Stripe's newer button only)
                <p className={css.walletNote}>
                  <FormattedMessage
                    id="HeroDrop.checkoutWallets.tapAgain"
                    values={{
                      wallet: intl.formatMessage({ id: `HeroDrop.checkoutWallets.${walletName}` }),
                    }}
                  />
                </p>
              ) : null}
              {wallets.problem ? (
                <p className={css.walletProblem}>
                  <FormattedMessage id={`HeroDrop.checkoutWallets.problem.${wallets.problem}`} />
                </p>
              ) : null}
            </div>
          ) : null}
          {walletShown ? (
            <p className={css.walletDivider}>
              <span>
                <FormattedMessage
                  id={
                    otherWaysBelow
                      ? 'HeroDrop.checkoutWallets.orOther'
                      : 'HeroDrop.checkoutWallets.orCard'
                  }
                />
              </span>
            </p>
          ) : null}
        </div>
      ) : null;

    const isBooking = isBookingProcess(processName);
    const isDownload = isDownloadProcess(processName);
    const isBookingYesNo = isBooking ? 'yes' : 'no';

    const showAdditionalInfoHeading =
      showInitialMessageInput || (hasTransactionFieldConfigs && showTransactionFields);

    const availableCheckoutPaymentOptions = (checkoutPaymentOptions.length > 0
      ? checkoutPaymentOptions
      : [{ value: PAYMENT_METHOD_CARD }]
    ).map(option => withPaymentMethodMessages(intl, option));
    const selectedCheckoutPaymentOption =
      availableCheckoutPaymentOptions.find(option => option.value === checkoutPaymentMethod) || {};
    // Card Element / saved-card UI. Push vs pull (process transitions) is separate —
    // see isStripePushPaymentMethod / isStripePushPaymentForProcess.
    const usesCardPayment = checkoutPaymentMethod === PAYMENT_METHOD_CARD;
    const paymentMethodHint = selectedCheckoutPaymentOption.hint;
    // Saved card and/or multiple checkout methods → unified dropdown selector.
    const showUnifiedPaymentMethodSelector =
      hasDefaultPaymentMethod || availableCheckoutPaymentOptions.length > 1;

    return hasStripeKey ? (
      <Form
        className={fast ? classNames(classes, css.fastRoot) : classes}
        onSubmit={onFormSubmit}
        enforcePagePreloadFor="OrderDetailsPage"
        contentRef={fast || wallets ? this.setFormElement : undefined}
        // The Pay button in the order summary presses this form (CheckoutPageWithPayment.js)
        {...(fast ? { id: `${formId}-form` } : {})}
      >
        <LocationOrShippingDetails
          askShippingDetails={askShippingDetails}
          showPickUpLocation={showPickUpLocation}
          showLocation={showLocation}
          listingLocation={listingLocation}
          pickupArea={pickupArea}
          isFuzzyLocation={isFuzzyLocation}
          formApi={formApi}
          locale={locale}
          intl={intl}
          fieldId={formId}
          // CapeSwap Ships to my country (22 features, 12)
          shipsTo={shipsTo}
          country={values?.recipientCountry}
          fast={fast}
          registerPayGuard={this.registerPayGuard}
          disabled={submitInProgress}
        />
        {/* CapeSwap (fix #21): the arrival estimate, once the shipping address is in the US */}
        {askShippingDetails && arrivalShipDays && values?.recipientCountry === 'US' ? (
          <ArrivalEstimate
            className={css.arrival}
            shipDays={arrivalShipDays}
            shipAfterDay={arrivalShipAfter}
            atCheckout
          />
        ) : null}

        {/* CapeSwap faster checkout: on the review screen the saved card is shown there */}
        {billingDetailsNeeded && !loadingData && !reviewMode ? (
          <PaySection {...paySectionProps}>
            {walletSection}
            {/* Klarna at checkout: nothing is drawn while CHECKOUT_KLARNA is off */}
            <KlarnaChoice
              klarna={klarna}
              formId={formId}
              country={askShippingDetails ? values?.recipientCountry : null}
              checkoutPaymentMethod={checkoutPaymentMethod}
              onChange={onCheckoutPaymentMethodChange}
              disabled={submitInProgress}
            />
            {payingWithKlarna ? null : showUnifiedPaymentMethodSelector ? (
              <PaymentMethodSelector
                formId={formId}
                defaultPaymentMethod={hasDefaultPaymentMethod ? ensuredDefaultPaymentMethod : null}
                changeCardPaymentMode={this.changeCardPaymentMode}
                handleStripeElementRef={this.handleStripeElementRef}
                cardErrors={cardErrors}
                cardholderNameField={cardholderNameField}
                cardPaymentMode={selectedCardPaymentMode}
                intl={intl}
                marketplaceName={marketplaceName}
                checkoutPaymentOptions={availableCheckoutPaymentOptions}
                checkoutPaymentMethod={checkoutPaymentMethod}
                onCheckoutPaymentMethodChange={onCheckoutPaymentMethodChange}
                paymentMethodHint={paymentMethodHint}
              />
            ) : usesCardPayment ? (
              <React.Fragment>
                <Heading as="h3" rootClassName={css.heading}>
                  <FormattedMessage id="StripePaymentForm.paymentHeading" />
                </Heading>
                <OneTimePaymentWithCardElement
                  formId={formId}
                  handleStripeElementRef={this.handleStripeElementRef}
                  cardErrors={cardErrors}
                  cardholderNameField={cardholderNameField}
                  intl={intl}
                  marketplaceName={marketplaceName}
                />
              </React.Fragment>
            ) : null}

            {showOnetimePaymentFields ? (
              <div className={css.billingDetails}>
                <Heading as="h3" rootClassName={css.heading}>
                  <FormattedMessage id="StripePaymentForm.billingDetails" />
                </Heading>

                {hasShippingAddress ? (
                  <FieldCheckbox
                    className={css.sameAddressCheckbox}
                    textClassName={css.sameAddressLabel}
                    id="sameAddressCheckbox"
                    name="sameAddressCheckbox"
                    label={intl.formatMessage({
                      id: 'StripePaymentForm.sameBillingAndShippingAddress',
                    })}
                    value="sameAddress"
                    useSuccessColor
                    onChange={handleSameAddressCheckbox}
                  />
                ) : null}

                {usesCardPayment ? null : cardholderNameField}

                {hideBillingAddress ? null : billingAddress}
              </div>
            ) : null}
          </PaySection>
        ) : loadingData ? (
          <p className={css.spinner}>
            <IconSpinner />
          </p>
        ) : null}

        {initiateOrderError ? (
          <span className={css.errorMessage}>{initiateOrderError.message}</span>
        ) : null}

        {showAdditionalInfoHeading ? (
          <Heading as="h3" rootClassName={css.heading}>
            <FormattedMessage id="StripePaymentForm.messageHeading" />
          </Heading>
        ) : null}
        {hasTransactionFieldConfigs && showTransactionFields ? (
          <div className={css.transactionFieldsContainer}>
            {transactionFieldsProps.map(({ key, ...fieldProps }) => (
              <CustomExtendedDataField key={key} {...fieldProps} formId={formId} />
            ))}
          </div>
        ) : null}
        {showInitialMessageInput ? (
          <div>
            <FieldTextInput
              type="textarea"
              id={`${formId}-message`}
              name="initialMessage"
              label={initialMessageLabel}
              placeholder={messagePlaceholder}
              className={css.message}
            />
          </div>
        ) : null}
        <div className={css.submitContainer}>
          {hasPaymentErrors && fast ? (
            // CapeSwap faster checkout: what happened, in a few words, above the reason
            <div
              className={css.fastProblem}
              role="alert"
              ref={el => {
                this.errorEl = el;
              }}
            >
              <p className={css.fastProblemTitle}>
                <FormattedMessage
                  id={paymentErrorTitleId(
                    confirmCardPaymentError,
                    confirmCardPaymentError?.code === piAuthenticationFailure,
                    isSellerChargeDisabled
                  )}
                />
              </p>
              <p className={css.fastProblemText}>{paymentErrorMessage}</p>
            </div>
          ) : hasPaymentErrors ? (
            <span
              className={css.errorMessage}
              role="alert"
              // CapeSwap Apple Pay and Google Pay: a failed wallet payment is brought into view
              {...(wallets
                ? {
                    ref: el => {
                      this.errorEl = el;
                    },
                  }
                : {})}
            >
              {paymentErrorMessage}
            </span>
          ) : null}
          <PrimaryButton
            className={fast ? classNames(css.submitButton, css.fastSubmitButton) : css.submitButton}
            type="submit"
            inProgress={submitInProgress}
            disabled={submitDisabled}
          >
            {fast || payingWithKlarna ? (
              payLabel
            ) : billingDetailsNeeded ? (
              <FormattedMessage
                id="StripePaymentForm.submitPaymentInfo"
                values={{ totalPrice: totalPriceMaybe, isBooking: isBookingYesNo }}
              />
            ) : (
              <FormattedMessage
                id="StripePaymentForm.submitConfirmPaymentInfo"
                values={{ totalPrice: totalPriceMaybe, isBooking: isBookingYesNo }}
              />
            )}
          </PrimaryButton>
          {/* User friction #30: words, not only a spinner, while the payment is sent */}
          {submitInProgress ? (
            <p className={css.processing} role="status">
              <FormattedMessage id="HeroDrop.checkout.processing" />
            </p>
          ) : null}
          {/* User friction #32: a greyed-out Pay button says why */}
          <MissingFieldsNote show={!submitInProgress} />
          {!submitInProgress && !invalid && onetimePaymentNeedsAttention ? (
            <p className={css.cardNeeded}>
              <FormattedMessage id="HeroDrop.checkout.cardNeeded" />
            </p>
          ) : null}
          {!isDownload && (
            <p className={css.paymentInfo}>
              <FormattedMessage
                id="StripePaymentForm.submitConfirmPaymentFinePrint"
                values={{ isBooking: isBookingYesNo, name: providerDisplayName }}
              />
            </p>
          )}
        </div>
        {/* CapeSwap faster checkout: on a phone the total and the Pay button stay at the bottom
            of the screen (the button above is not drawn there) */}
        {fast ? (
          <div className={css.fastPayBar}>
            <p className={css.fastPayBarTotal}>
              <span className={css.fastPayBarLabel}>
                <FormattedMessage id="HeroDrop.checkoutFast.total" />
              </span>
              <span className={css.fastPayBarAmount}>{totalPriceMaybe || '\u00A0'}</span>
            </p>
            <PrimaryButton
              className={css.fastPayBarButton}
              type="submit"
              inProgress={submitInProgress}
              disabled={submitDisabled}
            >
              {payLabel}
            </PrimaryButton>
          </div>
        ) : null}
      </Form>
    ) : (
      <div className={css.missingStripeKey}>
        <FormattedMessage id="StripePaymentForm.missingStripeKey" />
      </div>
    );
  }

  render() {
    // CapeSwap Apple Pay and Google Pay: the four props of Sharetribe's guide are for the wallet
    // button only. The form itself has no use for them.
    const {
      onSubmit,
      payinTotal,
      stripeCountry,
      providerStripeAccountId,
      onPRBPaymentMethod,
      ...rest
    } = this.props;
    return (
      <FinalForm
        onSubmit={this.handleSubmit}
        mutators={{ ...arrayMutators }}
        {...rest}
        render={this.paymentForm}
      />
    );
  }
}

export default injectIntl(StripePaymentForm);
