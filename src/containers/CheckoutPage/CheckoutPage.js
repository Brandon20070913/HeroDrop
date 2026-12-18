import React, { useCallback, useEffect, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { useHistory } from 'react-router-dom';

// Import util modules
import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useRouteConfiguration } from '../../context/routeConfigurationContext';
import { userDisplayNameAsString } from '../../util/data';

import { isUserAuthorized } from '../../util/userHelpers';
import {
  INQUIRY_PROCESS_NAME,
  resolveLatestProcessName,
  isNegotiationProcess,
} from '../../transactions/transaction';
import { requireListingImage } from '../../util/configHelpers';
import { pathByRouteName } from '../../util/routes';
// Klarna at checkout (CHECKOUT_KLARNA)
import { isWaitingForKlarna } from '../../util/capeswapKlarna';

// Import global thunk functions
import { isScrollingDisabled } from '../../ducks/ui.duck';
import {
  confirmCardPayment,
  confirmRedirectPayment,
  retrievePaymentIntent,
} from '../../ducks/stripe.duck';
import { savePaymentMethod } from '../../ducks/paymentMethods.duck';

// Import shared components
import { IconSpinner, NamedLink, NamedRedirect, Page, TopbarSimplified } from '../../components';
import BuyingClosedNote from '../../components/CapeSwapLaunchMode/BuyingClosedNote';
import { useBuyingClosed } from '../../util/capeswapLaunchMode';
import { createSlug } from '../../util/urlHelpers';

// Session helpers file needs to be imported before CheckoutPageWithPayment and CheckoutPageWithInquiryProcess
import { clearData, handlePageData } from './CheckoutPageSessionHelpers';

// Import modules from this directory
import {
  initiateOrder,
  setInitialValues,
  speculateTransaction,
  stripeCustomer,
  confirmPayment,
  fetchTransaction,
  initiateInquiryWithoutPayment,
} from './CheckoutPage.duck';

import CheckoutPageWithPayment, {
  loadInitialDataForStripePayments,
} from './CheckoutPageWithPayment';
import CheckoutPageWithInquiryProcess from './CheckoutPageWithInquiryProcess';
import CheckoutPageRedirectReturn from './CheckoutPageRedirectReturn/CheckoutPageRedirectReturn';
import CheckoutPageAccessWrapper from './CheckoutPageAccessWrapper';
import css from './CheckoutPage.module.css';

const STORAGE_KEY = 'CheckoutPage';
export const CHECKOUT_MODE_RETURN_AFTER_REDIRECT = 'return-after-redirect';

const onSubmitCallback = () => {
  clearData(STORAGE_KEY);
};

const getProcessName = pageData => {
  const { transaction, listing } = pageData || {};
  const processName = transaction?.id
    ? transaction?.attributes?.processName
    : listing?.id
    ? listing?.attributes?.publicData?.transactionProcessAlias?.split('/')[0]
    : null;
  return resolveLatestProcessName(processName);
};

const CheckoutPageComponent = props => {
  const {
    history,
    currentUser,
    params,
    scrollingDisabled,
    speculateTransactionInProgress,
    speculatedTransaction,
    onInquiryWithoutPayment,
    initiateOrderError,
    pageData,
    setPageData,
    isDataLoaded,
    config,
    processName,
    mode,
  } = props;

  const routeConfiguration = useRouteConfiguration();
  const intl = useIntl();
  const buyingClosed = useBuyingClosed();
  const isInquiryProcess = processName === INQUIRY_PROCESS_NAME;
  const isReturnAfterRedirect = mode === CHECKOUT_MODE_RETURN_AFTER_REDIRECT;
  const hasSpeculatedTransactionForRender =
    !speculateTransactionInProgress || speculatedTransaction?.id;

  // Handle redirection to ListingPage if required data is not available
  const listing = pageData?.listing;

  const validListingTypes = config.listing.listingTypes;
  const foundListingTypeConfig = validListingTypes.find(
    conf => conf.listingType === listing?.attributes?.publicData?.listingType
  );
  const showListingImage = requireListingImage(foundListingTypeConfig);
  const transactionFieldConfigs = foundListingTypeConfig?.transactionFields;
  // We don't show or collect transaction fields on the checkout page for
  // negotiation processes, because they are collected in earlier steps
  // of those processes
  const showTransactionFields = !isNegotiationProcess(processName);

  const listingTitle = listing?.attributes?.title;
  const authorDisplayName = userDisplayNameAsString(listing?.author, '');
  const title = processName
    ? intl.formatMessage(
        { id: `CheckoutPage.${processName}.title` },
        { listingTitle, authorDisplayName }
      )
    : 'Checkout page is loading data';

  // CapeSwap launch switch (LAUNCH_MODE): while buying is closed there is no payment form. The
  // server would refuse the order anyway (server/api-util/capeswapLaunchMode.js). A return from
  // Klarna for an order that already started still finishes as before.
  if (buyingClosed && !isInquiryProcess && !isReturnAfterRedirect) {
    const listingId = listing?.id?.uuid;
    return (
      <Page title={title} scrollingDisabled={scrollingDisabled}>
        <TopbarSimplified />
        <div className={css.buyingClosedPage}>
          <BuyingClosedNote place="checkout" />
          {listingId ? (
            <NamedLink
              className={css.buyingClosedLink}
              name="ListingPage"
              params={{ id: listingId, slug: createSlug(listingTitle || '') }}
            >
              <FormattedMessage id="HeroDrop.launchMode.closed.backToItem" />
            </NamedLink>
          ) : (
            <NamedLink className={css.buyingClosedLink} name="LandingPage">
              <FormattedMessage id="HeroDrop.launchMode.closed.backHome" />
            </NamedLink>
          )}
        </div>
      </Page>
    );
  }

  return processName && isInquiryProcess ? (
    <CheckoutPageWithInquiryProcess
      config={config}
      routeConfiguration={routeConfiguration}
      intl={intl}
      history={history}
      processName={processName}
      pageData={pageData}
      listingTitle={listingTitle}
      title={title}
      onInquiryWithoutPayment={onInquiryWithoutPayment}
      onSubmitCallback={onSubmitCallback}
      showListingImage={showListingImage}
      transactionFieldConfigs={transactionFieldConfigs}
      {...props}
    />
  ) : isReturnAfterRedirect ? (
    <CheckoutPageRedirectReturn {...props} />
  ) : processName && !isInquiryProcess && hasSpeculatedTransactionForRender ? (
    <CheckoutPageWithPayment
      config={config}
      routeConfiguration={routeConfiguration}
      intl={intl}
      history={history}
      processName={processName}
      sessionStorageKey={STORAGE_KEY}
      pageData={pageData}
      setPageData={setPageData}
      listingTitle={listingTitle}
      title={title}
      onSubmitCallback={onSubmitCallback}
      showListingImage={showListingImage}
      transactionFieldConfigs={transactionFieldConfigs}
      showTransactionFields={showTransactionFields}
      {...props}
    />
  ) : (
    <Page title={title} scrollingDisabled={scrollingDisabled}>
      <TopbarSimplified />
      <IconSpinner className={css.spinner} />
    </Page>
  );
};

/**
 * The CheckoutPage "container" component.
 * This component handles props (state and dispatch actions) and passes them to the CheckoutPageAccessWrapper.
 *
 * @component
 * @param {Object} props from the router (routeConfiguration.js and Routes.js).
 * @returns {JSX.Element}
 */
const CheckoutPage = props => {
  const { mode } = props;
  const dispatch = useDispatch();
  const history = useHistory();
  const config = useConfiguration();
  const routeConfiguration = useRouteConfiguration();

  const [pageData, setPageData] = useState({});
  const [isDataLoaded, setIsDataLoaded] = useState(false);
  // Klarna at checkout: this page was opened with an order that waits for its Klarna payment
  const [klarnaOrderWaits, setKlarnaOrderWaits] = useState(false);

  const processName = getProcessName(pageData);
  const isReturnAfterRedirect = mode === CHECKOUT_MODE_RETURN_AFTER_REDIRECT;

  const {
    listing,
    orderData,
    stripeCustomerFetched,
    speculateTransactionInProgress,
    speculateTransactionError,
    speculatedTransaction,
    transaction,
    initiateInquiryError,
    initiateOrderError,
    confirmPaymentError,
  } = useSelector(state => state.CheckoutPage);

  const currentUser = useSelector(state => state.user.currentUser);
  const { confirmCardPaymentError, paymentIntent, retrievePaymentIntentError } = useSelector(
    state => state.stripe
  );
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));

  const fetchSpeculatedTransaction = useCallback(
    (params, processAlias, txId, transitionName, isPrivileged) =>
      dispatch(speculateTransaction(params, processAlias, txId, transitionName, isPrivileged)),
    [dispatch]
  );
  const fetchStripeCustomer = useCallback(() => dispatch(stripeCustomer()), [dispatch]);
  const onInquiryWithoutPayment = useCallback(
    (params, processAlias, transitionName) =>
      dispatch(initiateInquiryWithoutPayment(params, processAlias, transitionName)),
    [dispatch]
  );
  const onInitiateOrder = useCallback(
    (params, processAlias, transactionId, transitionName, isPrivileged) =>
      dispatch(initiateOrder(params, processAlias, transactionId, transitionName, isPrivileged)),
    [dispatch]
  );
  const onRetrievePaymentIntent = useCallback(params => dispatch(retrievePaymentIntent(params)), [
    dispatch,
  ]);
  const onConfirmCardPayment = useCallback(params => dispatch(confirmCardPayment(params)), [
    dispatch,
  ]);
  // Push payments (redirect): an example how to confirm redirect payment method via Stripe SDK. Unused by default.
  const onConfirmRedirectPayment = useCallback(params => dispatch(confirmRedirectPayment(params)), [
    dispatch,
  ]);

  const onConfirmPayment = useCallback(
    (transactionId, transitionName, transitionParams) =>
      dispatch(confirmPayment(transactionId, transitionName, transitionParams)),
    [dispatch]
  );
  const onFetchTransaction = useCallback(id => dispatch(fetchTransaction(id)), [dispatch]);
  const onSavePaymentMethod = useCallback(
    (stripeCustomer, stripePaymentMethodId) =>
      dispatch(savePaymentMethod(stripeCustomer, stripePaymentMethodId)),
    [dispatch]
  );

  useEffect(() => {
    const initialData = { orderData, listing, transaction };
    const data = handlePageData(initialData, STORAGE_KEY, history);

    // Klarna at checkout (CHECKOUT_KLARNA): the buyer came back from Klarna's page with the
    // browser's Back button (or opened checkout again) while their order waits for Klarna.
    // That order has its own page: it shows how the payment stands and offers to go on with
    // Klarna or to pay with a card. Checkout itself only ever starts a new order.
    if (data?.transaction?.id && isWaitingForKlarna(data.transaction) && !isReturnAfterRedirect) {
      setKlarnaOrderWaits(true);
      history.replace(
        pathByRouteName('KlarnaReturnPage', routeConfiguration, {
          id: data.transaction.id.uuid,
        })
      );
      return;
    }

    setPageData(data || {});
    setIsDataLoaded(true);

    // Do not fetch extra data if user is not active (E.g. they are in pending-approval state.)
    // Return-after-redirect only resumes confirm — do not speculate or fetch StripeCustomer.
    if (isUserAuthorized(currentUser) && !isReturnAfterRedirect) {
      // This is for processes using payments with Stripe integration
      // Inquiry process has no payment transitions; skip speculate/Stripe customer fetch.
      if (getProcessName(data) !== INQUIRY_PROCESS_NAME) {
        // Fetch StripeCustomer and speculateTransition for transactions that include Stripe payments
        loadInitialDataForStripePayments({
          pageData: data || {},
          fetchSpeculatedTransaction,
          fetchStripeCustomer,
          config,
        });
      }
    }
  }, []);

  if (klarnaOrderWaits) {
    return null;
  }

  return (
    <CheckoutPageAccessWrapper
      {...props}
      PageComponent={CheckoutPageComponent}
      currentUser={currentUser}
      listing={listing}
      orderData={orderData}
      stripeCustomerFetched={stripeCustomerFetched}
      speculateTransactionInProgress={speculateTransactionInProgress}
      speculateTransactionError={speculateTransactionError}
      speculatedTransaction={speculatedTransaction}
      transaction={transaction}
      initiateInquiryError={initiateInquiryError}
      initiateOrderError={initiateOrderError}
      confirmCardPaymentError={confirmCardPaymentError}
      confirmPaymentError={confirmPaymentError}
      paymentIntent={paymentIntent}
      retrievePaymentIntentError={retrievePaymentIntentError}
      scrollingDisabled={scrollingDisabled}
      dispatch={dispatch}
      fetchSpeculatedTransaction={fetchSpeculatedTransaction}
      fetchStripeCustomer={fetchStripeCustomer}
      onInquiryWithoutPayment={onInquiryWithoutPayment}
      onInitiateOrder={onInitiateOrder}
      onRetrievePaymentIntent={onRetrievePaymentIntent}
      onConfirmCardPayment={onConfirmCardPayment}
      onConfirmRedirectPayment={onConfirmRedirectPayment}
      onConfirmPayment={onConfirmPayment}
      onFetchTransaction={onFetchTransaction}
      onSavePaymentMethod={onSavePaymentMethod}
      pageData={pageData}
      setPageData={setPageData}
      isDataLoaded={isDataLoaded}
      history={history}
      processName={processName}
      config={config}
    />
  );
};

// Kept for callers that attach setInitialValues on the page component.
// Route config uses pageDataLoadingAPI => CheckoutPage.duck setInitialValues (same behavior).
CheckoutPage.setInitialValues = setInitialValues;

export default CheckoutPage;
