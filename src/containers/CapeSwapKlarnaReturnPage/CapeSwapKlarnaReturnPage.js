/**
 * Klarna at checkout (CHECKOUT_KLARNA): the page Klarna sends the buyer back to.
 *
 * /order/:id/klarna-return
 *
 * It reads the order and asks Stripe how the payment stands, then:
 *
 *   - the payment went through: it finishes the order and shows the order page
 *   - the buyer has not finished on Klarna's page: "Continue to Klarna" or "Pay with a card"
 *   - Klarna said no, or the buyer stopped: "Pay with a card" or "Try Klarna again"
 *   - the wait is over (30 minutes): nothing was charged, back to the item
 *
 * It needs nothing from the checkout page, so it also works in another browser or on another
 * device, and when the order page or an old checkout tab sends the buyer here. If the buyer
 * never comes here at all, CapeSwap's server finishes a paid order by itself
 * (server/api-util/capeswapKlarna/watch.js).
 *
 * It works whether the switch is on or off, so an order that was started before the switch was
 * turned off still ends properly.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useHistory } from 'react-router-dom';

import { useConfiguration } from '../../context/configurationContext';
import { useRouteConfiguration } from '../../context/routeConfigurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { findRouteByRouteName, pathByRouteName } from '../../util/routes';
import { createSlug } from '../../util/urlHelpers';
import { types as sdkTypes } from '../../util/sdkLoader';
import { STRIPE_JS_LOADED_EVENT } from '../../util/includeScripts';
import { EVENTS, trackEvent } from '../../util/capeswapAnalytics';
import * as klarnaCore from '../../util/capeswapKlarnaCore';
import {
  klarnaBillingDetailsOf,
  klarnaPageOf,
  klarnaPaymentStanding,
  payAnotherWay,
  paymentSecretOf,
} from '../../util/capeswapKlarna';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import { initializeCardPaymentData } from '../../ducks/stripe.duck';

import {
  H3,
  IconSpinner,
  NamedLink,
  Page,
  PrimaryButton,
  SecondaryButton,
  TopbarSimplified,
} from '../../components';

import { clearData, storedData } from '../CheckoutPage/CheckoutPageSessionHelpers';
import { finishKlarnaOrder, readKlarnaOrder } from './CapeSwapKlarnaReturnPage.duck';

import css from './CapeSwapKlarnaReturnPage.module.css';

const { UUID } = sdkTypes;

// The checkout page's own name for what it keeps in this browser tab
const CHECKOUT_SESSION_KEY = 'CheckoutPage';

// The page's stages
const CHECKING = 'checking';
const OPEN = 'open';
const FAILED = 'failed';
const ENDED = 'ended';
const PROBLEM = 'problem';

/**
 * @component
 * @param {Object} props
 * @param {Object} props.params the route's params ({ id })
 * @returns {JSX.Element}
 */
const CapeSwapKlarnaReturnPage = props => {
  const orderId = props.params?.id;
  const dispatch = useDispatch();
  const history = useHistory();
  const intl = useIntl();
  const config = useConfiguration();
  const routeConfiguration = useRouteConfiguration();
  const currentUser = useSelector(state => state.user.currentUser);
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));

  const [stage, setStage] = useState(CHECKING);
  // The button that is working: 'klarna', 'card' or null
  const [busy, setBusy] = useState(null);
  // The last press did not work
  const [pressFailed, setPressFailed] = useState(false);
  const [stripeReady, setStripeReady] = useState(false);
  const stripeRef = useRef(null);
  const orderRef = useRef(null);
  const paymentRef = useRef(null);
  const [listing, setListing] = useState(null);

  const publishableKey = config.stripe?.publishableKey;

  // Stripe adds the payment's own details to this page's address. The page reads the order
  // itself and needs none of them, so they are taken out of the address bar at once.
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.search && window.history?.replaceState) {
      window.history.replaceState(window.history.state, '', window.location.pathname);
    }
  }, []);

  // Wait until Stripe's script is on the page
  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }
    if (window.Stripe) {
      setStripeReady(true);
      return undefined;
    }
    const onLoaded = () => setStripeReady(true);
    window.addEventListener(STRIPE_JS_LOADED_EVENT, onLoaded);
    return () => window.removeEventListener(STRIPE_JS_LOADED_EVENT, onLoaded);
  }, []);

  const stripe = useCallback(() => {
    if (!stripeRef.current && typeof window !== 'undefined' && window.Stripe && publishableKey) {
      stripeRef.current = window.Stripe(publishableKey);
    }
    return stripeRef.current;
  }, [publishableKey]);

  // The order is paid: on to the order page
  const goToOrder = useCallback(
    (id, { justPaid = false } = {}) => {
      clearData(CHECKOUT_SESSION_KEY);
      if (justPaid) {
        // CapeSwap (fix #46): the "Order placed" analytics event (once per order)
        trackEvent(EVENTS.orderPlaced, id);
      }
      history.replace(pathByRouteName('OrderDetailsPage', routeConfiguration, { id }));
    },
    [history, routeConfiguration]
  );

  // Where an order stands by its own last step: true when the page is done with it
  const settleByOrder = useCallback(
    (order, options) => {
      const standing = klarnaCore.standingOf(order?.attributes?.lastTransition);
      if (standing === 'undone') {
        clearData(CHECKOUT_SESSION_KEY);
        setStage(ENDED);
        return true;
      }
      if (standing !== 'waiting') {
        // Paid (or long past paying): the order page shows it
        goToOrder(order.id.uuid, options);
        return true;
      }
      return false;
    },
    [goToOrder]
  );

  const check = useCallback(async () => {
    setStage(CHECKING);
    setPressFailed(false);
    try {
      const order = await dispatch(readKlarnaOrder(new UUID(orderId)));
      if (!order?.id) {
        setStage(PROBLEM);
        return;
      }
      orderRef.current = order;
      setListing(order.listing || null);
      if (settleByOrder(order)) {
        return;
      }
      // The order waits for its Klarna payment. Stripe says how the payment stands.
      const secret = paymentSecretOf(order);
      const stripeInstance = stripe();
      if (!secret || !stripeInstance) {
        setStage(PROBLEM);
        return;
      }
      const answer = await stripeInstance.retrievePaymentIntent(secret);
      if (answer?.error || !answer?.paymentIntent) {
        setStage(PROBLEM);
        return;
      }
      paymentRef.current = answer.paymentIntent;
      const standing = klarnaPaymentStanding(answer.paymentIntent.status);
      if (standing === 'open') {
        setStage(OPEN);
        return;
      }
      if (standing === 'failed') {
        setStage(FAILED);
        return;
      }
      // The payment went through: finish the order
      try {
        await dispatch(finishKlarnaOrder(order.id));
        goToOrder(order.id.uuid, { justPaid: true });
      } catch (e) {
        // CapeSwap's server may have finished it a moment ago, or the wait just ran out. The
        // order's own last step says which.
        const again = await dispatch(readKlarnaOrder(order.id));
        if (!again?.id || !settleByOrder(again, { justPaid: true })) {
          setStage(PROBLEM);
        }
      }
    } catch (e) {
      setStage(PROBLEM);
    }
  }, [dispatch, orderId, settleByOrder, stripe, goToOrder]);

  // Start once the buyer's account and Stripe's script are there
  const userId = currentUser?.id?.uuid;
  const started = useRef(false);
  useEffect(() => {
    if (!userId || !stripeReady || !orderId || started.current) {
      return;
    }
    started.current = true;
    check();
  }, [userId, stripeReady, orderId, check]);

  // "Continue to Klarna" and "Try Klarna again"
  const toKlarna = async () => {
    if (busy) {
      return;
    }
    setBusy('klarna');
    setPressFailed(false);
    try {
      // A payment the buyer has not finished has its own page to go on with
      const page = stage === OPEN ? klarnaPageOf(paymentRef.current) : null;
      if (page) {
        window.location.assign(page);
        return;
      }
      const secret = paymentSecretOf(orderRef.current);
      const returnUrl = `${config.marketplaceRootURL}${pathByRouteName(
        'KlarnaReturnPage',
        routeConfiguration,
        { id: orderId }
      )}`;
      const answer = await stripe().confirmKlarnaPayment(secret, {
        payment_method: { billing_details: klarnaBillingDetailsOf(currentUser) },
        return_url: returnUrl,
      });
      // Stripe normally leaves for Klarna's page here. If it answered instead, look again.
      if (answer?.error) {
        setPressFailed(true);
        setBusy(null);
        return;
      }
      setBusy(null);
      check();
    } catch (e) {
      setPressFailed(true);
      setBusy(null);
    }
  };

  // "Pay with a card instead": the wait for Klarna ends, and checkout opens again for a card
  const toCard = async () => {
    if (busy) {
      return;
    }
    setBusy('card');
    setPressFailed(false);
    const result = await payAnotherWay(orderId);
    if (result === 'paid') {
      goToOrder(orderId, { justPaid: true });
      return;
    }
    if (result !== 'ended') {
      setPressFailed(true);
      setBusy(null);
      return;
    }
    // What the buyer picked for this order is still in this browser tab (the quantity, the
    // delivery choice). Checkout starts again with it, as a new order.
    const saved = storedData(CHECKOUT_SESSION_KEY);
    const savedListing = saved?.listing;
    const sameOrder = saved?.transaction?.id?.uuid === orderId;
    clearData(CHECKOUT_SESSION_KEY);
    if (sameOrder && savedListing?.id && saved.orderData) {
      const { setInitialValues } = findRouteByRouteName('CheckoutPage', routeConfiguration);
      dispatch(
        setInitialValues({ listing: savedListing, orderData: saved.orderData, transaction: null })
      );
      dispatch(initializeCardPaymentData());
      history.push(
        pathByRouteName('CheckoutPage', routeConfiguration, {
          id: savedListing.id.uuid,
          slug: createSlug(savedListing.attributes?.title || ''),
        })
      );
      return;
    }
    // Another browser or device: back to the item, where "Buy now" starts a new checkout
    const shown = orderRef.current?.listing;
    if (shown?.id) {
      history.push(
        pathByRouteName('ListingPage', routeConfiguration, {
          id: shown.id.uuid,
          slug: createSlug(shown.attributes?.title || ''),
        })
      );
      return;
    }
    setBusy(null);
    setStage(ENDED);
  };

  const title = intl.formatMessage({ id: 'HeroDrop.checkoutKlarna.return.title' });
  const listingLink = listing?.id ? (
    <NamedLink
      name="ListingPage"
      params={{ id: listing.id.uuid, slug: createSlug(listing.attributes?.title || '') }}
      className={css.link}
    >
      <FormattedMessage id="HeroDrop.checkoutKlarna.return.backToItem" />
    </NamedLink>
  ) : (
    <NamedLink name="SearchPage" className={css.link}>
      <FormattedMessage id="HeroDrop.checkoutKlarna.return.keepShopping" />
    </NamedLink>
  );
  const ordersLink = (
    <NamedLink name="InboxPage" params={{ tab: 'orders' }} className={css.link}>
      <FormattedMessage id="HeroDrop.checkoutKlarna.return.yourOrders" />
    </NamedLink>
  );
  const cardButton = Button => (
    <Button
      type="button"
      className={css.button}
      onClick={toCard}
      inProgress={busy === 'card'}
      disabled={!!busy}
    >
      <FormattedMessage id="HeroDrop.checkoutKlarna.return.payWithCard" />
    </Button>
  );
  const klarnaButton = (Button, labelId) => (
    <Button
      type="button"
      className={css.button}
      onClick={toKlarna}
      inProgress={busy === 'klarna'}
      disabled={!!busy}
    >
      <FormattedMessage id={labelId} />
    </Button>
  );

  return (
    <Page title={title} scrollingDisabled={scrollingDisabled}>
      <TopbarSimplified />
      <main className={css.root}>
        <div className={css.card} role="status" aria-live="polite">
          {stage === CHECKING ? (
            <>
              <IconSpinner className={css.spinner} />
              <H3 as="h1" className={css.heading}>
                <FormattedMessage id="HeroDrop.checkoutKlarna.return.checking.title" />
              </H3>
              <p className={css.text}>
                <FormattedMessage id="HeroDrop.checkoutKlarna.return.checking.text" />
              </p>
            </>
          ) : stage === OPEN ? (
            <>
              <H3 as="h1" className={css.heading}>
                <FormattedMessage id="HeroDrop.checkoutKlarna.return.open.title" />
              </H3>
              <p className={css.text}>
                <FormattedMessage
                  id="HeroDrop.checkoutKlarna.return.open.text"
                  values={{ minutes: klarnaCore.waitMinutes() }}
                />
              </p>
              <div className={css.buttons}>
                {klarnaButton(PrimaryButton, 'HeroDrop.checkoutKlarna.continue')}
                {cardButton(SecondaryButton)}
              </div>
            </>
          ) : stage === FAILED ? (
            <>
              <H3 as="h1" className={css.heading}>
                <FormattedMessage id="HeroDrop.checkoutKlarna.return.failed.title" />
              </H3>
              <p className={css.text}>
                <FormattedMessage id="HeroDrop.checkoutKlarna.return.failed.text" />
              </p>
              <div className={css.buttons}>
                {cardButton(PrimaryButton)}
                {klarnaButton(SecondaryButton, 'HeroDrop.checkoutKlarna.return.tryAgain')}
              </div>
            </>
          ) : stage === ENDED ? (
            <>
              <H3 as="h1" className={css.heading}>
                <FormattedMessage id="HeroDrop.checkoutKlarna.return.ended.title" />
              </H3>
              <p className={css.text}>
                <FormattedMessage id="HeroDrop.checkoutKlarna.return.ended.text" />
              </p>
              <p className={css.links}>{listingLink}</p>
            </>
          ) : (
            <>
              <H3 as="h1" className={css.heading}>
                <FormattedMessage id="HeroDrop.checkoutKlarna.return.problem.title" />
              </H3>
              <p className={css.text}>
                <FormattedMessage id="HeroDrop.checkoutKlarna.return.problem.text" />
              </p>
              <div className={css.buttons}>
                <PrimaryButton type="button" className={css.button} onClick={check}>
                  <FormattedMessage id="HeroDrop.checkoutKlarna.return.checkAgain" />
                </PrimaryButton>
              </div>
              <p className={css.links}>{ordersLink}</p>
            </>
          )}
          {pressFailed ? (
            <p className={css.pressFailed} role="alert">
              <FormattedMessage id="HeroDrop.checkoutKlarna.return.pressFailed" />
            </p>
          ) : null}
        </div>
      </main>
    </Page>
  );
};

export default CapeSwapKlarnaReturnPage;
