import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useSelector } from 'react-redux';

// Import contexts and util modules
import { FormattedMessage, intlShape } from '../../util/reactIntl';
import { pathByRouteName } from '../../util/routes';
import {
  isValidCurrencyForTransactionProcess,
  pickTransactionFieldsData,
} from '../../util/fieldHelpers.js';
import { LINE_ITEM_GRAND_OPENING_DISCOUNT, propTypes } from '../../util/types';
import { ensureTransaction } from '../../util/data';
import { formatMoney } from '../../util/currency';
import { types as sdkTypes } from '../../util/sdkLoader';
import { checkPromoCode } from '../../util/api';
import { getBuyerRewards } from '../../util/capeswapMoney';
import { CODE_LINES, DEAL_KEY, dealSettings } from '../../util/capeswapDeals';
import {
  forgetPromoCode,
  formatPromoEndDate,
  getPromo,
  getPromoState,
  promoErrorReason,
  readRememberedPromoCode,
} from '../../util/heroDropPromo';
import { createSlug } from '../../util/urlHelpers';
import {
  isTransactionInitiateListingNotFoundError,
  isTransactionsTransitionInvalidTransition,
} from '../../util/errors';
import {
  PAYMENT_METHOD_CARD,
  PAYMENT_METHOD_KLARNA,
  getCheckoutPaymentOptions,
} from '../../transactions/paymentMethods';
import {
  getProcess,
  isStripePushPaymentMethod,
  BOOKING_PROCESS_NAME,
  NEGOTIATION_PROCESS_NAME,
  PURCHASE_PROCESS_NAME,
} from '../../transactions/transaction';

// Import shared components
import {
  H3,
  H4,
  NamedLink,
  OrderBreakdown,
  Page,
  PrimaryButton,
  TopbarSimplified,
} from '../../components';

// Session helpers file needs to be imported before other CheckoutPage modules that use it
import { clearData } from './CheckoutPageSessionHelpers';

import {
  bookingDatesMaybe,
  getBillingDetails,
  getFormattedTotalPrice,
  getShippingDetailsMaybe,
  getTransactionTypeData,
  hasDefaultPaymentMethod,
  hasTransactionPassedPendingPayment,
  processCheckoutWithPayment,
  processCheckoutWithPRBPayment,
  processCheckoutWithExpressPayment,
  setOrderPageInitialValues,
  completeCheckoutNavigation,
  STRIPE_PI_USER_ACTIONS_DONE_STATUSES,
} from './CheckoutPageTransactionHelpers.js';
import { getErrorMessages } from './ErrorMessages';
import { selectCartCount } from '../../ducks/cart.duck';

import StripePaymentForm from './StripePaymentForm/StripePaymentForm';
import DetailsSideCard from './DetailsSideCard';
import MobileListingImage from './MobileListingImage';
import MobileOrderBreakdown from './MobileOrderBreakdown';
// CapeSwap Delivery Heads-Up (9): the box it arrives in
import DeliveryHeadsUp from '../../components/CapeSwapFirsts/DeliveryHeadsUp';
import { glanceFacts } from '../../util/capeswapAtAGlanceCore';
import ShipAfterChoice from '../../components/CapeSwapFirsts/ShipAfterChoice';
// CapeSwap sealed item protection: the unboxing video promise on a factory sealed item
import SealedCheckoutBox, { SEALED_ACK_ID } from '../../components/CapeSwapSealed/SealedCheckoutBox';
import { GuaranteeProofLine } from '../../components/CapeSwapSealed/SealedListingNote';
import { sealedSettingsOf } from '../../ducks/capeswapSealed.duck';
import { isFactorySealed } from '../../util/capeswapSealedCore';
// CapeSwap Send as a gift (22 features, 10)
import GiftChoice, {
  EMPTY_GIFT,
  isGiftMessageBlocked,
} from '../../components/CapeSwapGift/GiftChoice';
import configFeatures22 from '../../config/configFeatures22';
import { useFeature22 } from '../../util/capeswapFeatures22';
import { cleanGiftMessage } from '../../util/capeswapGiftCore';
// CapeSwap Ships to my country (22 features, 12)
import { chooseBuyerCountry } from '../../util/capeswapShipsTo';
import { countriesOf, shipsToOf } from '../../util/capeswapShipsToCore';
import { pickupAreaOf } from '../../util/capeswapPickup';
import {
  OverBudgetNote,
  ShelfBudgetMeter,
  useOverBudgetHold,
} from '../../components/CapeSwapFirsts/ShelfBudget';
import { useShelfBudget } from '../../util/capeswapShelfBudget';
import ProtectorChoice, {
  useProtectorOffer,
} from '../../components/CapeSwapFirsts/ProtectorChoice';
import { LINE_ITEM_PROTECTOR } from '../../util/types';
import PromoCodeBox from './PromoCodeBox';
import RewardsChoice from '../../components/CapeSwapNew12/RewardsChoice';
import { usePremiumSettings, useRewardsBalance } from '../../util/capeswapRewards';
import { hasRewardsLine, rewardsUsedInCents } from '../../util/capeswapRewardsCore';

// CapeSwap faster checkout (Build 1, CHECKOUT_FAST)
import configBuying from '../../config/configCapeSwapBuying';
import { useBuying } from '../../util/capeswapBuying';
// Klarna at checkout (CHECKOUT_KLARNA)
import * as klarnaCore from '../../util/capeswapKlarnaCore';
import { klarnaBillingDetailsOf } from '../../util/capeswapKlarna';
import { useFamilyMode } from '../../util/capeswapFamilyMode';
// CapeSwap Apple Pay and Google Pay (Build 2)
import { fetchWalletAccount } from '../../util/capeswapWallets';
import {
  EXPRESS_PROBLEM_CARD_ONLY,
  keepsCardForLater,
} from '../../util/capeswapWalletsExpressCore';
import {
  addAddress,
  addressBookOf,
  addressFromFormValues,
  addressFromShippingDetails,
  addressToFormValues,
  defaultAddressOf,
  sameAddress,
  shipsToAddress,
} from '../../util/capeswapAddressBookCore';
import { changeAddressBook, checkShippingAddress } from '../../util/capeswapAddressBook';
import { usAddressNeedsFix } from '../../util/capeswapUsStates';
// Page moves happen at once for a buyer whose device is set to reduce motion
import { scrollBehaviorNow } from '../../util/capeswapMotion';
import CheckoutReview, { isSavedCardExpired } from './CheckoutReview';

import css from './CheckoutPage.module.css';
import { EVENTS, trackEvent } from '../../util/capeswapAnalytics';
import { antiScamRefusalOf } from '../../util/capeswapAntiScam';
import { showOrderRefusal } from './CheckoutPage.duck';

/**
 * Payment naming in checkout (three different concepts):
 * - checkoutPaymentMethod — catalog id from paymentMethods.js ('card', 'ideal', …)
 * - cardPaymentMode — card UX ('defaultCard' | 'replaceCard' | 'onetimeCardPayment')
 * - orderParams.paymentMethod — saved Stripe payment method id ('pm_…'), when using a saved card
 */

// Payment charge options
const ONETIME_PAYMENT = 'ONETIME_PAYMENT';
const PAY_AND_SAVE_FOR_LATER_USE = 'PAY_AND_SAVE_FOR_LATER_USE';
const USE_SAVED_CARD = 'USE_SAVED_CARD';

const paymentFlow = (cardPaymentMode, saveAfterOnetimePayment) => {
  // Payment mode could be 'replaceCard', but without explicit saveAfterOnetimePayment flag,
  // we'll handle it as one-time payment
  return cardPaymentMode === 'defaultCard'
    ? USE_SAVED_CARD
    : saveAfterOnetimePayment
    ? PAY_AND_SAVE_FOR_LATER_USE
    : ONETIME_PAYMENT;
};

const capitalizeString = s => `${s.charAt(0).toUpperCase()}${s.substr(1)}`;

const { Money } = sdkTypes;

/**
 * HeroDrop grand opening offer: the discount line of an order, if the order has one.
 * The server adds that line. The page only reads it.
 *
 * @param {Object} tx a transaction (a real one, or the price preview)
 * @returns {Object|null} the line item, or null
 */
const getPromoDiscountLine = tx =>
  (tx?.attributes?.lineItems || []).find(
    // CapeSwap deals (22 features, Batch 3): a seller's or a creator's code counts too
    item => CODE_LINES.includes(item.code) && !item.reversal
  ) || null;

/**
 * Prefix the properties of the chosen price variant as first level properties for the protected data of the transaction
 *
 * @example
 * const priceVariant = {
 *   name: 'something',
 * }
 *
 * will be returned as:
 * const priceVariant = {
 *   priceVariantName: 'something',
 * }
 *
 * @param {Object} priceVariant - The price variant object
 * @returns {Object} The price variant object with the properties prefixed with priceVariant*
 */
const prefixPriceVariantProperties = priceVariant => {
  if (!priceVariant) {
    return {};
  }

  const entries = Object.entries(priceVariant).map(([key, value]) => {
    return [`priceVariant${capitalizeString(key)}`, value];
  });
  return Object.fromEntries(entries);
};

/**
 * Construct orderParams object using pageData from session storage, shipping details, and optional payment params.
 * Note: This is used for both speculate transition and real transition
 *       - Speculate transition is called, when the the component is mounted. It's used to test if the data can go through the API validation
 *       - Real transition is made, when the user submits the StripePaymentForm.
 *
 * @param {Object} pageData data that's saved to session storage.
 * @param {Object} shippingDetails shipping address if applicable.
 * @param {Object} optionalPaymentParams (E.g. paymentMethod or setupPaymentMethodForSaving)
 * @param {Object} config app-wide configs. This contains hosted configs too.
 * @param {Object} transactionFieldProtectedData protectedData from transaction field configs
 * @param {string} [customerDefaultMessage] optional message saved to protectedData
 * @param {Object} [process] from getProcess()
 * @param {string} [checkoutPaymentMethod]
 * @returns orderParams.
 */
const getOrderParams = (
  pageData,
  shippingDetails,
  optionalPaymentParams,
  config,
  transactionFieldProtectedData,
  customerDefaultMessage,
  process,
  checkoutPaymentMethod = PAYMENT_METHOD_CARD
) => {
  const quantity = pageData.orderData?.quantity;
  const quantityMaybe = quantity ? { quantity } : {};
  const seats = pageData.orderData?.seats;
  const seatsMaybe = seats ? { seats } : {};
  const deliveryMethod = pageData.orderData?.deliveryMethod;
  const deliveryMethodMaybe = deliveryMethod ? { deliveryMethod } : {};
  const { listingType, unitType, priceVariants } = pageData?.listing?.attributes?.publicData || {};

  // price variant data for fixed duration bookings
  const priceVariantName = pageData.orderData?.priceVariantName;
  const priceVariantNameMaybe = priceVariantName ? { priceVariantName } : {};
  const priceVariant = priceVariants?.find(pv => pv.name === priceVariantName);
  const priceVariantMaybe = priceVariant ? prefixPriceVariantProperties(priceVariant) : {};

  const customerDefaultMessageMaybe = customerDefaultMessage ? { customerDefaultMessage } : {};
  // CapeSwap Add a Protector (13): the buyer ticked the protector on the listing page
  const protectorMaybe = pageData.orderData?.protector === true ? { protector: true } : {};
  // CapeSwap Bundle and save (7): the other listings bought in the same order. The server
  // checks and prices each one itself.
  const bundleIds = pageData.orderData?.bundleListingIds;
  const bundleMaybe =
    Array.isArray(bundleIds) && bundleIds.length > 0 ? { bundleListingIds: bundleIds } : {};
  // CapeSwap offers (Build 6), Send offer to Hearts: the listing page showed the seller's
  // private price. The server reads the price, and whether this buyer may have it, by itself.
  const heartsPriceMaybe =
    pageData.orderData?.capeswapHeartsPrice === true ? { capeswapHeartsPrice: true } : {};

  // Klarna at checkout (CHECKOUT_KLARNA): the order notes how it is paid only when that is not
  // a card. A card order is sent exactly as it always was; readers fall back to card.
  const checkoutPaymentMethodMaybe =
    checkoutPaymentMethod !== PAYMENT_METHOD_CARD ? { checkoutPaymentMethod } : {};

  const protectedDataMaybe = {
    protectedData: {
      ...getTransactionTypeData(listingType, unitType, config),
      ...checkoutPaymentMethodMaybe,
      ...deliveryMethodMaybe,
      ...shippingDetails,
      ...priceVariantMaybe,
      ...transactionFieldProtectedData,
      ...customerDefaultMessageMaybe,
    },
  };

  // Push payments (redirect): an example how to include paymentMethodTypes for push payment options. Unused by default.
  const pushPaymentMaybe = isStripePushPaymentMethod(process, checkoutPaymentMethod)
    ? { paymentMethodTypes: [checkoutPaymentMethod] }
    : {};

  // Note: Avoid misinterpreting the following logic as allowing arbitrary mixing of `quantity` and `seats`.
  // You can only pass either quantity OR seats and units to the orderParams object
  // Quantity represents the total booked units for the line item (e.g. days, hours).
  // When quantity is not passed, we pass seats and units.
  // If `bookingDatesMaybe` is provided, it determines `units`, and `seats` defaults to 1
  // (implying quantity = units)

  // These are the order parameters for the first payment-related transition
  // which is either initiate-transition or initiate-transition-after-enquiry
  const orderParams = {
    listingId: pageData?.listing?.id,
    ...deliveryMethodMaybe,
    ...quantityMaybe,
    ...seatsMaybe,
    ...bookingDatesMaybe(pageData.orderData?.bookingDates),
    ...priceVariantNameMaybe,
    ...protectorMaybe,
    ...bundleMaybe,
    ...heartsPriceMaybe,
    ...protectedDataMaybe,
    ...pushPaymentMaybe,
    ...optionalPaymentParams,
  };
  return orderParams;
};

// CapeSwap Add a Protector (13): does this order (or price preview) have the protector line?
const hasProtectorLine = tx =>
  !!tx?.attributes?.lineItems?.some(l => l.code === LINE_ITEM_PROTECTOR && !l.reversal);

// Klarna at checkout: how long "Save this address" may take before the buyer leaves for Klarna
const KLARNA_SAVE_WAIT_MS = 1500;

// Klarna at checkout (CHECKOUT_KLARNA): the price is always asked for with the card's step. A
// Klarna order costs exactly the same, and Klarna's own step only ever starts a real order. So
// what belongs to Klarna alone is left out of a price request.
const asPriceRequest = orderParams => {
  const { paymentMethodTypes, ...rest } = orderParams || {};
  if (!rest.protectedData || !('checkoutPaymentMethod' in rest.protectedData)) {
    return rest;
  }
  const { checkoutPaymentMethod, ...protectedData } = rest.protectedData;
  return { ...rest, protectedData };
};

const fetchSpeculatedTransactionIfNeeded = (
  orderParamsAsAsked,
  pageData,
  fetchSpeculatedTransaction,
  checkoutPaymentMethodAsAsked = PAYMENT_METHOD_CARD
) => {
  const orderParams = asPriceRequest(orderParamsAsAsked);
  const checkoutPaymentMethod =
    checkoutPaymentMethodAsAsked === PAYMENT_METHOD_KLARNA
      ? PAYMENT_METHOD_CARD
      : checkoutPaymentMethodAsAsked;
  const tx = pageData ? pageData.transaction : null;
  const pageDataListing = pageData.listing;
  const processName =
    tx?.attributes?.processName ||
    pageDataListing?.attributes?.publicData?.transactionProcessAlias?.split('/')[0];
  const process = processName ? getProcess(processName) : null;

  // If transaction has passed payment-pending state, speculated tx is not needed.
  const shouldFetchSpeculatedTransaction =
    !!pageData?.listing?.id &&
    !!pageData.orderData &&
    !!process &&
    !hasTransactionPassedPendingPayment(tx, process);

  if (shouldFetchSpeculatedTransaction) {
    const processAlias = pageData.listing.attributes.publicData?.transactionProcessAlias;
    const transactionId = tx ? tx.id : null;
    const { requestPaymentTransition } = process.getCheckoutPaymentTransitions(tx, {
      paymentProcessor: 'stripe',
      paymentMethod: checkoutPaymentMethod,
    });
    const isPrivileged = process.isPrivileged(requestPaymentTransition);

    fetchSpeculatedTransaction(
      orderParams,
      processAlias,
      transactionId,
      requestPaymentTransition,
      isPrivileged
    );
  }
};

/**
 * Load initial data for the page
 *
 * Since the data for the checkout is not passed in the URL (there
 * might be lots of options in the future), we must pass in the data
 * some other way. Currently the ListingPage sets the initial data
 * for the CheckoutPage's Redux store.
 *
 * For some cases (e.g. a refresh in the CheckoutPage), the Redux
 * store is empty. To handle that case, we store the received data
 * to window.sessionStorage and read it from there if no props from
 * the store exist.
 *
 * This function also sets of fetching the speculative transaction
 * based on this initial data.
 */
export const loadInitialDataForStripePayments = ({
  pageData,
  fetchSpeculatedTransaction,
  fetchStripeCustomer,
  config,
}) => {
  // Fetch currentUser with stripeCustomer entity
  // Note: since there's need for data loading in "componentWillMount" function,
  //       this is added here instead of loadData static function.
  fetchStripeCustomer();

  // Fetch speculated transaction for showing price in order breakdown
  // NOTE: if unit type is line-item/item, quantity needs to be added.
  // The way to pass it to checkout page is through pageData.orderData
  const shippingDetails = {};
  const optionalPaymentParams = {};
  const processName =
    pageData?.transaction?.attributes?.processName ||
    pageData?.listing?.attributes?.publicData?.transactionProcessAlias?.split('/')[0];
  const process = processName ? getProcess(processName) : null;
  const orderParams = getOrderParams(
    pageData,
    shippingDetails,
    optionalPaymentParams,
    config,
    {},
    undefined,
    process,
    PAYMENT_METHOD_CARD
  );

  fetchSpeculatedTransactionIfNeeded(
    orderParams,
    pageData,
    fetchSpeculatedTransaction,
    PAYMENT_METHOD_CARD
  );
};

const handleSubmit = (
  values,
  process,
  props,
  stripe,
  submitting,
  setSubmitting,
  promoCode,
  firstsChoices = {}
) => {
  // CapeSwap Apple Pay and Google Pay: a payment the buyer approved in a wallet's sheet comes
  // through here too, so its order is built exactly like a card order (the same shipping
  // address, the same total check, the same choices). "wallet" is { ev, amount, stripe }:
  // Stripe's event (its complete() closes the sheet), the amount the sheet showed, and Stripe.
  // With CHECKOUT_WALLETS_EXPRESS on it also has "elements": Stripe's newer button, which the
  // payment is then confirmed with.
  const wallet = values.wallet || null;
  if (submitting) {
    if (wallet) {
      wallet.ev.complete('fail');
    }
    return;
  }
  setSubmitting(true);

  const {
    history,
    config,
    routeConfiguration,
    speculatedTransaction,
    currentUser,
    stripeCustomerFetched,
    paymentIntent,
    dispatch,
    onInitiateOrder,
    onConfirmCardPayment,
    onConfirmRedirectPayment,
    onConfirmPayment,
    onSavePaymentMethod,
    onFetchTransaction,
    onSubmitCallback,
    pageData,
    setPageData,
    sessionStorageKey,
    transaction: reduxTransaction,
    transactionFieldConfigs = [],
    params: pathParams,
  } = props;
  const {
    card,
    message,
    cardPaymentMode,
    formValues,
    checkoutPaymentMethod = PAYMENT_METHOD_CARD,
  } = values;
  const { saveAfterOnetimePayment: saveAfterOnetimePaymentRaw } = formValues;

  const transactionFieldsProtectedData = {
    ...pickTransactionFieldsData(formValues, 'protected', true, transactionFieldConfigs),
  };

  // (a wallet's card cannot be saved as the buyer's default card)
  const saveAfterOnetimePayment =
    !wallet && Array.isArray(saveAfterOnetimePaymentRaw) && saveAfterOnetimePaymentRaw.length > 0;
  const selectedPaymentFlow = paymentFlow(cardPaymentMode, saveAfterOnetimePayment);
  const hasDefaultPaymentMethodSaved = hasDefaultPaymentMethod(stripeCustomerFetched, currentUser);
  const stripePaymentMethodId = hasDefaultPaymentMethodSaved
    ? currentUser?.stripeCustomer?.defaultPaymentMethod?.attributes?.stripePaymentMethodId
    : null;

  // Invariant: push methods never pair with USE_SAVED_CARD. The payment-method
  // picker already resets card mode to onetime when a push method is selected;
  // abort here if those states are still inconsistent.
  if (
    isStripePushPaymentMethod(process, checkoutPaymentMethod) &&
    selectedPaymentFlow === USE_SAVED_CARD
  ) {
    setSubmitting(false);
    return;
  }

  // If paymentIntent status is not waiting user action,
  // confirmCardPayment has been called previously.
  const hasPaymentIntentUserActionsDone =
    paymentIntent && STRIPE_PI_USER_ACTIONS_DONE_STATUSES.includes(paymentIntent.status);

  const listingSlug = pathParams?.slug || createSlug(pageData?.listing?.attributes?.title || '');
  const listingUuid = pageData?.listing?.id?.uuid || pathParams?.id;
  const checkoutPageReturnPath = pathByRouteName('CheckoutRedirectReturnPage', routeConfiguration, {
    id: listingUuid,
    slug: listingSlug,
  });
  const checkoutPageReturnUrl = `${config.marketplaceRootURL}${checkoutPageReturnPath}`;

  // Klarna at checkout (CHECKOUT_KLARNA): Klarna sends the buyer back to the order's own
  // "back from Klarna" page. The order's ID is known once the order is started.
  const isKlarnaPayment = !wallet && checkoutPaymentMethod === PAYMENT_METHOD_KLARNA;
  const klarnaReturnPathFor = orderId =>
    pathByRouteName('KlarnaReturnPage', routeConfiguration, { id: orderId });
  // The order this press started, if it got that far
  let klarnaOrderId = null;

  const requestPaymentParams = {
    pageData,
    speculatedTransaction,
    stripe: wallet?.stripe || stripe,
    card,
    billingDetails: getBillingDetails(formValues, currentUser),
    paymentIntent,
    hasPaymentIntentUserActionsDone,
    stripePaymentMethodId,
    process,
    onInitiateOrder,
    onConfirmCardPayment,
    onConfirmRedirectPayment,
    onConfirmPayment,
    onSavePaymentMethod,
    sessionStorageKey,
    stripeCustomer: currentUser?.stripeCustomer,
    isPaymentFlowUseSavedCard: selectedPaymentFlow === USE_SAVED_CARD,
    isPaymentFlowPayAndSaveCard: selectedPaymentFlow === PAY_AND_SAVE_FOR_LATER_USE,
    setPageData,
    checkoutPaymentMethod,
    checkoutPageReturnUrl,
    ...(isKlarnaPayment
      ? {
          klarnaReturnUrlFor: orderId =>
            `${config.marketplaceRootURL}${klarnaReturnPathFor(orderId)}`,
          klarnaBillingDetails: klarnaBillingDetailsOf(currentUser),
          // The order is started and the buyer is about to leave for Klarna
          beforeKlarnaRedirect: order => {
            klarnaOrderId = order?.id?.uuid || null;
            // CapeSwap faster checkout: "Save this address" is done now. This page is gone
            // by the time the buyer has paid. The save gets a moment to finish, and never
            // holds the payment up for longer than that.
            const saved = firstsChoices.onOrderPlaced
              ? firstsChoices.onOrderPlaced(formValues)
              : null;
            return saved && typeof saved.then === 'function'
              ? Promise.race([
                  saved.catch(() => {}),
                  new Promise(resolve => setTimeout(resolve, KLARNA_SAVE_WAIT_MS)),
                ])
              : undefined;
          },
        }
      : {}),
  };

  const shippingDetails = getShippingDetailsMaybe(formValues);
  // Note: optionalPaymentParams contains Stripe paymentMethod ('pm_…'),
  // but that can also be passed on Step 2
  // stripe.confirmCardPayment(stripe, { payment_method: stripePaymentMethodId })
  const optionalPaymentParams = isStripePushPaymentMethod(process, checkoutPaymentMethod)
    ? {}
    : selectedPaymentFlow === USE_SAVED_CARD && hasDefaultPaymentMethodSaved
    ? { paymentMethod: stripePaymentMethodId }
    : selectedPaymentFlow === PAY_AND_SAVE_FOR_LATER_USE
    ? { setupPaymentMethodForSaving: true }
    : {};

  // These are the order parameters for the first payment-related transition
  // which is either initiate-transition or initiate-transition-after-enquiry
  const baseOrderParams = getOrderParams(
    pageData,
    shippingDetails,
    optionalPaymentParams,
    config,
    transactionFieldsProtectedData,
    message,
    process,
    checkoutPaymentMethod
  );

  // Guard against listing price (or shipping/commission) changing between the
  // speculated breakdown and the real payment request.
  const breakdownTx =
    pageData?.transaction?.attributes?.lineItems?.length > 0
      ? pageData.transaction
      : speculatedTransaction;
  const payinTotal = breakdownTx?.attributes?.payinTotal;
  const expectedPayinTotalMaybe =
    typeof payinTotal?.amount === 'number' && payinTotal?.currency
      ? { expectedPayinTotal: { amount: payinTotal.amount, currency: payinTotal.currency } }
      : {};

  // CapeSwap Apple Pay and Google Pay: the wallet's sheet showed an amount. The order has to be
  // for exactly that amount. If the page's total is another one by now, nothing is started and
  // nothing is paid, and the buyer is told.
  if (wallet && wallet.amount !== payinTotal?.amount) {
    wallet.ev.complete('fail');
    setSubmitting(false);
    if (firstsChoices.onWalletProblem) {
      firstsChoices.onWalletProblem('totalChanged');
    }
    return;
  }

  // HeroDrop grand opening offer: ask for the discount only when the total on this page already
  // includes it. The server checks the code again by itself and compares its total with
  // expectedPayinTotal, so the buyer can never be charged an amount the page did not show.
  const hasDiscountOnPage = !!getPromoDiscountLine(breakdownTx);
  const promoCodeMaybe = promoCode && hasDiscountOnPage ? { promoCode } : {};

  // CapeSwap Add a Protector (13): the same rule. The protector is asked for only when the total
  // on this page includes it, so the buyer pays exactly what the page showed.
  const hasProtectorOnPage = hasProtectorLine(breakdownTx);
  const { protector: ignoredProtector, ...baseOrderParamsWithoutProtector } = baseOrderParams;

  // CapeSwap Pick Your Arrival (12): "Ship after" a day, for orders that are shipped. The
  // server checks the day again (server/api-util/capeswapFirsts/checkoutChoices.js).
  const shipAfterMaybe =
    firstsChoices.shipAfter && baseOrderParams.deliveryMethod === 'shipping'
      ? { shipAfter: firstsChoices.shipAfter }
      : {};

  // CapeSwap Send as a gift (22 features, 10): "This is a gift" and its message, for orders
  // that are shipped. The server checks both again (server/api-util/capeswapGift).
  const giftMessage = firstsChoices.gift?.isGift
    ? cleanGiftMessage(firstsChoices.gift.message, configFeatures22.giftMessageMax)
    : '';
  const giftMaybe =
    firstsChoices.gift?.isGift && baseOrderParams.deliveryMethod === 'shipping'
      ? { gift: true, ...(giftMessage ? { giftMessage } : {}) }
      : {};

  // CapeSwap Rewards (new 12, 12): the same rule. The rewards are asked for only when the total
  // on this page uses them. The server reads the balance and works out the amount again.
  const useRewardsMaybe = hasRewardsLine(breakdownTx?.attributes?.lineItems)
    ? { useRewards: true }
    : {};

  const orderParams = {
    ...baseOrderParamsWithoutProtector,
    ...(hasProtectorOnPage ? { protector: true } : {}),
    protectedData: {
      ...baseOrderParams.protectedData,
      ...shipAfterMaybe,
      ...giftMaybe,
      // CapeSwap sealed item protection: the buyer ticked the unboxing video box. The server
      // keeps it only on a factory sealed item, and saves the time on the order.
      ...(firstsChoices.sealedAck === true ? { capeswapSealed: true } : {}),
    },
    ...expectedPayinTotalMaybe,
    ...promoCodeMaybe,
    ...useRewardsMaybe,
  };

  // There are multiple XHR calls that needs to be made against Stripe API and Sharetribe Marketplace API on checkout with payments
  // (CapeSwap Apple Pay and Google Pay: a wallet takes the sequence of Sharetribe's Payment
  // Request Button guide, with the same order params. Stripe's newer button takes the same
  // steps and confirms the way Stripe's guide for that button says.)
  const checkout = wallet?.elements
    ? processCheckoutWithExpressPayment(orderParams, {
        ...requestPaymentParams,
        ev: wallet.ev,
        elements: wallet.elements,
      })
    : wallet
    ? processCheckoutWithPRBPayment(orderParams, { ...requestPaymentParams, ev: wallet.ev })
    : processCheckoutWithPayment(orderParams, requestPaymentParams);
  checkout
    .then(response => {
      setSubmitting(false);

      // CapeSwap Ships to my country (12): remember the country this order goes to
      if (firstsChoices.onShippedTo) {
        firstsChoices.onShippedTo(shippingDetails?.shippingDetails?.address?.country);
      }

      // HeroDrop: the code is used now. Stop filling it in at the next checkout.
      if (hasDiscountOnPage) {
        forgetPromoCode();
      }

      // CapeSwap faster checkout: the order is paid, so "Save this address" is done now
      // (for Klarna it was done just before the buyer left for Klarna's page)
      if (firstsChoices.onOrderPlaced && !isKlarnaPayment) {
        firstsChoices.onOrderPlaced(formValues);
      }

      // Klarna at checkout (CHECKOUT_KLARNA): Stripe normally takes the buyer to Klarna's page
      // and this line is never reached. If Stripe answered without leaving the page, the
      // order's "back from Klarna" page takes over: it reads how the payment stands.
      if (isKlarnaPayment) {
        const orderId = response?.transactionId?.uuid || klarnaOrderId;
        if (orderId) {
          history.replace(klarnaReturnPathFor(orderId));
          return;
        }
      }

      // Push payments (redirect): an example how to handle redirect return with push payment method.
      // Push/redirect methods never run Marketplace confirm-payment in this submit chain —
      // only request-payment + Stripe confirmPayment(return_url). Marketplace confirm happens
      // on CheckoutPageRedirectReturn (route mode return-after-redirect).
      //
      // Usual case: Stripe navigates to the bank/app and this .then never runs; the customer
      // lands on /checkout/return with Stripe's redirect_status + payment_intent_client_secret.
      // Fallback: Stripe's promise resolves in-page (no navigation, e.g. PI already past
      // confirm). Synthesize the same query params and replace to the return route so resume
      // / Marketplace confirm still run. Do not call completeCheckoutNavigation here.
      if (isStripePushPaymentMethod(process, checkoutPaymentMethod)) {
        const clientSecret =
          response?.paymentIntent?.client_secret ||
          pageData?.transaction?.attributes?.protectedData?.stripePaymentIntents?.default
            ?.stripePaymentIntentClientSecret;
        const search = clientSecret
          ? `?redirect_status=succeeded&payment_intent_client_secret=${encodeURIComponent(
              clientSecret
            )}`
          : '';
        history.replace({ pathname: checkoutPageReturnPath, search });
        return;
      }

      // Navigate to the TransactionPage to show the order details
      completeCheckoutNavigation({
        response,
        history,
        routeConfiguration,
        dispatch,
        onSubmitCallback,
      });
    })
    .catch(err => {
      console.error(err);
      // CapeSwap anti-scam layer 3: the card check stopped the payment before it was taken
      if (antiScamRefusalOf(err)?.kind === 'review' && dispatch) {
        dispatch(
          showOrderRefusal({ status: 403, statusText: err.statusText, name: 'Error' })
        );
      }
      // CapeSwap Apple Pay and Google Pay: the wallet's sheet is told that the payment did not
      // happen (it is told only once: this does nothing when it already knows)
      if (wallet) {
        wallet.ev.complete('fail');
        // A payment that stopped before Stripe was asked to confirm is explained next to the
        // button (a declined card has its own message, as with a typed card)
        if (err?.capeswapWalletProblem && firstsChoices.onWalletProblem) {
          firstsChoices.onWalletProblem(err.capeswapWalletProblem);
        }
      }
      setSubmitting(false);

      // Klarna at checkout (CHECKOUT_KLARNA): the order was started, and the hand-over to
      // Klarna failed. The order's "back from Klarna" page says so and offers to try again or
      // to pay with a card. (If the order never started, the page shows why, as for a card.)
      if (isKlarnaPayment && klarnaOrderId) {
        history.replace(klarnaReturnPathFor(klarnaOrderId));
        return;
      }

      // After process expiry (or if payment was already confirmed), confirm/initiate can fail with
      // invalid transition while checkout still holds a stale pending-payment transaction.
      if (!isTransactionsTransitionInvalidTransition(err)) {
        return;
      }

      const txId = pageData?.transaction?.id || reduxTransaction?.id;
      if (!txId || !onFetchTransaction) {
        return;
      }

      onFetchTransaction(txId)
        .then(tx => {
          if (process.hasPaymentExpired(tx)) {
            setPageData({ ...pageData, transaction: tx });
            clearData(sessionStorageKey);
          } else if (hasTransactionPassedPendingPayment(tx, process)) {
            // Confirm already succeeded earlier (e.g. network drop after Marketplace confirm).
            const orderDetailsPath = pathByRouteName('OrderDetailsPage', routeConfiguration, {
              id: tx.id.uuid,
            });
            setOrderPageInitialValues({}, routeConfiguration, dispatch);
            onSubmitCallback();
            // CapeSwap (fix #46): the "Order placed" analytics event (once per order)
            trackEvent(EVENTS.orderPlaced, tx.id.uuid);
            history.push(orderDetailsPath);
          }
        })
        .catch(() => {
          // Keep the generic confirm/initiate error UI from Redux.
        });
    });
};

const onStripeInitialized = (stripe, process, props) => {
  const { paymentIntent, onRetrievePaymentIntent, pageData } = props;
  const tx = pageData?.transaction || null;

  // We need to get up to date PI, if payment is pending but it's not expired.
  const shouldFetchPaymentIntent =
    stripe &&
    !paymentIntent &&
    tx?.id &&
    // (CapeSwap offers, Build 6: the payment of an accepted offer waits in its own state)
    [process?.states.PENDING_PAYMENT, process?.states.OFFER_PENDING_PAYMENT]
      .filter(Boolean)
      .includes(process?.getState(tx)) &&
    !process.hasPaymentExpired(tx);

  if (shouldFetchPaymentIntent) {
    const { stripePaymentIntentClientSecret } =
      tx.attributes.protectedData?.stripePaymentIntents?.default || {};

    // Fetch up to date PaymentIntent from Stripe
    onRetrievePaymentIntent({ stripe, stripePaymentIntentClientSecret });
  }
};

/**
 * A component that renders the checkout page with payment.
 *
 * @component
 * @param {Object} props
 * @param {boolean} props.scrollingDisabled - Whether the page should scroll
 * @param {string} props.speculateTransactionError - The error message for the speculate transaction
 * @param {propTypes.transaction} props.speculatedTransaction - The speculated transaction
 * @param {string} props.initiateOrderError - The error message for the initiate order
 * @param {string} props.confirmPaymentError - The error message for the confirm payment
 * @param {intlShape} props.intl - The intl object
 * @param {propTypes.currentUser} props.currentUser - The current user
 * @param {string} props.confirmCardPaymentError - The error message for the confirm card payment
 * @param {propTypes.paymentIntent} props.paymentIntent - The Stripe's payment intent
 * @param {boolean} props.stripeCustomerFetched - Whether the stripe customer has been fetched
 * @param {Object} props.pageData - The page data
 * @param {propTypes.listing} props.pageData.listing - The listing entity
 * @param {boolean} props.showListingImage - A boolean indicating whether images are enabled with this listing type
 * @param {propTypes.transaction} props.pageData.transaction - The transaction entity
 * @param {Object} props.pageData.orderData - The order data
 * @param {string} props.processName - The process name
 * @param {string} props.listingTitle - The listing title
 * @param {string} props.title - The title
 * @param {Function} props.onInitiateOrder - The function to initiate the order
 * @param {Function} props.onConfirmCardPayment - The function to confirm the card payment
 * @param {Function} props.onConfirmPayment - The function to confirm the payment after Stripe call is made
 * @param {Function} props.onFetchTransaction - The function to fetch an up-to-date transaction entity
 * @param {Function} props.onSavePaymentMethod - The function to save the payment method for later use
 * @param {Function} props.onSubmitCallback - The function to submit the callback
 * @param {propTypes.error} props.initiateOrderError - The error message for the initiate order
 * @param {propTypes.error} props.confirmPaymentError - The error message for the confirm payment
 * @param {propTypes.error} props.confirmCardPaymentError - The error message for the confirm card payment
 * @param {propTypes.paymentIntent} props.paymentIntent - The Stripe's payment intent
 * @param {boolean} props.stripeCustomerFetched - Whether the stripe customer has been fetched
 * @param {Object} props.config - The config
 * @param {Object} props.routeConfiguration - The route configuration
 * @param {Object} props.history - The history object
 * @param {Object} props.history.push - The push state function of the history object
 * @returns {JSX.Element}
 */
export const CheckoutPageWithPayment = props => {
  const [submitting, setSubmitting] = useState(false);
  // User friction #27: what's in the cart, for the way on after a sold-out error
  const cartCount = useSelector(selectCartCount);
  // CapeSwap (fix #46): the "Checkout started" analytics event, once per item and tab
  const checkoutListingId = props.pageData?.listing?.id?.uuid;
  useEffect(() => {
    if (checkoutListingId) {
      trackEvent(EVENTS.checkoutStarted, checkoutListingId);
    }
  }, [checkoutListingId]);
  // Initialized stripe library is saved to state - if it's needed at some point here too.
  const [stripe, setStripe] = useState(null);
  const [checkoutPaymentMethod, setCheckoutPaymentMethod] = useState(PAYMENT_METHOD_CARD);
  const prevCheckoutPaymentMethodRef = useRef(checkoutPaymentMethod);

  // HeroDrop grand opening offer: what the promo code box knows.
  // promoCode is the code the server accepted for this buyer (null when there is none).
  const [promoCode, setPromoCode] = useState(null);
  // CapeSwap Pick Your Arrival (12): the "Ship after" day, or null for "Ship now"
  const [shipAfter, setShipAfter] = useState(null);
  // CapeSwap Send as a gift (22 features, 10): the gift box and its message
  const giftOn = useFeature22('giftOrders');
  const dealBlockerOn = useFeature22('dealBlocker');
  const [gift, setGift] = useState(EMPTY_GIFT);
  const [giftStopped, setGiftStopped] = useState(false);
  // CapeSwap sealed item protection: the unboxing video box, on a factory sealed item while
  // the protection is on
  const sealedSettings = useSelector(sealedSettingsOf);
  const [sealedAck, setSealedAck] = useState(false);
  const [sealedStopped, setSealedStopped] = useState(false);
  // CapeSwap Ships to my country (22 features, 12)
  const shipsToOn = useFeature22('shipsTo');
  // CapeSwap deals (22 features, 14 and 28): the code box also takes a seller's or a
  // creator's code while those are switched on
  const shopCodesOn = useFeature22('shopSales');
  const creatorCodesOn = useFeature22('creatorCodes');
  // CapeSwap Add a Protector (13): the protector the buyer asked for last (at first, the
  // listing page's choice), and whether the price with that choice is on its way. The
  // checkbox shows what the price on the page includes.
  const protectorWantedRef = useRef(props.pageData?.orderData?.protector === true);
  const [protectorPending, setProtectorPending] = useState(false);
  // CapeSwap Rewards (new 12, 12): "Use my rewards" as the buyer asked last (off at first),
  // and whether the price with that choice is on its way
  const rewardsWantedRef = useRef(false);
  const [rewardsWanted, setRewardsWanted] = useState(false);
  const [rewardsPending, setRewardsPending] = useState(false);
  // The Premium settings with the Rewards switch, for "You'll earn $X back."
  const premiumSettings = usePremiumSettings();
  // CapeSwap Shelf Budget (11): the buyer's monthly budget and what's left
  const shelfBudget = useShelfBudget();
  const [promoChecking, setPromoChecking] = useState(false);
  // Why the last code was refused: { reason, notCharged } or null
  const [promoProblem, setPromoProblem] = useState(null);
  // A code the buyer copied earlier, to fill in for them
  const [promoSuggestion, setPromoSuggestion] = useState(null);
  // CapeSwap faster checkout (Build 1): on only while the server setting CHECKOUT_FAST is "true"
  const checkoutFastOn = useBuying('checkoutFast');
  // The review screen is left once the buyer presses "Change" on it
  const [reviewChanged, setReviewChanged] = useState(false);
  // Each press of "Change" tells the form which part to open and go to
  const [addressSignal, setAddressSignal] = useState(0);
  const [cardSignal, setCardSignal] = useState(0);
  // What the address fields start with, decided once
  const fastStartRef = useRef(null);
  // What the whole form starts with, decided once
  const fastInitialValuesRef = useRef(null);
  // A second Pay press while the first is on its way does nothing
  const submitLockRef = useRef(false);
  const pageProblemRef = useRef(null);
  // CapeSwap Apple Pay and Google Pay (Build 2): on only while the server setting
  // CHECKOUT_WALLETS is "true"
  const checkoutWalletsOn = useBuying('checkoutWallets');
  // ... and drawn by Stripe's newer Express Checkout Element only while the server setting
  // CHECKOUT_WALLETS_EXPRESS is "true" as well. Off: Stripe's older button, as before.
  const checkoutWalletsExpressOn = useBuying('checkoutWalletsExpress');
  // Klarna at checkout: on only while the server setting CHECKOUT_KLARNA is "true"
  const checkoutKlarnaOn = useBuying('checkoutKlarna');
  const familyModeOn = useFamilyMode();
  // The seller's Stripe account, which the wallet button needs: undefined until the server has
  // answered, null when there is no wallet button for this listing
  const [walletAccount, setWalletAccount] = useState(undefined);
  // What the buyer is told next to the wallet button ('totalChanged'), or null
  const [walletProblem, setWalletProblem] = useState(null);
  // The form hands over a function that opens the wallet's sheet (for "Buy anyway")
  const openWalletRef = useRef(null);

  const {
    scrollingDisabled,
    speculateTransactionError: speculateTransactionErrorFromStore,
    speculateTransactionInProgress,
    speculatedTransaction: speculatedTransactionMaybe,
    initiateOrderError: initiateOrderErrorFromStore,
    confirmPaymentError,
    intl,
    currentUser,
    confirmCardPaymentError,
    showListingImage,
    paymentIntent,
    retrievePaymentIntentError,
    stripeCustomerFetched,
    pageData,
    processName,
    listingTitle,
    title,
    transactionFieldConfigs = [],
    showTransactionFields,
    config,
    fetchSpeculatedTransaction,
    onRetrievePaymentIntent,
    onConfirmPayment,
    routeConfiguration,
    dispatch,
    onSubmitCallback,
    sessionStorageKey,
    history,
    setPageData,
  } = props;

  // CapeSwap Add a Protector (13): the protector the listing offers, while the feature is on
  const protectorOffer = useProtectorOffer(pageData?.listing);
  // Every new price asks for the protector the buyer chose last
  const withProtectorChoice = orderParams => {
    const { protector, ...rest } = orderParams;
    return protectorWantedRef.current ? { ...rest, protector: true } : rest;
  };
  // ... and "Use my rewards" as the buyer chose last (CapeSwap Rewards, new 12, 12)
  const withPriceChoices = orderParams => {
    const { useRewards, ...rest } = withProtectorChoice(orderParams);
    return rewardsWantedRef.current ? { ...rest, useRewards: true } : rest;
  };

  // HeroDrop grand opening offer: when the server refuses a promo code, that is an answer for
  // the promo code box, not a broken checkout. Such an error is taken out here, so the payment
  // form stays on the page (with everything the buyer typed) and the box shows the reason.
  const promoSpeculateReason = promoErrorReason(speculateTransactionErrorFromStore);
  const promoInitiateReason = promoErrorReason(initiateOrderErrorFromStore);
  const speculateTransactionError = promoSpeculateReason
    ? null
    : speculateTransactionErrorFromStore;
  const initiateOrderError = promoInitiateReason ? null : initiateOrderErrorFromStore;

  // Since the listing data is already given from the ListingPage
  // and stored to handle refreshes, it might not have the possible
  // deleted or closed information in it. If the transaction
  // initiate or the speculative initiate fail due to the listing
  // being deleted or closed, we should dig the information from the
  // errors and not the listing data.
  const listingNotFound =
    isTransactionInitiateListingNotFoundError(speculateTransactionError) ||
    isTransactionInitiateListingNotFoundError(initiateOrderError);

  const { listing, transaction, orderData } = pageData;
  const existingTransaction = ensureTransaction(transaction);
  // CapeSwap sealed item protection: this checkout is for a factory sealed item
  const sealedCheckout =
    sealedSettings.on &&
    processName === PURCHASE_PROCESS_NAME &&
    isFactorySealed(listing?.attributes?.publicData);

  // CapeSwap Apple Pay and Google Pay: ask the server once for the seller's Stripe account.
  // Nothing is asked while CHECKOUT_WALLETS is off.
  const walletListingId = listing?.id?.uuid;
  const walletBuyerId = currentUser?.id?.uuid;
  useEffect(() => {
    if (!checkoutWalletsOn || !walletListingId || !walletBuyerId) {
      return undefined;
    }
    let current = true;
    fetchWalletAccount(walletListingId).then(account => {
      if (current) {
        setWalletAccount(account);
      }
    });
    return () => {
      current = false;
    };
  }, [checkoutWalletsOn, walletListingId, walletBuyerId]);
  const speculatedTransaction = ensureTransaction(speculatedTransactionMaybe, {}, null);

  // If existing transaction has line-items, it has gone through one of the request-payment transitions.
  // Otherwise, we try to rely on speculatedTransaction for order breakdown data.
  const tx =
    existingTransaction?.attributes?.lineItems?.length > 0
      ? existingTransaction
      : speculatedTransaction;
  const timeZone = listing?.attributes?.availabilityPlan?.timezone;
  const transactionProcessAlias = listing?.attributes?.publicData?.transactionProcessAlias;
  const priceVariantName = tx.attributes.protectedData?.priceVariantName;

  const txBookingMaybe = tx?.booking?.id ? { booking: tx.booking, timeZone } : {};

  // Show breakdown only when (speculated?) transaction is loaded
  // (i.e. it has an id and lineItems)
  const breakdown =
    tx.id && tx.attributes.lineItems?.length > 0 ? (
      <OrderBreakdown
        className={css.orderBreakdown}
        userRole="customer"
        transaction={tx}
        {...txBookingMaybe}
        currency={config.currency}
        marketplaceName={config.marketplaceName}
        buyerRewards={getBuyerRewards(currentUser, tx.attributes.lineItems, {
          premium: premiumSettings,
        })}
        protectorType={listing?.attributes?.publicData?.protectorType}
        atCheckout
      />
    ) : null;

  const totalPrice =
    tx?.attributes?.lineItems?.length > 0 ? getFormattedTotalPrice(tx, intl) : null;

  const process = processName ? getProcess(processName) : null;
  const transitions = process?.transitions;
  const isPaymentExpired = process?.hasPaymentExpired(existingTransaction);

  // Allow showing page when currentUser is still being downloaded,
  // but show payment form only when user info is loaded.
  const showPaymentForm = !!(
    currentUser &&
    !listingNotFound &&
    !initiateOrderError &&
    !speculateTransactionError &&
    !retrievePaymentIntentError &&
    !isPaymentExpired
  );

  const firstImage = listing?.images?.length > 0 ? listing.images[0] : null;

  const listingLink = (
    <NamedLink
      name="ListingPage"
      params={{ id: listing?.id?.uuid, slug: createSlug(listingTitle) }}
    >
      <FormattedMessage id="CheckoutPage.errorlistingLinkText" />
    </NamedLink>
  );

  // User friction #27: when the item sold to someone else, back to the cart (where the rest
  // still waits), or on to shopping
  const soldOutNext =
    cartCount > 0 ? (
      <NamedLink name="CartPage">
        <FormattedMessage id="HeroDrop.checkout.soldOutBackToCart" />
      </NamedLink>
    ) : (
      <NamedLink name="SearchPage">
        <FormattedMessage id="HeroDrop.checkout.soldOutKeepShopping" />
      </NamedLink>
    );

  const errorMessages = getErrorMessages(
    listingNotFound,
    initiateOrderError,
    isPaymentExpired,
    retrievePaymentIntentError,
    speculateTransactionError,
    listingLink,
    soldOutNext,
    // CapeSwap faster checkout: a few words on top of "it sold", "it timed out", "signed out"
    // Klarna at checkout: an order that could not be started with Klarna says so
    {
      fast: checkoutFastOn && processName === PURCHASE_PROCESS_NAME,
      klarna: checkoutPaymentMethod === PAYMENT_METHOD_KLARNA,
    }
  );

  const isBooking = processName === BOOKING_PROCESS_NAME;
  const isPurchase = processName === PURCHASE_PROCESS_NAME;
  const isNegotiation = processName === NEGOTIATION_PROCESS_NAME;

  const txTransitions = existingTransaction?.attributes?.transitions || [];
  const hasInquireTransition = txTransitions.find(tr => tr.transition === transitions?.INQUIRE);
  const showInitialMessageInput = !hasInquireTransition && !isNegotiation;

  // Get first and last name of the current user and use it in the StripePaymentForm to autofill the name field
  const userName = currentUser?.attributes?.profile
    ? `${currentUser.attributes.profile.firstName} ${currentUser.attributes.profile.lastName}`
    : null;

  // If paymentIntent status is not waiting user action,
  // confirmCardPayment has been called previously.
  const hasPaymentIntentUserActionsDone =
    paymentIntent && STRIPE_PI_USER_ACTIONS_DONE_STATUSES.includes(paymentIntent.status);

  // If your marketplace works mostly in one country you can use initial values to select country automatically
  // e.g. {country: 'FI'}

  const askShippingDetails =
    orderData?.deliveryMethod === 'shipping' &&
    !hasTransactionPassedPendingPayment(existingTransaction, process);

  // ================ CapeSwap faster checkout (Build 1, CHECKOUT_FAST) ================ //

  const fastOn = checkoutFastOn && isPurchase;
  // An order that was already requested keeps its address (and its prices)
  const orderWasRequested = existingTransaction?.attributes?.lineItems?.length > 0;
  // CapeSwap Ships to my country (22 features, 12): the countries this listing ships to
  const shipsTo =
    shipsToOn && askShippingDetails ? shipsToOf(listing?.attributes?.publicData) : null;
  const shipsToCountries = shipsTo ? countriesOf(shipsTo) : null;
  const onlyCountry = shipsToCountries?.length === 1 ? shipsToCountries[0] : null;
  const privateData = currentUser?.attributes?.profile?.privateData;
  const addressBook = useMemo(() => (fastOn ? addressBookOf(privateData) : []), [
    fastOn,
    privateData,
  ]);

  // An order that was already started (for example the card was declined) keeps the address
  // it was started with. The address part then only shows it.
  const lockedAddress =
    fastOn && orderWasRequested && orderData?.deliveryMethod === 'shipping'
      ? addressFromShippingDetails(existingTransaction.attributes.protectedData?.shippingDetails)
      : null;

  // The address the fields start with: the buyer's default address, when this listing ships
  // there. It is decided once, when the buyer's account is known: a later change to the address
  // book must not wipe what the buyer typed.
  if (fastOn && askShippingDetails && currentUser?.id && !fastStartRef.current) {
    const savedDefault = defaultAddressOf(addressBook);
    const address = shipsToAddress(savedDefault, shipsToCountries) ? savedDefault : null;
    fastStartRef.current = {
      address,
      addressId: address?.id || null,
      // "Save this address" starts ticked on a first purchase (configCapeSwapBuying.js)
      saveTicked: addressBook.length === 0 && configBuying.addressBook.saveTickedAtFirst === true,
    };
  }
  const fastStart = fastOn && askShippingDetails ? fastStartRef.current : null;
  const hasLockedAddress = !!lockedAddress;

  // What the form starts with. With faster checkout it is decided once and kept: the form
  // starts over whenever its starting values change, and that would wipe what the buyer typed
  // (for example when a card is declined and the order's address can no longer change).
  if (fastOn && currentUser?.id && !fastInitialValuesRef.current) {
    if (askShippingDetails && fastStart) {
      fastInitialValuesRef.current = {
        name: userName,
        recipientName: userName,
        ...(onlyCountry ? { recipientCountry: onlyCountry } : {}),
        ...(fastStart.address ? addressToFormValues(fastStart.address) : {}),
        // Billing address same as shipping, unless the buyer unticks it
        sameAddressCheckbox: ['sameAddress'],
        ...(fastStart.saveTicked ? { capeswapSaveAddress: ['save'] } : {}),
      };
    } else if (hasLockedAddress) {
      // The page was opened again on an order that was already started
      fastInitialValuesRef.current = {
        name: userName,
        recipientName: userName,
        sameAddressCheckbox: ['sameAddress'],
      };
    }
  }
  const initialValuesForStripePayment = (fastOn && fastInitialValuesRef.current) || {
    name: userName,
    recipientName: userName,
  };

  const listingLocation = listing?.attributes?.publicData?.location;
  // CapeSwap (fix #21): the seller's business days to ship, for the arrival estimate under
  // the shipping address (the same days the item page's "Good to know" box shows)
  const arrivalShipDays = askShippingDetails
    ? glanceFacts({
        publicData: listing?.attributes?.publicData,
        price: listing?.attributes?.price,
        authorPublicData: listing?.author?.attributes?.profile?.publicData,
      }).ship?.days || null
    : null;
  const showPickUpLocation = isPurchase && orderData?.deliveryMethod === 'pickup';
  const showLocation = (isBooking || isNegotiation) && listingLocation?.address;

  const providerDisplayName = isNegotiation
    ? existingTransaction?.provider?.attributes?.profile?.displayName
    : listing?.author?.attributes?.profile?.displayName;

  // Check if the listing currency is compatible with Stripe for the specified transaction process.
  // This function validates the currency against the transaction process requirements and
  // ensures it is supported by Stripe, as indicated by the 'stripe' parameter.
  // If using a transaction process without any stripe actions, leave out the 'stripe' parameter.
  const currency =
    existingTransaction?.attributes?.payinTotal?.currency || listing?.attributes?.price?.currency;
  const isStripeCompatibleCurrency = isValidCurrencyForTransactionProcess(
    transactionProcessAlias,
    currency,
    'stripe'
  );

  // (Klarna at checkout: Klarna has its own choice above the card form, see klarnaForForm
  // below. It is never one of the entries of the card menu.)
  const checkoutPaymentOptions = getCheckoutPaymentOptions({
    process,
    currency,
  }).filter(option => option.value !== PAYMENT_METHOD_KLARNA);

  // ================ Klarna at checkout (CHECKOUT_KLARNA) ================ //

  // Klarna is a choice only for a plain new order that fits Klarna's rules: US dollars, shipped
  // (the form looks at the address's country), and a total in range. Not for an order that was
  // already started another way, such as a card that was declined or an accepted offer. The
  // server checks all of it again before a Klarna order starts.
  const klarnaOrderWaits = klarnaCore.isWaitingKlarnaStep(
    existingTransaction?.attributes?.lastTransition
  );
  const klarnaFit = klarnaCore.klarnaFits({
    on:
      checkoutKlarnaOn &&
      isPurchase &&
      showPaymentForm &&
      !!transitions?.REQUEST_KLARNA_PAYMENT &&
      (!existingTransaction?.id || klarnaOrderWaits),
    currency: tx?.attributes?.payinTotal?.currency,
    totalInCents: tx?.attributes?.payinTotal?.amount,
    deliveryMethod: orderData?.deliveryMethod,
    familyMode: familyModeOn,
  });
  const klarnaForForm = klarnaFit.ok
    ? { country: klarnaCore.countryOf(), waitMinutes: klarnaCore.waitMinutes() }
    : null;
  const klarnaOffered = !!klarnaForForm;
  const payingWithKlarna = klarnaOffered && checkoutPaymentMethod === PAYMENT_METHOD_KLARNA;
  // Klarna was picked and is no longer a choice (the total changed, say): back to the card
  useEffect(() => {
    if (!klarnaOffered && checkoutPaymentMethod === PAYMENT_METHOD_KLARNA && showPaymentForm) {
      setCheckoutPaymentMethod(PAYMENT_METHOD_CARD);
    }
  }, [klarnaOffered, checkoutPaymentMethod, showPaymentForm]);

  // When the customer switches checkout payment method (e.g. card → iDEAL), re-speculate
  // so the order breakdown / line items stay aligned with that method's transitions.
  // Skip the initial render — speculation for the default method already ran in loadInitialData.
  // Only depend on checkoutPaymentMethod: `process` / `pageData` / `config` change identity often
  // and would re-fire speculative initiate-privileged calls.
  useEffect(() => {
    if (prevCheckoutPaymentMethodRef.current === checkoutPaymentMethod) {
      return;
    }
    // Klarna at checkout: a Klarna order costs what the card order costs, so going to Klarna
    // or back asks for no new price
    const toOrFromKlarna = [prevCheckoutPaymentMethodRef.current, checkoutPaymentMethod].includes(
      PAYMENT_METHOD_KLARNA
    );
    prevCheckoutPaymentMethodRef.current = checkoutPaymentMethod;
    if (toOrFromKlarna) {
      return;
    }

    if (!process) {
      return;
    }
    const shippingDetails = {};
    const optionalPaymentParams = {};
    const orderParams = getOrderParams(
      pageData,
      shippingDetails,
      optionalPaymentParams,
      config,
      {},
      undefined,
      process,
      checkoutPaymentMethod
    );
    fetchSpeculatedTransactionIfNeeded(
      // HeroDrop: an applied promo code stays applied when the payment method changes
      withPriceChoices(promoCode ? { ...orderParams, promoCode } : orderParams),
      pageData,
      fetchSpeculatedTransaction,
      checkoutPaymentMethod
    );
  }, [checkoutPaymentMethod]); // eslint-disable-line react-hooks/exhaustive-deps

  // ================ HeroDrop grand opening offer: the promo code box ================ //

  // An order that was already requested keeps its prices: the code cannot change any more.
  const hasRequestedOrder = existingTransaction?.attributes?.lineItems?.length > 0;
  const promoDiscountLine = getPromoDiscountLine(tx);
  const previewHasDiscount = !!getPromoDiscountLine(speculatedTransaction);
  // True while the price on the page does not match the box yet (a new price is on its way).
  const promoOutOfSync = !hasRequestedOrder && !!promoCode !== previewHasDiscount;

  // Ask the server for the price again, with or without the code.
  const fetchPriceWithPromo = code => {
    if (!process) {
      return;
    }
    const orderParams = getOrderParams(
      pageData,
      {},
      {},
      config,
      {},
      undefined,
      process,
      checkoutPaymentMethod
    );
    fetchSpeculatedTransactionIfNeeded(
      withPriceChoices(code ? { ...orderParams, promoCode: code } : orderParams),
      pageData,
      fetchSpeculatedTransaction,
      checkoutPaymentMethod
    );
  };

  // "Apply": the server says whether this buyer may use the code. If yes, the effect below
  // fetches the new price. The server checks the code again each time it works out a price.
  const applyPromoCode = typedCode => {
    setPromoChecking(true);
    setPromoProblem(null);
    checkPromoCode({
      code: typedCode,
      transactionId: existingTransaction?.id?.uuid,
      // CapeSwap deals: a seller's code belongs to this listing's seller
      ...(shopCodesOn || creatorCodesOn ? { listingId: listing?.id?.uuid } : {}),
    })
      .then(result => {
        if (result?.valid === true) {
          setPromoCode(typedCode.trim().toUpperCase());
        } else {
          const reason = result?.reason || 'unknown';
          setPromoProblem({ reason });
          if (['invalid', 'expired', 'used'].includes(reason)) {
            // This buyer cannot use it: stop filling it in.
            forgetPromoCode();
          }
        }
      })
      .catch(() => {
        setPromoProblem({ reason: 'unknown' });
      })
      .then(() => {
        setPromoChecking(false);
      });
  };

  const removePromoCode = () => {
    setPromoCode(null);
    setPromoProblem(null);
    forgetPromoCode();
  };

  // On arrival: if the buyer copied the code or came through the grand opening bar,
  // fill it in and try it for them.
  useEffect(() => {
    if (!isPurchase || hasRequestedOrder) {
      return;
    }
    const remembered = readRememberedPromoCode();
    if (remembered) {
      setPromoSuggestion(remembered);
      applyPromoCode(remembered);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the price on the page in step with the box: after "Apply" fetch the price with the
  // discount, after "Remove" fetch it without. Waits while another price request is running.
  useEffect(() => {
    if (promoOutOfSync && !speculateTransactionInProgress && !speculateTransactionErrorFromStore) {
      fetchPriceWithPromo(promoCode);
    }
  }, [promoCode, promoOutOfSync, speculateTransactionInProgress]); // eslint-disable-line react-hooks/exhaustive-deps

  // The server refused the code while working out the price or while requesting the payment
  // (for example: the code was used in another tab a moment ago). Take the code off, say why,
  // and show the full price again. Nothing has been charged at this point.
  useEffect(() => {
    const reason = promoSpeculateReason || promoInitiateReason;
    if (!reason) {
      return;
    }
    setPromoProblem({ reason, notCharged: !!promoInitiateReason });
    setPromoCode(null);
    if (['invalid', 'expired', 'used'].includes(reason)) {
      forgetPromoCode();
    }
    fetchPriceWithPromo(null);
  }, [speculateTransactionErrorFromStore, initiateOrderErrorFromStore]); // eslint-disable-line react-hooks/exhaustive-deps

  // ================ CapeSwap Add a Protector (13) at checkout ================ //

  // Ticking or unticking the protector asks the server for the price again
  const onProtectorChange = wanted => {
    if (!process) {
      return;
    }
    protectorWantedRef.current = wanted;
    setProtectorPending(true);
    fetchPriceWithPromo(promoCode);
  };

  // The new price arrived (or no request was made): the checkbox follows the price again
  useEffect(() => {
    if (protectorPending && !speculateTransactionInProgress) {
      setProtectorPending(false);
    }
  }, [protectorPending, speculateTransactionInProgress]);

  const txHasProtector = hasProtectorLine(tx);

  // ================ CapeSwap Rewards (new 12, 12) at checkout ================ //

  // The buyer's balance, asked from the server once the page runs in the browser, only while
  // Rewards is on (nothing is asked while it is off)
  const rewardsBalance = useRewardsBalance(isPurchase && !!currentUser?.id);
  // Ticking or unticking "Use my rewards" asks the server for the price again
  const onRewardsChange = wanted => {
    if (!process) {
      return;
    }
    rewardsWantedRef.current = wanted;
    setRewardsWanted(wanted);
    setRewardsPending(true);
    fetchPriceWithPromo(promoCode);
  };
  useEffect(() => {
    if (rewardsPending && !speculateTransactionInProgress) {
      setRewardsPending(false);
    }
  }, [rewardsPending, speculateTransactionInProgress]);

  const txRewardsCents = rewardsUsedInCents(tx?.attributes?.lineItems);

  // CapeSwap Shelf Budget (11): what this order costs the buyer, in US cents
  const orderPayin = tx?.attributes?.payinTotal;
  const orderCents =
    orderPayin?.currency === 'USD' && Number.isInteger(orderPayin?.amount) ? orderPayin.amount : 0;
  // CapeSwap Send as a gift (10): a message with a phone number, an email, a link or a
  // pay-outside word is fixed first; nothing is paid until then
  const giftStopsPay = () => {
    if (giftOn && gift.isGift && isGiftMessageBlocked(gift.message, dealBlockerOn)) {
      setGiftStopped(true);
      if (typeof document !== 'undefined') {
        document.getElementById('capeswap-gift-message')?.focus();
      }
      return true;
    }
    return false;
  };
  // CapeSwap sealed item protection: nothing is paid before the unboxing video box is ticked
  const sealedStopsPay = () => {
    if (sealedCheckout && !sealedAck) {
      setSealedStopped(true);
      if (typeof document !== 'undefined') {
        document.getElementById(SEALED_ACK_ID)?.focus();
      }
      return true;
    }
    return false;
  };
  const submitOrder = values => {
    // CapeSwap Apple Pay and Google Pay: a wallet's sheet that is open is told when nothing is
    // paid (see handleSubmit)
    const walletEvent = values?.wallet?.ev || null;
    if (giftStopsPay() || sealedStopsPay()) {
      if (walletEvent) {
        walletEvent.complete('fail');
      }
      return undefined;
    }
    // CapeSwap faster checkout: a second press while the first is on its way does nothing
    if (fastOn && submitLockRef.current) {
      if (walletEvent) {
        walletEvent.complete('fail');
      }
      return undefined;
    }
    const setSubmittingAndLock = value => {
      submitLockRef.current = value;
      setSubmitting(value);
    };
    return handleSubmit(
      values,
      process,
      props,
      stripe,
      submitting,
      fastOn ? setSubmittingAndLock : setSubmitting,
      promoCode,
      {
        shipAfter,
        gift: giftOn ? gift : null,
        sealedAck: sealedCheckout && sealedAck,
        onWalletProblem: setWalletProblem,
        onShippedTo: shipsToOn
          ? country => country && dispatch(chooseBuyerCountry(country, 'address'))
          : null,
        // CapeSwap faster checkout: "Save this address" was ticked under a new address. It goes
        // into the buyer's address book (the first one becomes the default). A failed save
        // never touches the order.
        onOrderPlaced:
          fastOn && (askShippingDetails || lockedAddress)
            ? formValues => {
                const ticked =
                  Array.isArray(formValues?.capeswapSaveAddress) &&
                  formValues.capeswapSaveAddress.includes('save');
                // (after a card was declined and tried again, the order's own address)
                const address = addressFromFormValues(formValues) || lockedAddress;
                if (ticked && address && !addressBook.some(a => sameAddress(a, address))) {
                  // (returned so a Klarna order can give the save a moment before the buyer
                  // leaves for Klarna's page)
                  return dispatch(
                    changeAddressBook(book =>
                      addAddress(book, address, { makeDefault: book.length === 0 })
                    )
                  );
                }
                return undefined;
              }
            : null,
      }
    );
  };
  // CapeSwap Shelf Budget (11): before an order that goes over the budget, the payment waits
  // for "Buy anyway" or "Not now" on the "This puts you $40 over" note. It never stops one.
  const budgetHold = useOverBudgetHold({
    budget: shelfBudget,
    orderCents,
    enabled: isPurchase && !submitting,
    submit: submitOrder,
  });

  const showProtectorChoice =
    isPurchase && showPaymentForm && !!protectorOffer && (!hasRequestedOrder || txHasProtector);
  // CapeSwap Rewards: shown with a balance to use (or on an order that already used some)
  const showRewardsChoice =
    isPurchase &&
    showPaymentForm &&
    config.currency === 'USD' &&
    !!rewardsBalance &&
    !rewardsBalance.failed &&
    (hasRequestedOrder ? txRewardsCents > 0 : rewardsBalance.balanceCents > 0);

  const promoState = getPromoState();
  const showPromoBox =
    isPurchase &&
    showPaymentForm &&
    (hasRequestedOrder
      ? !!promoDiscountLine
      : promoState !== 'off' || shopCodesOn || creatorCodesOn);
  const promoBusy = promoChecking || promoOutOfSync;
  const txNotes = tx.attributes.protectedData;
  const promoAppliedCode =
    promoDiscountLine && !promoBusy
      ? promoCode ||
        (promoDiscountLine.code === LINE_ITEM_GRAND_OPENING_DISCOUNT
          ? txNotes?.heroDropPromo?.code || getPromo().code
          : txNotes?.[DEAL_KEY]?.code || null)
      : null;
  const promoSaving = promoDiscountLine
    ? formatMoney(
        intl,
        new Money(
          Math.abs(promoDiscountLine.lineTotal.amount),
          promoDiscountLine.lineTotal.currency
        )
      )
    : null;

  // ================ CapeSwap faster checkout (Build 1): the review screen ================ //

  const savedCard = hasDefaultPaymentMethod(stripeCustomerFetched, currentUser)
    ? currentUser.stripeCustomer.defaultPaymentMethod
    : null;
  // A returning buyer with a saved card and a saved address gets the short review screen,
  // until they press "Change" on it. An order that was already started shows the form: only
  // while Pay is at work (the order is started halfway through it) the review screen stays,
  // so the page does not jump under the buyer.
  const reviewOpen = askShippingDetails || submitting;
  const reviewStart = fastOn && reviewOpen ? fastStartRef.current : null;
  const reviewAddress = reviewStart?.addressId
    ? addressBook.find(a => a.id === reviewStart.addressId) || reviewStart.address
    : null;
  const reviewMode =
    fastOn &&
    showPaymentForm &&
    reviewOpen &&
    !reviewChanged &&
    !!reviewAddress &&
    // (a saved address without its state or a 5-digit ZIP code shows the address form, to fix it)
    !usAddressNeedsFix(reviewAddress) &&
    !!savedCard &&
    !isSavedCardExpired(savedCard.attributes?.card);

  const fastForForm = fastOn
    ? {
        addressBook,
        initialAddressId: fastStart?.addressId || null,
        reviewMode,
        lockedAddress,
        addressSignal,
        cardSignal,
        accountName: userName,
        onlyCountry,
        onChangeAddressBook: change => dispatch(changeAddressBook(change)),
        onCheckAddress: checkShippingAddress,
      }
    : null;

  // The item that sold, the checkout that timed out: brought into view, because the buyer may
  // have pressed Pay far from where the message shows
  const pageProblemShown = fastOn && (!!initiateOrderError || !!isPaymentExpired);
  useEffect(() => {
    if (pageProblemShown && pageProblemRef.current && pageProblemRef.current.scrollIntoView) {
      pageProblemRef.current.scrollIntoView({ block: 'center', behavior: scrollBehaviorNow() });
    }
  }, [pageProblemShown]);

  // A saved card that did not go through: the review screen opens up, so the card can be seen
  // and another one picked
  useEffect(() => {
    if (fastOn && confirmCardPaymentError) {
      setReviewChanged(true);
    }
  }, [fastOn, confirmCardPaymentError]);

  // No paying while the payment is on its way, a promo code is being checked or the price
  // refreshes (the same rule the form's own button follows)
  const payBusy = submitting || promoBusy || protectorPending || rewardsPending;

  // ================ CapeSwap Apple Pay and Google Pay (Build 2) ================ //

  // The total the wallet shows and charges: the order total on this page
  const walletPayin = tx?.attributes?.lineItems?.length > 0 ? tx.attributes.payinTotal : null;
  // A press on the wallet button goes through what a press on Pay goes through, before the
  // wallet's sheet opens. false: the sheet stays closed.
  const walletBeforeOpen = () => {
    setWalletProblem(null);
    if (payBusy || (fastOn && submitLockRef.current) || giftStopsPay()) {
      return false;
    }
    // An order that was started with a typed card and "Save this card" keeps its card for
    // later. A wallet's card is never saved, so that order is finished with a card, and the
    // buyer is told so before any wallet opens. (Both of Stripe's buttons.)
    if (
      keepsCardForLater(paymentIntent) ||
      keepsCardForLater(confirmCardPaymentError?.payment_intent)
    ) {
      setWalletProblem(EXPRESS_PROBLEM_CARD_ONLY);
      return false;
    }
    // CapeSwap Shelf Budget (11): the "This puts you $40 over" note comes first. "Buy anyway"
    // then opens the sheet.
    return !budgetHold.holdsWallet(() => {
      if (openWalletRef.current) {
        openWalletRef.current();
      }
    });
  };
  // The buyer approved the payment in the wallet's sheet: the order is placed the way the card
  // form places it, with the address and everything else that is in the form
  // ("elements" comes along only from Stripe's newer button)
  const onWalletPaymentMethod = (ev, stripeInstance, formValues, amount, elements) => {
    const typed = formValues || {};
    submitOrder({
      message: typed.initialMessage ? typed.initialMessage.trim() : null,
      card: null,
      formId: 'CheckoutPagePaymentForm',
      formValues: typed,
      cardPaymentMode: 'onetimeCardPayment',
      checkoutPaymentMethod: PAYMENT_METHOD_CARD,
      wallet: { ev, amount, stripe: stripeInstance, ...(elements ? { elements } : {}) },
    });
  };
  const walletsForForm =
    checkoutWalletsOn && showPaymentForm
      ? {
          beforeOpen: walletBeforeOpen,
          registerOpen: open => {
            openWalletRef.current = open;
          },
          problem: walletProblem,
          // Which of Stripe's two buttons is drawn
          express: checkoutWalletsExpressOn,
        }
      : null;
  // Wide screens: a Pay button under the total in the order summary, which stays in view while
  // the page scrolls. It presses the form's own Pay (the form="…" attribute).
  const summaryPayButton =
    fastOn && showPaymentForm && !hasPaymentIntentUserActionsDone && !confirmPaymentError ? (
      <PrimaryButton
        type="submit"
        form="CheckoutPagePaymentForm-form"
        className={css.fastSummaryButton}
        inProgress={payBusy}
        disabled={payBusy || !totalPrice}
      >
        {payingWithKlarna ? (
          <FormattedMessage id="HeroDrop.checkoutKlarna.continue" />
        ) : totalPrice ? (
          <FormattedMessage id="HeroDrop.checkoutFast.pay" values={{ totalPrice }} />
        ) : (
          <FormattedMessage id="HeroDrop.checkoutFast.payNoTotal" />
        )}
      </PrimaryButton>
    ) : null;

  // Render an error message if the listing is using a non Stripe supported currency
  // and is using a transaction process with Stripe actions (default-booking or default-purchase)
  if (!isStripeCompatibleCurrency) {
    return (
      <Page title={title} scrollingDisabled={scrollingDisabled}>
        <TopbarSimplified />
        <div className={css.contentContainer}>
          <section className={css.incompatibleCurrency}>
            <H4 as="h1" className={css.heading}>
              <FormattedMessage id="CheckoutPage.incompatibleCurrency" />
            </H4>
          </section>
        </div>
      </Page>
    );
  }

  return (
    <Page title={title} scrollingDisabled={scrollingDisabled}>
      <TopbarSimplified />
      <div className={css.contentContainer}>
        <MobileListingImage
          listingTitle={listingTitle}
          author={listing?.author}
          firstImage={firstImage}
          layoutListingImageConfig={config.layout.listingImage}
          showListingImage={showListingImage}
        />
        <main className={css.orderFormContainer}>
          <div className={css.headingContainer}>
            <H3 as="h1" className={css.heading}>
              {title}
            </H3>
            <H4 as="h2" className={css.detailsHeadingMobile}>
              <FormattedMessage id="CheckoutPage.listingTitle" values={{ listingTitle }} />
            </H4>
          </div>
          <MobileOrderBreakdown
            speculateTransactionErrorMessage={errorMessages.speculateTransactionErrorMessage}
            breakdown={breakdown}
            priceVariantName={priceVariantName}
          />
          {orderData?.deliveryMethod === 'shipping' ? (
            <DeliveryHeadsUp listing={listing} className={css.firstsHeadsUp} />
          ) : null}
          <section className={css.paymentContainer}>
            {fastOn ? (
              <div ref={pageProblemRef}>
                {errorMessages.initiateOrderErrorMessage}
                {errorMessages.listingNotFoundErrorMessage}
                {errorMessages.speculateErrorMessage}
                {errorMessages.retrievePaymentIntentErrorMessage}
                {errorMessages.paymentExpiredMessage}
              </div>
            ) : (
              <>
                {errorMessages.initiateOrderErrorMessage}
                {errorMessages.listingNotFoundErrorMessage}
                {errorMessages.speculateErrorMessage}
                {errorMessages.retrievePaymentIntentErrorMessage}
                {errorMessages.paymentExpiredMessage}
              </>
            )}

            {/* CapeSwap faster checkout: the short review screen of a returning buyer */}
            {reviewMode ? (
              <CheckoutReview
                address={reviewAddress}
                card={savedCard.attributes.card}
                disabled={submitting}
                onChangeAddress={() => {
                  setReviewChanged(true);
                  setAddressSignal(n => n + 1);
                }}
                onChangeCard={() => {
                  setReviewChanged(true);
                  setCardSignal(n => n + 1);
                }}
              />
            ) : null}

            {isPurchase && showPaymentForm ? <ShelfBudgetMeter budget={shelfBudget} /> : null}

            {showProtectorChoice ? (
              <ProtectorChoice
                id="CheckoutPage.protector"
                offer={protectorOffer}
                checked={protectorPending ? protectorWantedRef.current : txHasProtector}
                onChange={onProtectorChange}
                busy={protectorPending}
                disabled={
                  submitting ||
                  hasRequestedOrder ||
                  protectorPending ||
                  rewardsPending ||
                  speculateTransactionInProgress
                }
              />
            ) : null}

            {showRewardsChoice ? (
              <RewardsChoice
                id="CheckoutPage.useRewards"
                balanceCents={rewardsBalance.balanceCents}
                usedCents={txRewardsCents}
                checked={rewardsPending ? rewardsWanted : txRewardsCents > 0}
                wanted={rewardsWanted}
                onChange={onRewardsChange}
                busy={rewardsPending}
                locked={hasRequestedOrder}
                disabled={
                  submitting || protectorPending || rewardsPending || speculateTransactionInProgress
                }
              />
            ) : null}

            {showPaymentForm && processName === PURCHASE_PROCESS_NAME ? (
              // Sealed item protection (Fix 6): claims need proof
              <GuaranteeProofLine />
            ) : null}

            {showPaymentForm && sealedCheckout ? (
              <SealedCheckoutBox
                checked={sealedAck}
                onChange={value => {
                  setSealedStopped(false);
                  setSealedAck(value);
                }}
                disabled={submitting || hasRequestedOrder}
                showError={sealedStopped}
              />
            ) : null}

            {showPaymentForm && orderData?.deliveryMethod === 'shipping' ? (
              <ShipAfterChoice
                value={shipAfter}
                onChange={setShipAfter}
                disabled={submitting || hasRequestedOrder}
              />
            ) : null}

            {showPaymentForm && orderData?.deliveryMethod === 'shipping' ? (
              <GiftChoice
                value={gift}
                onChange={value => {
                  setGiftStopped(false);
                  setGift(value);
                }}
                disabled={submitting || hasRequestedOrder}
                showError={giftStopped}
              />
            ) : null}

            {showPromoBox ? (
              <PromoCodeBox
                appliedCode={promoAppliedCode}
                saving={promoSaving}
                checking={promoBusy}
                errorReason={promoProblem?.reason}
                notCharged={promoProblem?.notCharged}
                suggestedCode={promoSuggestion}
                endDate={formatPromoEndDate(intl)}
                minOrder={formatMoney(
                  intl,
                  new Money(dealSettings.creatorCodeMinOrderCents, config.currency)
                )}
                locked={hasRequestedOrder}
                onApply={applyPromoCode}
                onRemove={removePromoCode}
              />
            ) : null}

            {showPaymentForm ? (
              <StripePaymentForm
                className={css.paymentForm}
                onSubmit={budgetHold.onSubmit}
                // HeroDrop: no paying while a promo code is being checked or the price refreshes
                // (CapeSwap Add a Protector (13): also while the price with or without the
                // protector is on its way)
                inProgress={payBusy}
                formId="CheckoutPagePaymentForm"
                providerDisplayName={providerDisplayName}
                showInitialMessageInput={showInitialMessageInput}
                initialValues={initialValuesForStripePayment}
                initiateOrderError={initiateOrderError}
                confirmCardPaymentError={confirmCardPaymentError}
                confirmPaymentError={confirmPaymentError}
                hasHandledCardPayment={hasPaymentIntentUserActionsDone}
                loadingData={!stripeCustomerFetched}
                defaultPaymentMethod={
                  hasDefaultPaymentMethod(stripeCustomerFetched, currentUser)
                    ? currentUser.stripeCustomer.defaultPaymentMethod
                    : null
                }
                paymentIntent={paymentIntent}
                onStripeInitialized={stripe => {
                  setStripe(stripe);
                  return onStripeInitialized(stripe, process, props);
                }}
                askShippingDetails={askShippingDetails}
                showPickUpLocation={showPickUpLocation}
                showLocation={showLocation}
                listingLocation={listingLocation}
                // CapeSwap Local pickup (22 features, 9): the public pickup area
                pickupArea={pickupAreaOf(listing)}
                totalPrice={totalPrice}
                locale={config.localization.locale}
                stripePublishableKey={config.stripe.publishableKey}
                marketplaceName={config.marketplaceName}
                processName={processName}
                isFuzzyLocation={config.maps.fuzzy.enabled}
                transactionFieldConfigs={transactionFieldConfigs}
                showTransactionFields={showTransactionFields}
                checkoutPaymentOptions={checkoutPaymentOptions}
                checkoutPaymentMethod={
                  payingWithKlarna
                    ? PAYMENT_METHOD_KLARNA
                    : checkoutPaymentMethod === PAYMENT_METHOD_KLARNA
                    ? PAYMENT_METHOD_CARD
                    : checkoutPaymentMethod
                }
                onCheckoutPaymentMethodChange={setCheckoutPaymentMethod}
                // Klarna at checkout: null while CHECKOUT_KLARNA is off or the order does not
                // fit, and then nothing in the form changes
                klarna={klarnaForForm}
                arrivalShipDays={arrivalShipDays}
                arrivalShipAfter={shipAfter}
                shipsTo={shipsTo}
                // CapeSwap faster checkout: null while CHECKOUT_FAST is off
                fast={fastForForm}
                // CapeSwap Apple Pay and Google Pay: nothing is passed while CHECKOUT_WALLETS is
                // off. The last four names are those of Sharetribe's Payment Request Button guide.
                {...(walletsForForm
                  ? {
                      wallets: walletsForForm,
                      payinTotal: walletPayin,
                      stripeCountry: config.stripe.country,
                      providerStripeAccountId: walletAccount,
                      onPRBPaymentMethod: onWalletPaymentMethod,
                    }
                  : {})}
              />
            ) : null}

            {budgetHold.isHeld ? (
              <OverBudgetNote
                budget={shelfBudget}
                orderCents={orderCents}
                onBuyAnyway={budgetHold.onBuyAnyway}
                onNotNow={budgetHold.onNotNow}
              />
            ) : null}
          </section>
        </main>

        <DetailsSideCard
          listing={listing}
          listingTitle={listingTitle}
          priceVariantName={priceVariantName}
          author={listing?.author}
          firstImage={firstImage}
          layoutListingImageConfig={config.layout.listingImage}
          speculateTransactionErrorMessage={errorMessages.speculateTransactionErrorMessage}
          isInquiryProcess={false}
          processName={processName}
          breakdown={breakdown}
          showListingImage={showListingImage}
          intl={intl}
          // CapeSwap faster checkout: the summary stays in view while the page scrolls, with
          // a Pay button under the total
          fast={fastOn}
          footer={summaryPayButton}
        />
      </div>
    </Page>
  );
};

export default CheckoutPageWithPayment;
