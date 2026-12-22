import React, { useEffect, useCallback, useRef, useState } from 'react';
import { useDispatch, useSelector, shallowEqual } from 'react-redux';
import { useHistory } from 'react-router-dom';
import classNames from 'classnames';

import appSettings from '../../config/settings.js';
import { useConfiguration } from '../../context/configurationContext';
import { useRouteConfiguration } from '../../context/routeConfigurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { createResourceLocatorString, findRouteByRouteName } from '../../util/routes';
import {
  LINE_ITEM_OFFER,
  LINE_ITEM_REQUEST,
  LISTING_UNIT_TYPES,
  propTypes,
} from '../../util/types';
import { timestampToDate } from '../../util/dates';
import { createSlug } from '../../util/urlHelpers';
import { requireListingImage } from '../../util/configHelpers';
import { getCurrentUserTypeRoles, hasPermissionToViewData } from '../../util/userHelpers.js';
import { userDisplayNameAsString } from '../../util/data';
import { getBuyerRewards } from '../../util/capeswapMoney';
import { usePremiumSettings } from '../../util/capeswapRewards';
import { isUndone as isUndoneOrder } from '../../util/capeswapRewardsCore';
import { useFeature22 } from '../../util/capeswapFeatures22';
import { usePayoutFromVersion } from '../../util/capeswapLaunchBasics';
import { isNewFlowOrder } from '../../util/capeswapPayoutAfterDeliveryCore';
import { findOffsite } from '../../util/capeswapDealBlockerCore';
import { chatClosedBeforePayment } from '../../util/capeswapChatAfterPayment';
import { standingOf as offerStandingOf } from '../../util/capeswapOffersCore';
import { checkoutValuesForOffer } from '../../util/capeswapOffers';
import configFeatures22 from '../../config/configFeatures22';
import { isMobileSafari } from '../../util/userAgent';

import {
  INQUIRY_PROCESS_NAME,
  TX_TRANSITION_ACTOR_CUSTOMER as CUSTOMER,
  TX_TRANSITION_ACTOR_PROVIDER as PROVIDER,
  resolveLatestProcessName,
  getProcess,
  isBookingProcess,
  NEGOTIATION_PROCESS_NAME,
  OFFER,
  isPurchaseProcess,
  PURCHASE_PROCESS_NAME,
  isInquiryProcess,
  DOWNLOAD_PROCESS_NAME,
  isDownloadProcess,
} from '../../transactions/transaction';

import { getMarketplaceEntities } from '../../ducks/marketplaceData.duck';
import { isScrollingDisabled, manageDisableScrolling } from '../../ducks/ui.duck';
import { initializeCardPaymentData } from '../../ducks/stripe.duck.js';
// Klarna at checkout (CHECKOUT_KLARNA)
import { isWaitingKlarnaStep } from '../../util/capeswapKlarnaCore';
import { removeBoughtItemFromCart } from '../../ducks/cart.duck';
import { markChatSeen } from '../../ducks/user.duck';
import { seenOf, seenTimeToSave } from '../../util/capeswapUnreadChat';
import configCapeSwapTrust from '../../config/configCapeSwapTrust';
import { isReviewAnswersOn, reviewParamsFromAnswer } from '../../util/capeswapReviewAnswers';

import {
  H4,
  IconSpinner,
  NamedLink,
  NamedRedirect,
  Page,
  UserDisplayName,
  OrderBreakdown,
  OrderPanel,
  LayoutSingleColumn,
} from '../../components';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';
import VerifyEmailReminder from '../../components/VerifyEmailReminder/VerifyEmailReminder';
// CapeSwap Local pickup (22 features, 9): loaded here, before this page's own parts, so the
// pickup style file keeps the same place in every page bundle (the build fails on a clash)
import '../../components/CapeSwapPickup/PickupNotes';

import { getStateData } from './TransactionPage.stateData';
import ActionButtons, {
  ACTION_BUTTON_1_ID,
  ACTION_BUTTON_2_ID,
  ACTION_BUTTON_3_ID,
} from './ActionButtons/ActionButtons';
import RequestQuote from './RequestQuote/RequestQuote';
import Offer from './Offer/Offer';
import TransactionFields from './TransactionFields/TransactionFields.js';
import ActivityFeed from './ActivityFeed/ActivityFeed';
import FileAttachments from './FileAttachments/FileAttachments';
import DisputeModal from './DisputeModal/DisputeModal';
import { isAntiSwapValue, itemCentsOf } from '../../util/capeswapAntiSwapCore';
import ShipModal from './ShipModal/ShipModal';
import labelsCore from '../../util/capeswapLabelsCore';
import { SHIP_PHOTO_ELEMENT_ID } from '../../components/CapeSwapSellerReliability/ShipPhotoProof';
import { useReliability } from '../../util/capeswapSellerReliability';
import { needsShipPhoto, shipPhotoOf } from '../../util/capeswapShipPhotoCore';
import ReportModal from './ReportModal/ReportModal';
import ReviewModal from './ReviewModal/ReviewModal';
import RequestChangesModal from './RequestChangesModal/RequestChangesModal';
import MakeCounterOfferModal from './MakeCounterOfferModal/MakeCounterOfferModal';
import SendMessageForm from './SendMessageForm/SendMessageForm';
import TransactionPanel from './TransactionPanel/TransactionPanel';
// CapeSwap sealed item protection: box photos, the return steps and the buyer's record
import SealedOrderPanel, {
  boxPhotosMissing,
  showBoxPhotos,
  packingPhotosMissing,
  showPackingPhotos,
} from '../../components/CapeSwapSealed/SealedOrderPanel';
import { antiScamOf, sealedSettingsOf } from '../../ducks/capeswapSealed.duck';
import { shipLabelStateOf, useProtection } from '../../util/capeswapProtection';
import { showLabelCard } from '../../components/CapeSwapLabels/LabelCard';
import { isClaimsTx, isClaimFormRefusal } from '../../util/capeswapSealed';
import configSealedProtection from '../../config/configSealedProtection';
import { isFactorySealed } from '../../util/capeswapSealedCore';

import {
  makeTransition,
  sendMessage,
  sendReview,
  fetchMoreMessages,
  refreshMessagesThunk,
  MESSAGES_REFRESH_MS,
  fetchTimeSlots,
  fetchTransactionLineItems,
  uploadFile,
  clearUploadedFiles,
  selectFileUploads,
  downloadFile,
} from './TransactionPage.duck';
import css from './TransactionPage.module.css';

const MAX_MOBILE_SCREEN_WIDTH = 1023;
const SEND_MESSAGE_FORM_ID = 'TransactionPanel.SendMessageForm';

// Submit dispute and close the review modal
const onDisputeOrder = (
  currentTransactionId,
  transitionName,
  onTransition,
  setDisputeSubmitted,
  isClaimsOrder = false
) => values => {
  const { disputeReason, disputeReasonType, claimVideoUrl } = values;
  // Trust rebuild 3-3: the claim's reason, only one of the known ones (sealed item protection:
  // two more on orders on the claims process)
  const knownReasons = [
    ...(configCapeSwapTrust.claimReasons || []),
    ...(isClaimsOrder ? configSealedProtection.extraClaimReasons : []),
  ];
  const reasonType =
    configCapeSwapTrust.switches?.claimReason === true && knownReasons.includes(disputeReasonType)
      ? disputeReasonType
      : null;
  const protectedData = {
    ...(disputeReason ? { disputeReason } : {}),
    ...(reasonType ? { disputeReasonType: reasonType } : {}),
  };
  const params = {
    ...(Object.keys(protectedData).length > 0 ? { protectedData } : {}),
    // Sealed item protection: the unboxing video link, for CapeSwap's server only
    ...(isClaimsOrder && claimVideoUrl ? { claimsExtras: { videoUrl: claimVideoUrl } } : {}),
  };
  onTransition(currentTransactionId, transitionName, params)
    .then(r => {
      // (a refused claim stays open in the form, with the reason)
      if (r?.error || r?.meta?.requestStatus === 'rejected') {
        return null;
      }
      return setDisputeSubmitted(true);
    })
    .catch(e => {
      // Do nothing.
    });
};

// Submit report and close the review modal
const onReportOrder = (
  currentTransactionId,
  transitionName,
  onTransition,
  setReportSubmitted
) => values => {
  const { reportReason } = values;
  const params = reportReason ? { protectedData: { reportReason } } : {};
  onTransition(currentTransactionId, transitionName, params)
    .then(r => {
      return setReportSubmitted(true);
    })
    .catch(e => {
      // Do nothing.
    });
};

// Submit change request, make transition, and send message
const onChangeRequest = (
  currentTransactionId,
  transitionName,
  onTransition,
  onSendMessage,
  config,
  setRequestChangesModalOpen,
  setChangeRequestSubmitted
) => values => {
  const { changeRequestMessage } = values;

  // First make the transition
  onTransition(currentTransactionId, transitionName, {})
    .then(r => {
      // Then send the change request content as a message
      return onSendMessage(currentTransactionId, changeRequestMessage, config);
    })
    .then(r => {
      setRequestChangesModalOpen(false);
      return setChangeRequestSubmitted(true);
    })
    .catch(e => {
      // Do nothing, error will be handled by the form
    });
};

// Submit counter offer, make transition, and send message
const onMakeCounterOffer = (
  currentTransactionId,
  transitionName,
  onTransition,
  transactionRole,
  currency,
  setMakeCounterOfferModalOpen,
  setCounterOfferSubmitted
) => values => {
  const { counterOffer } = values;

  // First make the transition with the counter offer amount
  const params = {
    orderData: {
      actor: transactionRole,
      offerInSubunits: counterOffer.amount, // TODO: get the actual offer in subunits
      currency,
    },
  };

  onTransition(currentTransactionId, transitionName, params)
    .then(r => {
      setMakeCounterOfferModalOpen(false);
      return setCounterOfferSubmitted(true);
    })
    .catch(e => {
      // Do nothing, error will be handled by the form
    });
};

/**
 * Handle navigation to MakeOfferPage. Returns a function that can be used as a form submit handler.
 * Note: this does not yet handle form values, it only navigates to the MakeOfferPage.
 *
 * @param {Object} parameters all the info needed to navigate to MakeOfferPage.
 * @param {Object} parameters.getListing The getListing function from react-router.
 * @param {Object} parameters.params The params object from react-router.
 * @param {Object} parameters.history The history object from react-router.
 * @param {Object} parameters.routes The routes object from react-router.
 * @returns {Function} A function that navigates to MakeOfferPage.
 */
const handleNavigateToMakeOfferPage = parameters => () => {
  const { listing, transaction, history, routes } = parameters;

  history.push(
    createResourceLocatorString(
      'MakeOfferPage',
      routes,
      { id: listing.id.uuid, slug: createSlug(listing.attributes.title) },
      { transactionId: transaction.id.uuid }
    )
  );
};

/**
 * Returns an object with the following properties:
 * - hasValidData: boolean
 * - errorMessageId: string | null
 *
 * This is currently needed for validating offers data in the transaction page.
 *
 * @param {propTypes.transaction} transaction
 * @param {Object} process
 * @param {Object} [process.isValidNegotiationOffersArray]
 * @param {Object} [process.isNegotiationState]
 * @returns {Object} E.g. { hasValidData: true, errorMessageId: null }
 */
const getDataValidationResult = (transaction, process) => {
  const { state, transitions = [], metadata = {} } = transaction?.attributes || {};
  const offers = metadata?.offers || [];

  const hasFn = (property, obj) => !!obj?.[property];
  const isNegotiationState = hasFn('isNegotiationState', process)
    ? process?.isNegotiationState(state)
    : false;

  // With negotiation process, we need to check if the offers array is valid against the transitions array.
  // Note: negotiation state refers to the state where the user can make an offer.
  return hasFn('isValidNegotiationOffersArray', process) && isNegotiationState
    ? {
        hasValidData: process?.isValidNegotiationOffersArray(transitions, offers),
        errorMessageId:
          'TransactionPage.default-negotiation.validation.pastNegotiationOffersInvalid',
      }
    : { hasValidData: true, errorMessageId: null };
};

/**
 * Blocks React Router in-app navigation and browser-level navigation while `when` is true.
 * Registers history.block() for React Router transitions and a beforeunload listener for
 * browser-level events (refresh, tab close). Both are cleaned up when `when` becomes false.
 *
 * @param {boolean} isBlockNavigation - Whether to block navigation
 * @param {Object} history - React Router history object (injected by withRouter)
 * @param {string} message - Confirmation message shown in the React Router prompt dialog
 */
const useUploadNavigationBlock = (isBlockNavigation, history, message) => {
  useEffect(() => {
    if (!isBlockNavigation) {
      return;
    }

    const unblock = history.block(message);

    const handleBeforeUnload = e => {
      e.preventDefault();
      // Included for legacy support, e.g. Chrome/Edge < 119
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      unblock();
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isBlockNavigation, history, message]);
};

// CapeSwap seller reliability, Build 3: "I've shipped this order" brings the seller to the photo
const showShipPhoto = () => {
  const el =
    typeof document !== 'undefined' ? document.getElementById(SHIP_PHOTO_ELEMENT_ID) : null;
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.focus({ preventScroll: true });
  }
};

/**
 * TransactionPage handles data loading for Sale and Order views to transaction pages in Inbox.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.params - The path params
 * @param {string} props.params.id - The transaction id
 * @param {PROVIDER|CUSTOMER} props.transactionRole - The transaction role
 * @param {propTypes.currentUser} props.currentUser - The current user
 * @param {Object} props.history - The history object
 * @param {Function} props.history.push - The push function
 * @param {Object} props.location - The location object
 * @param {string} props.location.search - The search string
 * @param {propTypes.transaction} props.transaction - The transaction
 * @param {propTypes.error} props.fetchTransactionError - The fetch transaction error
 * @param {Array<propTypes.message>} props.messages - The messages
 * @param {boolean} props.fetchMessagesInProgress - Whether the fetch messages is in progress
 * @param {propTypes.error} props.fetchMessagesError - The fetch messages error
 * @param {number} props.totalMessagePages - The total message pages
 * @param {number} props.oldestMessagePageFetched - The oldest message page fetched
 * @param {boolean} props.sendMessageInProgress - Whether the send message is in progress
 * @param {propTypes.error} props.sendMessageError - The send message error
 * @param {boolean} props.savePaymentMethodFailed - Whether the payment method is saved
 * @param {string} props.transitionInProgress - The transition in progress
 * @param {propTypes.error} props.transitionError - The transition error
 * @param {Object<string, Object>} props.monthlyTimeSlots - The monthly time slots: { '2019-11': { timeSlots: [], fetchTimeSlotsInProgress: false, fetchTimeSlotsError: null } }
 * @param {Object<string, Object>} props.timeSlotsForDate - The time slots for date. E.g. { '2019-11-01': { timeSlots: [], fetchedAt: 1572566400000, fetchTimeSlotsError: null, fetchTimeSlotsInProgress: false } }
 * @param {propTypes.error} props.fetchTimeSlotsError - The fetch time slots error
 * @param {Array<propTypes.lineItem>} props.lineItems - The line items
 * @param {propTypes.error} props.fetchLineItemsError - The fetch line items error
 * @param {boolean} props.fetchLineItemsInProgress - Whether the fetch line items is in progress
 * @param {boolean} props.sendReviewInProgress - Whether the send review is in progress
 * @param {boolean} props.sendReviewError - The send review error
 * @param {boolean} props.scrollingDisabled - Whether the scrolling is disabled
 * @param {Function} props.callSetInitialValues - The call set initial values function
 * @param {Function} props.onInitializeCardPaymentData - The on initialize card payment data function
 * @param {Function} props.onFetchTransactionLineItems - The on fetch transaction line items function
 * @param {Function} props.onManageDisableScrolling - The on manage disable scrolling function
 * @param {Function} props.onSendMessage - The on send message function
 * @param {Function} props.onSendReview - The on send review function
 * @param {Function} props.onShowMoreMessages - The on show more messages function
 * @param {Function} props.onTransition - The on transition function
 * @param {Function} props.onFetchTimeSlots - The on fetch time slots function
 * @param {Array<propTypes.transition>} props.nextTransitions - The next transitions
 * @returns {JSX.Element}
 */
// CapeSwap off-site deal blocker (22 features, 1): does this message ask to pay or talk
// outside CapeSwap? (src/util/capeswapDealBlockerCore.js; the server runs the same check.)
const isOffsiteMessage = message =>
  findOffsite(message, { allowedLinkHosts: configFeatures22.allowedLinkHosts }).blocked;

export const TransactionPageComponent = props => {
  const dealBlockerOn = useFeature22('dealBlocker');
  // CapeSwap Rewards (new 12, 12): the Premium settings with the Rewards switch
  const premiumSettings = usePremiumSettings();
  const pickupCodeOn = useFeature22('localPickup');
  const shipPhotoOn = useReliability('shipPhotoProof');
  // CapeSwap launch basics, Build 5: "Mark as shipped" asks for the tracking number first, on
  // orders that follow the new rules (null while Build 5 is off)
  const payoutFromVersion = usePayoutFromVersion();
  const [isShipModalOpen, setShipModalOpen] = useState(false);
  const [isDisputeModalOpen, setDisputeModalOpen] = useState(false);
  const [disputeSubmitted, setDisputeSubmitted] = useState(false);
  const [reportSubmitted, setReportSubmitted] = useState(false);
  const [isReportModalOpen, setReportModalOpen] = useState(false);
  const [isReviewModalOpen, setReviewModalOpen] = useState(false);
  const [reviewSubmitted, setReviewSubmitted] = useState(false);
  const [isRequestChangesModalOpen, setRequestChangesModalOpen] = useState(false);
  const [changeRequestSubmitted, setChangeRequestSubmitted] = useState(false);
  const [isMakeCounterOfferModalOpen, setMakeCounterOfferModalOpen] = useState(false);
  const [counterOfferSubmitted, setCounterOfferSubmitted] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isMobileSafariRef = useRef(false);
  // CapeSwap offers (Build 6): the buyer of an accepted offer is sent on to pay, once
  const offerRedirected = useRef(false);
  useEffect(() => {
    isMobileSafariRef.current = isMobileSafari();
  }, []);

  const config = useConfiguration();
  const routeConfiguration = useRouteConfiguration();
  const intl = useIntl();
  const {
    currentUser,
    savePaymentMethodFailed = false,
    fetchMessagesError,
    fetchMessagesInProgress,
    totalMessagePages,
    oldestMessagePageFetched,
    fetchTransactionError,
    history,
    messages,
    onManageDisableScrolling,
    onSendMessage,
    onSendReview,
    onShowMoreMessages,
    params,
    scrollingDisabled,
    sendMessageError,
    sendMessageInProgress,
    sendReviewError,
    sendReviewInProgress,
    transaction,
    transactionRole,
    transitionInProgress,
    transitionError,
    onTransition,
    nextTransitions,
    callSetInitialValues,
    onInitializeCardPaymentData,
    onUploadFile,
    fileUploads,
    onClearUploadedFiles,
    onDownloadFile,
    fileDownloads,
    fileUploadsDisabled,
    ...restOfProps
  } = props;

  const { listing, provider, customer, booking, protectedFileAttachments } = transaction || {};
  const txTransitions = transaction?.attributes?.transitions || [];
  const isProviderRole = transactionRole === PROVIDER;
  // CapeSwap sealed item protection
  const sealedSettings = useSelector(sealedSettingsOf);
  // CapeSwap protection suite (which parts run, and the amounts)
  const protection = useProtection();
  // CapeSwap anti-scam layers (which run)
  const antiScam = useSelector(antiScamOf);
  const isClaimsOrder = isClaimsTx(transaction, sealedSettings);
  const boxMissing = isProviderRole && boxPhotosMissing(transaction, sealedSettings, protection);
  // Anti-swap round 2: an open item of $150 or more needs its packing photos before it ships
  const packingMissing = isProviderRole && packingPhotosMissing(transaction, sealedSettings);
  // Protection suite 3.1: from $150 an order ships on a CapeSwap label only
  const shipLabel = isProviderRole
    ? shipLabelStateOf(transaction, protection)
    : { needed: false, missing: false };
  // CapeSwap seller reliability, Build 3: an order over $300 needs the photo before it ships
  const shipPhotoMissing =
    shipPhotoOn &&
    isProviderRole &&
    needsShipPhoto(transaction) &&
    !shipPhotoOf(transaction?.attributes?.metadata);
  // Build 5: older orders keep today's button and today's tracking box
  const shipWithTrackingOn = isNewFlowOrder(
    {
      processName: transaction?.attributes?.processName,
      processVersion: transaction?.attributes?.processVersion,
    },
    payoutFromVersion
  );
  const isCustomerRole = transactionRole === CUSTOMER;
  // Trust rebuild 3-2: the buyer reviews the seller with "Matched" or "Worse"; a seller's review
  // of a buyer keeps its stars
  const reviewerSeesAnswers = isCustomerRole && isReviewAnswersOn();

  const processName = resolveLatestProcessName(transaction?.attributes?.processName);
  let process = null;
  try {
    process = processName ? getProcess(processName) : null;
  } catch (error) {
    // Process was not recognized!
  }

  const isTxOnPaymentPending = tx => {
    return process ? process.getState(tx) === process.states.PENDING_PAYMENT : null;
  };

  const redirectToCheckoutPageWithInitialValues = (initialValues, currentListing) => {
    // Customize the state of the CheckoutPage with the current transaction, listing and the selected orderData
    const { setInitialValues } = findRouteByRouteName('CheckoutPage', routeConfiguration);
    callSetInitialValues(setInitialValues, initialValues);

    // Clear previous Stripe errors from store if there is any
    onInitializeCardPaymentData();

    // Redirect to CheckoutPage
    history.push(
      createResourceLocatorString(
        'CheckoutPage',
        routeConfiguration,
        { id: currentListing.id.uuid, slug: createSlug(currentListing.attributes.title) },
        {}
      )
    );
  };

  // If payment is pending, redirect to CheckoutPage
  if (
    transaction?.id &&
    isTxOnPaymentPending(transaction) &&
    isCustomerRole &&
    transaction.attributes.lineItems
  ) {
    // Note: we don't need to pass orderData since those are already saved to transaction.
    //       However, we could do that by extracting the values from transaction entity.
    //
    // const bookingMaybe = booking?.id ? { bookingDates: { bookingStart: booking?.attributes?.start, bookingEnd: booking?.attributes?.end } } : {};
    // const purchaseLineItem = transaction.attributes.lineItems.find(item => item.code === LINE_ITEM_ITEM);
    // const quantity = purchaseLineItem?.quantity?.toNumber();
    // const quantityMaybe = quantity ? { quantity } : {};

    const initialValues = {
      listing,
      // Transaction with payment pending should be passed to CheckoutPage
      transaction,
      // Original orderData content is not available,
      // but it is already saved since tx is in state: payment-pending.
      orderData: {},
    };

    redirectToCheckoutPageWithInitialValues(initialValues, listing);
  }

  // CapeSwap offers (Build 6): an offer that was not paid (yet) has no order page. The buyer of
  // an accepted offer goes on to pay it; everything else about an offer is on the Inbox's
  // Offers tab (see the redirect further down). Emails link here, so this is the way in.
  const offerStanding =
    transaction?.id && transaction.id.uuid === params.id
      ? offerStandingOf(transaction.attributes?.lastTransition)
      : null;
  const payOfferNow =
    !!offerStanding?.onHold &&
    isCustomerRole &&
    !!listing?.id &&
    !!currentUser?.id &&
    currentUser.id.uuid === customer?.id?.uuid;
  if (payOfferNow && !offerRedirected.current) {
    offerRedirected.current = true;
    redirectToCheckoutPageWithInitialValues(checkoutValuesForOffer(transaction, listing), listing);
  }

  // Customer can create a booking, if the tx is in "inquiry" state.
  const handleSubmitOrderRequest = values => {
    const {
      bookingDates,
      bookingStartTime,
      bookingEndTime,
      priceVariantName, // relevant for bookings
      quantity: quantityRaw,
      seats: seatsRaw,
      deliveryMethod,
      ...otherOrderData
    } = values;

    const bookingMaybe = bookingDates
      ? {
          bookingDates: {
            bookingStart: bookingDates.startDate,
            bookingEnd: bookingDates.endDate,
          },
        }
      : bookingStartTime && bookingEndTime
      ? {
          bookingDates: {
            bookingStart: timestampToDate(bookingStartTime),
            bookingEnd: timestampToDate(bookingEndTime),
          },
        }
      : {};

    // priceVariantName is relevant for bookings
    const priceVariantNameMaybe = priceVariantName ? { priceVariantName } : {};
    const quantity = Number.parseInt(quantityRaw, 10);
    const quantityMaybe = Number.isInteger(quantity) ? { quantity } : {};
    const seats = Number.parseInt(seatsRaw, 10);
    const seatsMaybe = Number.isInteger(seats) ? { seats } : {};
    const deliveryMethodMaybe = deliveryMethod ? { deliveryMethod } : {};

    const initialValues = {
      listing,
      // inquired transaction should be passed to CheckoutPage
      transaction,
      orderData: {
        ...bookingMaybe,
        ...priceVariantNameMaybe,
        ...quantityMaybe,
        ...seatsMaybe,
        ...deliveryMethodMaybe,
        ...otherOrderData,
      },
      confirmPaymentError: null,
    };

    redirectToCheckoutPageWithInitialValues(initialValues, listing);
  };

  // Open review modal
  // This is called from ActivityFeed and from action buttons
  const onOpenReviewModal = () => {
    setReviewModalOpen(true);
  };

  // Open change request modal
  // This is called from ActivityFeed and from action buttons
  const onOpenRequestChangesModal = () => {
    setRequestChangesModalOpen(true);
  };

  // Open make counter offer modal
  // This is called from action buttons
  const onOpenMakeCounterOfferModal = () => {
    setMakeCounterOfferModalOpen(true);
  };

  // Submit review and close the review modal
  const onSubmitReview = values => {
    const { reviewRating, reviewContent, reviewAnswer, reviewComment } = values;
    const rating = Number.parseInt(reviewRating, 10);
    // Trust rebuild 3-2: a buyer's "Matched" or "Worse" answer, saved as stars and text
    const fromAnswer =
      reviewerSeesAnswers && reviewAnswer
        ? reviewParamsFromAnswer(reviewAnswer, reviewComment)
        : null;
    const { states, transitions } = process;

    // The download process only supports a single customer-side review transition.
    // Bidirectional review transitions (REVIEW_1/REVIEW_2) don't exist in that process.
    const transitionOptions = isDownloadProcess(processName)
      ? {
          reviewAsFirst: transitions.REVIEW,
          hasOtherPartyReviewedFirst: false,
        }
      : transactionRole === CUSTOMER
      ? {
          reviewAsFirst: transitions.REVIEW_1_BY_CUSTOMER,
          reviewAsSecond: transitions.REVIEW_2_BY_CUSTOMER,
          hasOtherPartyReviewedFirst: process
            .getTransitionsToStates([states.REVIEWED_BY_PROVIDER])
            .includes(transaction.attributes.lastTransition),
        }
      : {
          reviewAsFirst: transitions.REVIEW_1_BY_PROVIDER,
          reviewAsSecond: transitions.REVIEW_2_BY_PROVIDER,
          hasOtherPartyReviewedFirst: process
            .getTransitionsToStates([states.REVIEWED_BY_CUSTOMER])
            .includes(transaction.attributes.lastTransition),
        };
    const params = fromAnswer || { reviewRating: rating, reviewContent };

    onSendReview(transaction, transitionOptions, params, config)
      .then(r => {
        setReviewModalOpen(false);
        setReviewSubmitted(true);
      })
      .catch(e => {
        // Do nothing.
      });
  };

  // Open dispute modal
  const onOpenDisputeModal = () => {
    setDisputeModalOpen(true);
  };

  // Open report modal
  const onOpenReportModal = () => {
    setReportModalOpen(true);
  };

  const deletedListingTitle = intl.formatMessage({
    id: 'TransactionPage.deletedListing',
  });
  const listingDeleted = listing?.attributes?.deleted;
  const listingTitle = listingDeleted ? deletedListingTitle : listing?.attributes?.title;

  const isCustomerBanned = !!customer?.attributes?.banned;
  const isCustomerDeleted = !!customer?.attributes?.deleted;
  const isProviderBanned = !!provider?.attributes?.banned;
  const isProviderDeleted = !!provider?.attributes?.deleted;

  // Redirect users with someone else's direct link to their own inbox/sales or inbox/orders page.
  const isDataAvailable =
    process &&
    currentUser &&
    transaction?.id &&
    transaction?.id?.uuid === params.id &&
    transaction?.attributes?.lineItems &&
    transaction.customer &&
    transaction.provider &&
    !fetchTransactionError;

  const isOwnSale = isDataAvailable && isProviderRole && currentUser.id.uuid === provider?.id?.uuid;
  const isOwnOrder =
    isDataAvailable && isCustomerRole && currentUser.id.uuid === customer?.id?.uuid;
  // HeroDrop: the buyer can pay before confirming their email, but gets no emails about the
  // order until they do. Their own order page says so, softly.
  const showVerifyEmailReminder =
    isOwnOrder &&
    currentUser.attributes?.emailVerified === false &&
    !!currentUser.attributes?.email;

  const {
    customer: isCustomerUserTypeRole,
    provider: isProviderUserTypeRole,
  } = getCurrentUserTypeRoles(config, currentUser);

  const validListingTypes = config.listing.listingTypes;
  const foundListingTypeConfig = validListingTypes.find(
    conf => conf.listingType === listing?.attributes?.publicData?.listingType
  );

  // - Access control determines whether file uploads and downloads are allowed
  //   across the marketplace. If an operator disables files while the user is on the page,
  //   an API call error might also set file uploads to disabled in state.
  // - Listing type config determines whether file uploads are enabled for transactions
  //   of the specified listing type.
  const allowFiles =
    !config.accessControl.marketplace.fileUploadAndDownloadDisabled && !fileUploadsDisabled;
  const listingTypeHasFileAttachments = foundListingTypeConfig?.messagingOptions?.fileAttachments;

  const hasUnsentUploads = fileUploads?.length > 0 && allowFiles;
  const blockMessage = intl.formatMessage({
    id: 'TransactionPage.navigationBlockedBeforeFilesSent',
  });
  useUploadNavigationBlock(hasUnsentUploads, history, blockMessage);

  /**
   * SendMessageForm related attributes
   */

  // User friction X3: chat only after purchase, so an unpaid or lapsed order has no chat box
  const chatClosedReason =
    transaction?.id && process?.getState
      ? chatClosedBeforePayment(process.getState(transaction))
      : null;
  const showSendMessageForm =
    !chatClosedReason &&
    !isCustomerBanned &&
    !isCustomerDeleted &&
    !isProviderBanned &&
    !isProviderDeleted;
  const showAttachFiles = showSendMessageForm && listingTypeHasFileAttachments && allowFiles;

  const currentUserIsCustomer =
    currentUser?.id && customer?.id && currentUser.id.uuid === customer?.id?.uuid;
  const otherUserDisplayNameString = currentUserIsCustomer
    ? userDisplayNameAsString(provider, '')
    : userDisplayNameAsString(customer, '');

  const onUploadFileToPanel = file => {
    if (file) {
      const tempId = `${Date.now()}-${Math.random()}`;
      onUploadFile(file, tempId);
    }
  };

  const onRemoveFileFromPanel = tempId => {
    onClearUploadedFiles([tempId]);
  };

  const onSendMessageFormFocus = () => {
    if (isMobileSafariRef.current) {
      window.scroll({ top: document.body.scrollHeight, left: 0, behavior: 'smooth' });
    }
  };

  const scrollToMessage = messageId => {
    const selector = `#msg-${messageId}`;
    const el = document.querySelector(selector);
    if (el) {
      el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  };

  // CapeSwap Shipping help (fix #31) and Build 5: sends a tracking number as a chat message
  const sendTrackingMessage = showSendMessageForm
    ? message =>
        onSendMessage(transaction.id, message, config, null).then(resp => {
          if (resp?.payload?.uuid) {
            scrollToMessage(resp.payload.uuid);
          }
          return resp;
        })
    : null;

  const onMessageSubmit = (values, form) => {
    const message = values.message ? values.message.trim() : null;
    if (!message) {
      return;
    }
    // By default, the SendMessageForm submit button is disabled if
    // any files are still uploading or have an error. If you make changes to that
    // logic, adjust this logic to filter out pending or failed uploads.
    const fileIds = allowFiles ? fileUploads.map(f => ({ fileId: f.file.id })) : null;
    onSendMessage(transaction.id, message, config, fileIds)
      .then(resp => {
        const messageId = resp.payload.uuid;
        if (messageId) {
          // Only clear the form and files if message id exists i.e.
          // message was successfully sent
          form.reset();
          onClearUploadedFiles(fileUploads.map(f => f.tempId));
          scrollToMessage(messageId);
        }
      })
      .catch(() => {});
  };

  const showListingImage = requireListingImage(foundListingTypeConfig);

  if (isDataAvailable && isProviderRole && !isOwnSale) {
    // If the user's user type does not have a provider role set, redirect
    // to 'orders' inbox tab. Otherwise, redirect to 'sales' tab.
    const tab = !isProviderUserTypeRole ? 'orders' : 'sales';
    console.error('Tried to access a sale that was not owned by the current user');
    return <NamedRedirect name="InboxPage" params={{ tab }} />;
  } else if (isDataAvailable && isCustomerRole && !isOwnOrder) {
    // If the user's user type does not have a customer role set, redirect
    // to 'sales' inbox tab. Otherwise, redirect to 'orders' tab.
    const tab = !isCustomerUserTypeRole ? 'sales' : 'orders';
    console.error('Tried to access an order that was not owned by the current user');
    return <NamedRedirect name="InboxPage" params={{ tab }} />;
  }

  // CapeSwap offers (Build 6): see "offerStanding" above
  if (isDataAvailable && offerStanding && !payOfferNow) {
    return <NamedRedirect name="InboxPage" params={{ tab: 'offers' }} />;
  }

  // Klarna at checkout (CHECKOUT_KLARNA): the buyer's order waits for its Klarna payment. Its
  // "back from Klarna" page shows how the payment stands and what the buyer can do. (The
  // seller sees the order page, which says the payment is not finished.)
  if (
    isDataAvailable &&
    isCustomerRole &&
    isOwnOrder &&
    transaction?.id?.uuid === params.id &&
    isWaitingKlarnaStep(transaction.attributes?.lastTransition)
  ) {
    return <NamedRedirect name="KlarnaReturnPage" params={{ id: params.id }} />;
  }

  const detailsClassName = classNames(css.tabContent, css.tabContentVisible);

  const fetchErrorMessage = isCustomerRole
    ? 'TransactionPage.fetchOrderFailed'
    : 'TransactionPage.fetchSaleFailed';
  const loadingMessage = isCustomerRole
    ? 'TransactionPage.loadingOrderData'
    : 'TransactionPage.loadingSaleData';

  const loadingOrFailedFetching = fetchTransactionError ? (
    <p className={css.error}>
      <FormattedMessage id={`${fetchErrorMessage}`} />
    </p>
  ) : transaction && !process ? (
    <div className={css.error}>
      <FormattedMessage id="TransactionPage.unknownTransactionProcess" />
    </div>
  ) : (
    <div className={css.loading}>
      <FormattedMessage id={`${loadingMessage}`} />
      <IconSpinner />
    </div>
  );

  const otherUserDisplayName = isOwnOrder ? (
    <UserDisplayName user={provider} intl={intl} />
  ) : (
    <UserDisplayName user={customer} intl={intl} />
  );
  const onMakeOffer = handleNavigateToMakeOfferPage({
    listing,
    transaction,
    history,
    routes: routeConfiguration,
  });

  const stateData = isDataAvailable
    ? getStateData(
        {
          transaction,
          transactionRole,
          nextTransitions,
          transitionInProgress,
          // Sealed item protection: a refused claim shows in the claim form only, not as a
          // failed "I've received my order"
          transitionError: isClaimFormRefusal(transitionError) ? null : transitionError,
          sendReviewInProgress,
          sendReviewError,
          onTransition,
          onOpenReviewModal,
          onOpenRequestChangesModal,
          onOpenMakeCounterOfferModal,
          onCheckoutRedirect: handleSubmitOrderRequest,
          onMakeOfferRedirect: onMakeOffer,
          intl,
          // CapeSwap Local pickup (22 features, 9)
          pickupCodeOn,
          // CapeSwap launch basics, Build 5
          onOpenShipModal: shipWithTrackingOn ? () => setShipModalOpen(true) : null,
          // CapeSwap seller reliability, Build 3: no "I've shipped this order" before the photo
          onShipPhotoMissing: shipPhotoMissing ? showShipPhoto : null,
          // CapeSwap sealed item protection: no "I've shipped this order" before the box photos
          // (anti-swap round 2: the packing photos of an open item of $150 or more too;
          // protection suite 3.1: the CapeSwap label of an order that ships on one only)
          onBoxPhotosMissing: boxMissing
            ? showBoxPhotos
            : packingMissing
            ? showPackingPhotos
            : shipLabel.missing
            ? showLabelCard
            : null,
        },
        process
      )
    : {};

  const hasLineItems = transaction?.attributes?.lineItems?.length > 0;
  const unitLineItem = hasLineItems
    ? transaction.attributes?.lineItems?.find(
        item => LISTING_UNIT_TYPES.includes(item.code) && !item.reversal
      )
    : null;

  const formatLineItemUnitType = (transaction, listing) => {
    // unitType should always be saved to transaction's protected data
    const unitTypeInProtectedData = transaction?.attributes?.protectedData?.unitType;
    // If unitType is not found (old or mutated data), we check listing's publicData
    // Note: this might have changed over time
    const unitTypeInListingPublicData = listing?.attributes?.publicData?.unitType;
    return `line-item/${unitTypeInProtectedData || unitTypeInListingPublicData}`;
  };

  const lineItemUnitType = unitLineItem
    ? unitLineItem.code
    : isDataAvailable
    ? formatLineItemUnitType(transaction, listing)
    : null;

  const timeZone = listing?.attributes?.availabilityPlan?.timezone;

  const hasViewingRights = currentUser && hasPermissionToViewData(currentUser);

  const txBookingMaybe = booking?.id ? { booking, timeZone } : {};
  const orderBreakdownMaybe = hasLineItems
    ? {
        orderBreakdown: (
          <OrderBreakdown
            className={css.breakdown}
            userRole={transactionRole}
            transaction={transaction}
            {...txBookingMaybe}
            currency={config.currency}
            marketplaceName={config.marketplaceName}
            buyerRewards={
              // CapeSwap Rewards: a cancelled or refunded order earns nothing
              transactionRole === 'customer' && !isUndoneOrder(transaction)
                ? getBuyerRewards(currentUser, transaction?.attributes?.lineItems, {
                    premium: premiumSettings,
                  })
                : null
            }
          />
        ),
      }
    : {};

  // The location of the booking can be shown if fuzzy location, and if
  // the listing type actually includes a location field.
  const showBookingLocation =
    isBookingProcess(stateData.processName) &&
    process?.hasPassedState(process?.states?.ACCEPTED, transaction) &&
    foundListingTypeConfig?.defaultListingFields.location;

  const isNegotiationProcess = processName === NEGOTIATION_PROCESS_NAME;
  const isRegularNegotiation =
    isNegotiationProcess && transaction?.attributes?.protectedData?.unitType === OFFER;

  const isCounterpartyInactive =
    (isCustomerRole && (isProviderBanned || isProviderDeleted)) ||
    (isProviderRole && (isCustomerBanned || isCustomerDeleted));

  const hasMatchMedia = typeof window !== 'undefined' && window?.matchMedia;
  const isMobile =
    mounted && hasMatchMedia
      ? window.matchMedia(`(max-width: ${MAX_MOBILE_SCREEN_WIDTH}px)`)?.matches
      : true;

  const customTransactionFieldProps = (role = 'customer', isOfferOrRequest = false) => ({
    protectedData: transaction?.attributes.protectedData,
    intl,
    role,
    transactionFieldConfigs: foundListingTypeConfig?.transactionFields,
    isCustomerBanned,
    isProviderBanned,
    isOfferOrRequest,
    processName,
    // isNegotiationProcess,
    // isBookingProcess: isBookingProcess(processName),
    // isPurchaseProcess: processName === PURCHASE_PROCESS_NAME,
    // isDownloadProcess: isDownloadProcess(processName),
    // isInquiryProcess: processName === INQUIRY_PROCESS_NAME,
    isRegularNegotiation,
  });

  const actionButtonContainer = isMobile ? 'mobile' : 'desktop';
  // TransactionPanel is presentational component
  // that currently handles showing everything inside layout's main view area.
  const panel = isDataAvailable ? (
    <TransactionPanel
      className={detailsClassName}
      currentUser={currentUser}
      transactionId={transaction?.id}
      listing={listing}
      customer={customer}
      provider={provider}
      transitions={txTransitions}
      processName={processName}
      protectedData={transaction?.attributes?.protectedData}
      transactionMetadata={transaction?.attributes?.metadata}
      // CapeSwap launch basics, Build 5: which rules the order follows
      processVersion={transaction?.attributes?.processVersion}
      // CapeSwap seller reliability, Build 3: the item price decides the photo proof
      lineItems={transaction?.attributes?.lineItems}
      marketplaceName={config.marketplaceName}
      messages={messages}
      savePaymentMethodFailed={savePaymentMethodFailed}
      fetchMessagesError={fetchMessagesError}
      onOpenDisputeModal={onOpenDisputeModal}
      onOpenReportModal={onOpenReportModal}
      stateData={stateData}
      transactionRole={transactionRole}
      showBookingLocation={showBookingLocation}
      hasViewingRights={hasViewingRights}
      showListingImage={showListingImage}
      // CapeSwap Shipping help (fix #31): the tracking box sends its number as a chat message.
      // Build 5: on orders with the "Mark as shipped" window, the window sends it instead.
      onSendTracking={shipWithTrackingOn ? null : sendTrackingMessage}
      sendTrackingInProgress={sendMessageInProgress}
      // CapeSwap labels: where a bought label's tracking number is filled in
      shipsWithTracking={shipWithTrackingOn}
      // Protection suite 3.1: no "Use my own label" on an order that ships on a CapeSwap label
      shipsOnLabelOnly={shipLabel.needed}
      // CapeSwap sealed item protection: box photos, the return steps, the buyer's record
      sealedProtection={
        <SealedOrderPanel
          transaction={transaction}
          transactionRole={transactionRole}
          onTransition={onTransition}
        />
      }
      chatClosedReason={chatClosedReason}
      sendMessageForm={
        showSendMessageForm ? (
          <SendMessageForm
            formId={SEND_MESSAGE_FORM_ID}
            rootClassName={css.sendMessageForm}
            messagePlaceholder={intl.formatMessage(
              { id: 'TransactionPanel.sendMessagePlaceholder' },
              { name: otherUserDisplayNameString }
            )}
            inProgress={sendMessageInProgress}
            sendMessageError={sendMessageError}
            onFocus={onSendMessageFormFocus}
            onSubmit={onMessageSubmit}
            // CapeSwap off-site deal blocker (22 features, 1)
            offsiteCheck={dealBlockerOn ? isOffsiteMessage : null}
            showAttachFiles={showAttachFiles}
            showDisabledFilesError={listingTypeHasFileAttachments && !allowFiles}
            marketplaceName={config.marketplaceName}
            files={fileUploads}
            onFileUpload={onUploadFileToPanel}
            onRemoveFile={onRemoveFileFromPanel}
            onDownloadFile={onDownloadFile}
          />
        ) : null
      }
      actionButtons={containerId => (
        <ActionButtons
          containerId={containerId}
          listingTypeConfig={foundListingTypeConfig}
          showButtons={stateData.showActionButtons}
          primaryButtonProps={stateData?.primaryButtonProps}
          secondaryButtonProps={stateData?.secondaryButtonProps}
          tertiaryButtonProps={stateData?.tertiaryButtonProps}
          actionButtonOrder={stateData?.actionButtonOrder}
          isListingDeleted={listingDeleted}
          isProvider={isProviderRole}
          transitions={txTransitions}
          {...getDataValidationResult(transaction, process)}
          timeZone={listing?.attributes?.availabilityPlan?.timezone || 'Etc/UTC'}
          isCounterpartyInactive={isCounterpartyInactive}
        />
      )}
      fileAttachments={
        <FileAttachments
          isDownloadProcess={isDownloadProcess(processName)}
          allowFiles={!config.accessControl.marketplace.fileUploadAndDownloadDisabled}
          hideFiles={stateData.processState === 'canceled'}
          fileAttachments={protectedFileAttachments}
          onDownloadFile={onDownloadFile}
          fileDownloads={fileDownloads}
          intl={intl}
          marketplaceName={config.marketplaceName}
        />
      }
      activityFeed={
        <ActivityFeed
          messages={messages}
          transaction={transaction}
          stateData={stateData}
          intl={intl}
          currentUser={currentUser}
          hasOlderMessages={
            totalMessagePages > oldestMessagePageFetched && !fetchMessagesInProgress
          }
          onOpenReviewModal={onOpenReviewModal}
          onShowOlderMessages={() => onShowMoreMessages(transaction.id, config)}
          fetchMessagesInProgress={fetchMessagesInProgress}
          allowFiles={allowFiles}
          onDownloadFile={onDownloadFile}
          fileDownloads={fileDownloads}
        />
      }
      transactionFieldsComponent={
        <TransactionFields {...customTransactionFieldProps('customer')} />
      }
      requestQuote={
        <RequestQuote
          transaction={transaction}
          isNegotiationProcess={isNegotiationProcess}
          isCustomerBanned={isCustomerBanned}
          transactionRole={transactionRole}
          intl={intl}
          transactionFieldsComponent={
            <TransactionFields {...customTransactionFieldProps('customer', true)} />
          }
        />
      }
      offer={
        <Offer
          transaction={transaction}
          isNegotiationProcess={isNegotiationProcess}
          transactionRole={transactionRole}
          isRegularNegotiation={isRegularNegotiation}
          isProviderBanned={isProviderBanned}
          intl={intl}
          transactionFieldsComponent={
            <TransactionFields {...customTransactionFieldProps('provider', true)} />
          }
        />
      }
      isInquiryProcess={processName === INQUIRY_PROCESS_NAME}
      config={config}
      {...orderBreakdownMaybe}
      orderPanel={
        <OrderPanel
          className={classNames(css.orderPanel, {
            [css.orderPanelNextToTitle]: stateData.showDetailCardHeadings,
          })}
          titleClassName={css.orderTitle}
          listing={listing}
          isOwnListing={isOwnSale}
          lineItemUnitType={lineItemUnitType}
          title={listingTitle}
          titleDesktop={
            <H4 as="h2" className={css.orderPanelTitle}>
              {listingDeleted ? (
                listingTitle
              ) : (
                <NamedLink
                  name="ListingPage"
                  params={{ id: listing.id?.uuid, slug: createSlug(listingTitle) }}
                >
                  {listingTitle}
                </NamedLink>
              )}
            </H4>
          }
          author={listing.author}
          hideAuthorInfo={true}
          hidePrice={isDownloadProcess(processName)}
          onSubmit={isNegotiationProcess ? onMakeOffer : handleSubmitOrderRequest}
          onManageDisableScrolling={onManageDisableScrolling}
          {...restOfProps}
          validListingTypes={config.listing.listingTypes}
          marketplaceCurrency={config.currency}
          dayCountAvailableForBooking={config.stripe.dayCountAvailableForBooking}
          marketplaceName={config.marketplaceName}
        />
      }
    />
  ) : (
    loadingOrFailedFetching
  );
  const marketplaceCurrency = config.currency;
  const currency = transaction?.attributes?.payinTotal?.currency || marketplaceCurrency;
  const currencyConfig = currency ? appSettings.getCurrencyFormatting(currency) : null;
  const counterOffers = [
    process?.transitions?.CUSTOMER_MAKE_COUNTER_OFFER,
    process?.transitions?.PROVIDER_MAKE_COUNTER_OFFER,
  ];
  const negotiationOfferLineItem = transaction?.attributes?.lineItems?.find(item =>
    [LINE_ITEM_REQUEST, LINE_ITEM_OFFER].includes(item.code)
  );
  const currentOffer = negotiationOfferLineItem?.unitPrice;
  const showMakeCounterOfferModal =
    currencyConfig &&
    (process?.transitions?.CUSTOMER_MAKE_COUNTER_OFFER ||
      process?.transitions?.PROVIDER_MAKE_COUNTER_OFFER);

  // User friction X5: the stock title says "Sale details", which is right for the seller only.
  // The buyer's own order gets its own title.
  // Fix round 2, fix 5: "Order details: X-Men #1 | CapeSwap". The state line ("Your payment was
  // successful!") no longer sits between the item and the site's name.
  const schemaTitleId = isCustomerRole
    ? 'HeroDrop.pageTitle.orderDetails'
    : 'HeroDrop.pageTitle.saleDetails';

  return (
    <Page
      title={intl.formatMessage({ id: schemaTitleId }, { title: listingTitle })}
      scrollingDisabled={scrollingDisabled}
    >
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.root}>
          {/* HeroDrop: a soft note for a buyer whose email is not confirmed yet */}
          {showVerifyEmailReminder ? (
            <VerifyEmailReminder
              className={css.verifyEmailReminder}
              email={currentUser.attributes.email}
            />
          ) : null}
          {panel}
        </div>
        <ReviewModal
          id="ReviewOrderModal"
          isOpen={isReviewModalOpen}
          focusElementId={`${actionButtonContainer}_${ACTION_BUTTON_1_ID}`}
          onCloseModal={() => setReviewModalOpen(false)}
          onManageDisableScrolling={onManageDisableScrolling}
          onSubmitReview={onSubmitReview}
          revieweeName={otherUserDisplayName}
          reviewSent={reviewSubmitted}
          sendReviewInProgress={sendReviewInProgress}
          sendReviewError={sendReviewError}
          marketplaceName={config.marketplaceName}
          withAnswers={reviewerSeesAnswers}
        />
        {process?.transitions?.REPORT ? (
          <ReportModal
            id="ReportOrderModal"
            isOpen={isReportModalOpen}
            focusElementId={`${actionButtonContainer}_reportOrderButton`}
            onCloseModal={() => setReportModalOpen(false)}
            onManageDisableScrolling={onManageDisableScrolling}
            onReportOrder={onReportOrder(
              transaction?.id,
              process.transitions.REPORT,
              onTransition,
              setReportSubmitted
            )}
            reportSubmitted={reportSubmitted}
            reportInProgress={transitionInProgress === process.transitions.REPORT}
            reportError={transitionError}
          />
        ) : null}
        {shipWithTrackingOn && process?.transitions?.MARK_DELIVERED && transaction?.id ? (
          <ShipModal
            id="ShipOrderModal"
            isOpen={isShipModalOpen}
            transactionId={transaction.id.uuid}
            focusElementId={`${actionButtonContainer}_${ACTION_BUTTON_1_ID}`}
            onCloseModal={() => setShipModalOpen(false)}
            onManageDisableScrolling={onManageDisableScrolling}
            onMarkShipped={() =>
              onTransition(transaction.id, process.transitions.MARK_DELIVERED, {})
            }
            onSendTracking={sendTrackingMessage}
            // CapeSwap labels: a bought label's carrier and number, filled in
            filledIn={labelsCore.usableLabelOf(transaction?.attributes?.metadata)}
            // Anti-scam layer 1: the weight on the drop-off receipt (optional), on orders
            // CapeSwap protects
            // Protection suite 3.1: that label's number only, not a typed one
            labelOnly={shipLabel.needed}
            askWeight={antiScam.weightMatch && isClaimsOrder}
          />
        ) : null}
        {process?.transitions?.DISPUTE ? (
          <DisputeModal
            id="DisputeOrderModal"
            isOpen={isDisputeModalOpen}
            focusElementId={`${actionButtonContainer}_disputeOrderButton`}
            onCloseModal={() => setDisputeModalOpen(false)}
            onManageDisableScrolling={onManageDisableScrolling}
            onDisputeOrder={onDisputeOrder(
              transaction?.id,
              // CapeSwap launch basics, Build 5: after the carrier's tracking showed it
              // delivered, the order step has its own dispute
              stateData.disputeTransition || process.transitions.DISPUTE,
              onTransition,
              setDisputeSubmitted,
              isClaimsOrder
            )}
            // CapeSwap sealed item protection: the video link and the two extra reasons
            claimsOrder={isClaimsOrder}
            sealedItem={
              isClaimsOrder &&
              (transaction?.attributes?.protectedData?.[
                configSealedProtection.keys.sealedAckProtected
              ] === true ||
                isFactorySealed(listing?.attributes?.publicData))
            }
            // Anti-swap round 2: an order of $150 or more needs the video too
            valueVideo={
              isClaimsOrder &&
              sealedSettings.antiSwap === true &&
              isAntiSwapValue(itemCentsOf(transaction))
            }
            antiSwap={isClaimsOrder && sealedSettings.antiSwap === true}
            disputeSubmitted={disputeSubmitted}
            orderId={transaction?.id?.uuid}
            disputeInProgress={
              transitionInProgress === (stateData.disputeTransition || process.transitions.DISPUTE)
            }
            disputeError={transitionError}
          />
        ) : null}
        {process?.transitions?.REQUEST_CHANGES ? (
          <RequestChangesModal
            id="RequestChangesModal"
            isOpen={isRequestChangesModalOpen}
            focusElementId={`${actionButtonContainer}_${ACTION_BUTTON_2_ID}`}
            onCloseModal={() => setRequestChangesModalOpen(false)}
            onManageDisableScrolling={onManageDisableScrolling}
            onChangeRequest={onChangeRequest(
              transaction?.id,
              process.transitions.REQUEST_CHANGES,
              onTransition,
              onSendMessage,
              config,
              setRequestChangesModalOpen,
              setChangeRequestSubmitted
            )}
            changeRequestSubmitted={changeRequestSubmitted}
            changeRequestInProgress={transitionInProgress === process.transitions.REQUEST_CHANGES}
            changeRequestError={transitionError}
          />
        ) : null}
        {showMakeCounterOfferModal ? (
          <MakeCounterOfferModal
            id="MakeCounterOfferModal"
            isOpen={isMakeCounterOfferModalOpen}
            onCloseModal={() => setMakeCounterOfferModalOpen(false)}
            focusElementId={`${actionButtonContainer}_${ACTION_BUTTON_3_ID}`}
            onManageDisableScrolling={onManageDisableScrolling}
            onMakeCounterOffer={onMakeCounterOffer(
              transaction?.id,
              transactionRole === CUSTOMER
                ? process?.transitions?.CUSTOMER_MAKE_COUNTER_OFFER
                : process?.transitions?.PROVIDER_MAKE_COUNTER_OFFER,
              onTransition,
              transactionRole,
              currency,
              setMakeCounterOfferModalOpen,
              setCounterOfferSubmitted
            )}
            currentOffer={currentOffer}
            counterOfferSubmitted={counterOfferSubmitted}
            counterOfferInProgress={counterOffers.includes(transitionInProgress)}
            counterOfferError={transitionError}
            currencyConfig={currencyConfig}
          />
        ) : null}
      </LayoutSingleColumn>
    </Page>
  );
};

/**
 * The TransactionPage "container" component.
 * Connects TransactionPageComponent to the Redux store and provides dispatch callbacks.
 *
 * @component
 * @param {Object} props from the router (routeConfiguration.js and Routes.js).
 * @returns {JSX.Element}
 */
const TransactionPage = props => {
  const dispatch = useDispatch();
  const history = useHistory();

  // State selectors
  const {
    fetchTransactionError,
    transitionInProgress,
    transitionError,
    transactionRef,
    fetchMessagesInProgress,
    fetchMessagesError,
    totalMessagePages,
    oldestMessagePageFetched,
    messages,
    savePaymentMethodFailed,
    sendMessageInProgress,
    sendMessageError,
    sendReviewInProgress,
    sendReviewError,
    monthlyTimeSlots,
    timeSlotsForDate,
    processTransitions,
    lineItems,
    fetchLineItemsInProgress,
    fetchLineItemsError,
    fileUploadsDisabled,
    fileDownloads,
  } = useSelector(state => state.TransactionPage, shallowEqual);

  const currentUser = useSelector(state => state.user?.currentUser);
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));

  const transaction = useSelector(state => {
    const [tx] = getMarketplaceEntities(state, transactionRef ? [transactionRef] : []);
    return tx || null;
  });

  const fileUploads = useSelector(selectFileUploads, shallowEqual);

  // HeroDrop shopping cart: when the buyer lands here right after paying, the item they bought
  // is taken out of their cart. This only reads the order. It changes nothing about the order,
  // the payment or the checkout. (See removeBoughtItemFromCart in src/ducks/cart.duck.js.)
  const orderId = transaction?.id?.uuid;
  const orderListingId = transaction?.listing?.id?.uuid;
  const orderCustomerId = transaction?.customer?.id?.uuid;
  const orderLastTransition = transaction?.attributes?.lastTransition;
  const currentUserId = currentUser?.id?.uuid;
  useEffect(() => {
    if (orderId && orderListingId && orderCustomerId && currentUserId) {
      dispatch(removeBoughtItemFromCart(transaction));
    }
    // "transaction" is left out on purpose: the IDs and the last step say when it has changed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, orderId, orderListingId, orderCustomerId, orderLastTransition, currentUserId]);

  // User friction #46: new messages show up without a refresh, while the page is on screen
  const config = useConfiguration();
  const orderIdRef = useRef(null);
  orderIdRef.current = transaction?.id || null;
  useEffect(() => {
    if (!orderId || typeof document === 'undefined') {
      return undefined;
    }
    const refresh = () => {
      if (document.visibilityState === 'visible' && orderIdRef.current) {
        dispatch(refreshMessagesThunk({ txId: orderIdRef.current, config }));
      }
    };
    const timer = window.setInterval(refresh, MESSAGES_REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [dispatch, orderId, config]);

  // User friction 46: the other person's newest message is on screen, so it no longer counts
  // toward the red dot. Only saved when there is something new, so most visits save nothing.
  const seenAt = seenOf(currentUser)[orderId];
  useEffect(() => {
    if (!orderId || !currentUserId || typeof document === 'undefined') {
      return;
    }
    if (document.visibilityState !== 'visible') {
      return;
    }
    const at = seenTimeToSave({ messages, currentUserId, seenAt, now: Date.now() });
    if (at) {
      dispatch(markChatSeen({ orderId, at }));
    }
  }, [dispatch, messages, orderId, currentUserId, seenAt]);

  // Dispatch callbacks
  const onTransition = useCallback(
    (txId, transitionName, params) => dispatch(makeTransition(txId, transitionName, params)),
    [dispatch]
  );
  const onShowMoreMessages = useCallback(
    (txId, config) => dispatch(fetchMoreMessages(txId, config)),
    [dispatch]
  );
  const onSendMessage = useCallback(
    (txId, message, config, fileIds) => dispatch(sendMessage(txId, message, config, fileIds)),
    [dispatch]
  );
  const onManageDisableScrolling = useCallback(
    (componentId, disableScrolling) =>
      dispatch(manageDisableScrolling(componentId, disableScrolling)),
    [dispatch]
  );
  const onSendReview = useCallback(
    (tx, transitionOptions, params, config) =>
      dispatch(sendReview(tx, transitionOptions, params, config)),
    [dispatch]
  );
  const callSetInitialValues = useCallback(
    (setInitialValues, values) => dispatch(setInitialValues(values)),
    [dispatch]
  );
  const onInitializeCardPaymentData = useCallback(() => dispatch(initializeCardPaymentData()), [
    dispatch,
  ]);
  const onFetchTransactionLineItems = useCallback(
    (orderData, listingId, isOwnListing) =>
      dispatch(fetchTransactionLineItems(orderData, listingId, isOwnListing)),
    [dispatch]
  );
  const onFetchTimeSlots = useCallback(
    (listingId, start, end, timeZone, options) =>
      dispatch(fetchTimeSlots(listingId, start, end, timeZone, options)),
    [dispatch]
  );
  const onUploadFile = useCallback((file, tempId) => dispatch(uploadFile(file, tempId)), [
    dispatch,
  ]);
  const onClearUploadedFiles = useCallback(tempIds => dispatch(clearUploadedFiles(tempIds)), [
    dispatch,
  ]);
  const onDownloadFile = useCallback(
    (fileAttachmentId, isOwnFile) => dispatch(downloadFile(fileAttachmentId, isOwnFile)),
    [dispatch]
  );

  return (
    <TransactionPageComponent
      {...props}
      currentUser={currentUser}
      fetchTransactionError={fetchTransactionError}
      transitionInProgress={transitionInProgress}
      transitionError={transitionError}
      scrollingDisabled={scrollingDisabled}
      transaction={transaction}
      fetchMessagesInProgress={fetchMessagesInProgress}
      fetchMessagesError={fetchMessagesError}
      totalMessagePages={totalMessagePages}
      oldestMessagePageFetched={oldestMessagePageFetched}
      messages={messages}
      savePaymentMethodFailed={savePaymentMethodFailed}
      sendMessageInProgress={sendMessageInProgress}
      sendMessageError={sendMessageError}
      sendReviewInProgress={sendReviewInProgress}
      sendReviewError={sendReviewError}
      nextTransitions={processTransitions}
      monthlyTimeSlots={monthlyTimeSlots}
      timeSlotsForDate={timeSlotsForDate}
      lineItems={lineItems}
      fetchLineItemsInProgress={fetchLineItemsInProgress}
      fetchLineItemsError={fetchLineItemsError}
      fileUploads={fileUploads}
      fileUploadsDisabled={fileUploadsDisabled}
      onTransition={onTransition}
      onShowMoreMessages={onShowMoreMessages}
      onSendMessage={onSendMessage}
      onManageDisableScrolling={onManageDisableScrolling}
      onSendReview={onSendReview}
      callSetInitialValues={callSetInitialValues}
      onInitializeCardPaymentData={onInitializeCardPaymentData}
      onFetchTransactionLineItems={onFetchTransactionLineItems}
      onFetchTimeSlots={onFetchTimeSlots}
      onUploadFile={onUploadFile}
      onClearUploadedFiles={onClearUploadedFiles}
      onDownloadFile={onDownloadFile}
      fileDownloads={fileDownloads}
      history={history}
    />
  );
};

export default TransactionPage;
