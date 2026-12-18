import React, { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, Redirect, useLocation } from 'react-router-dom';

import { useConfiguration } from '../../context/configurationContext';
import { useRouteConfiguration } from '../../context/routeConfigurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { pathByRouteName } from '../../util/routes';
import { authFailureKind, isSignupEmailTakenError } from '../../util/errors';
import * as log from '../../util/log';
import { useNew12 } from '../../util/capeswapNew12';
import {
  MODE_GUEST,
  MODE_LOG_IN,
  NOTICE_EMAIL_TAKEN,
  NOTICE_NOT_REACHED,
  NOTICE_SIGNUP_FAILED,
  NOTICE_TOO_MANY_TRIES,
  detailsModeOf,
  guestExtraFieldsOf,
  guestNoticeOf,
  makeGuestPassword,
  requestSetPasswordEmail,
} from '../../util/capeswapGuestCheckoutCore';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import { login, signup } from '../../ducks/auth.duck';

import { NamedLink, Page, TopbarSimplified } from '../../components';
import BuyingClosedNote from '../../components/CapeSwapLaunchMode/BuyingClosedNote';
import { useBuyingClosed } from '../../util/capeswapLaunchMode';

// The checkout's own way of keeping the chosen item in the browser tab
import { storedData } from '../CheckoutPage/CheckoutPageSessionHelpers';
import { getHandleSubmitSignup } from '../AuthenticationPage/AuthenticationPage.helpers';

import {
  CHECKOUT_STORAGE_KEY,
  getBuyerUserType,
  getCheckoutPath,
  getItemPathFrom,
} from './CheckoutDetailsPage.helpers';
import { GuestDetailsForm, LogInForm, YourDetailsForm } from './CheckoutDetailsForms';
import CheckoutSummaryCard from './CheckoutSummaryCard';

import css from './CheckoutDetailsPage.module.css';

const NOTICE_LOGIN_FAILED = 'login-failed';

// User friction #34: a dropped connection or too many tries isn't a wrong password
const noticeFor = (error, otherwise) => {
  const kind = authFailureKind(error);
  return kind === 'tooManyTries'
    ? NOTICE_TOO_MANY_TRIES
    : kind === 'notReached'
    ? NOTICE_NOT_REACHED
    : otherwise;
};

/**
 * HeroDrop: "Your details", the first step of checkout for a visitor who is not signed in.
 *
 * Sharetribe needs an account for every order, so the account is made here, in one short form,
 * in place of the full create account page: email, first name, last name, password and the
 * terms. A visitor who has an account logs in on the same page. Either way they go straight on
 * to payment for the same item, and anything in their cart moves into their account (see
 * GuestCartKeeper).
 *
 * Beside the form (under it on a phone) is a summary of the order, so the visitor can see they
 * are already in checkout.
 *
 * A signed-in user never stays on this page: they are sent on to payment.
 *
 * CapeSwap New 12 (2), guest checkout (switch guestCheckout, off by default): a third choice,
 * "Continue as a guest" (?mode=guest). The visitor gives no password; the account is made with a
 * random one, Sharetribe emails a link to set a password later, and checkout goes on to payment.
 * With the switch off the page is exactly as before.
 *
 * @component
 * @returns {JSX.Element}
 */
export const CheckoutDetailsPage = () => {
  const config = useConfiguration();
  const routes = useRouteConfiguration();
  const intl = useIntl();
  const buyingClosed = useBuyingClosed();
  const dispatch = useDispatch();
  const location = useLocation();

  const scrollingDisabled = useSelector(isScrollingDisabled);
  const isAuthenticated = useSelector(state => state.auth.isAuthenticated);
  const currentUserId = useSelector(state => state.user.currentUser?.id?.uuid);
  const signupInProgress = useSelector(state => state.auth.signupInProgress);
  const loginInProgress = useSelector(state => state.auth.loginInProgress);
  const checkoutListing = useSelector(state => state.CheckoutPage?.listing);
  const checkoutOrderData = useSelector(state => state.CheckoutPage?.orderData);

  // CapeSwap New 12 (2): guest checkout
  const guestOn = useNew12('guestCheckout');
  const mode = detailsModeOf(location.search, guestOn);
  const isLogInMode = mode === MODE_LOG_IN;
  const isGuestMode = mode === MODE_GUEST;
  const from = location.state?.from;

  // The item the visitor clicked "Buy now" on: from the store right after the click, or from the
  // browser tab after a refresh. Only the browser knows it, so it is read once the page is there.
  const [order, setOrder] = useState(null);
  useEffect(() => {
    const data =
      checkoutListing && checkoutOrderData
        ? { listing: checkoutListing, orderData: checkoutOrderData }
        : storedData(CHECKOUT_STORAGE_KEY);
    setOrder({ listing: data?.listing || null, orderData: data?.orderData || null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [notice, setNotice] = useState(null);
  const [email, setEmail] = useState('');
  useEffect(() => {
    setNotice(null);
  }, [mode]);
  // A guest's account is made, and the "set a password" email is being asked for: payment waits
  // for that answer
  const [guestBusy, setGuestBusy] = useState(false);

  const isMounted = useRef(true);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const title = intl.formatMessage({ id: 'HeroDrop.checkoutDetails.title' });
  const schemaTitle = intl.formatMessage(
    { id: 'HeroDrop.checkoutDetails.schemaTitle' },
    { marketplaceName: config.marketplaceName }
  );
  const checkoutPath = order ? getCheckoutPath({ listing: order.listing, from, routes }) : null;

  // Signed up or logged in (or signed in already): straight on to payment for the same item
  if (isAuthenticated && currentUserId && order && !guestBusy) {
    return <Redirect to={checkoutPath || pathByRouteName('CartPage', routes)} />;
  }

  const onSignup = values => {
    const { email: rawEmail, fname, lname, password, terms } = values;
    const userTypes = config.user?.userTypes || [];
    const userType = getBuyerUserType(userTypes) || undefined;
    setEmail(rawEmail.trim());
    setNotice(null);

    const submitSignup = params =>
      dispatch(signup(params)).catch(e => {
        if (isMounted.current) {
          setNotice(
            isSignupEmailTakenError(e) ? NOTICE_EMAIL_TAKEN : noticeFor(e, NOTICE_SIGNUP_FAILED)
          );
        }
      });
    // The very same request the create account page sends, with only these fields filled in
    getHandleSubmitSignup({
      submitSignup,
      userFields: config.user?.userFields || [],
      userTypes,
    })({ userType, email: rawEmail.trim(), password, fname, lname, terms });
  };

  // CapeSwap New 12 (2): "Continue as a guest". The same sign-up request as the create account
  // page (so everything that follows any sign-up still happens), with a random password nobody
  // sees. Then Sharetribe's own "reset password" email, so the buyer can set a password later.
  const userTypesConfig = config.user?.userTypes || [];
  const guestUserType = getBuyerUserType(userTypesConfig) || undefined;
  const guestUserTypeConfig = userTypesConfig.find(t => t.userType === guestUserType);
  const onGuest = values => {
    const guestEmail = values.email.trim();
    setEmail(guestEmail);
    setNotice(null);
    let password;
    try {
      password = makeGuestPassword();
    } catch (e) {
      // No secure random numbers in this browser: nothing is made
      setNotice(NOTICE_SIGNUP_FAILED);
      return;
    }
    setGuestBusy(true);

    const submitSignup = params =>
      dispatch(signup(params))
        .then(() =>
          // Payment goes ahead even if this email can't be asked for; "Forgot password" still works
          dispatch(requestSetPasswordEmail(guestEmail)).catch(e => {
            log.error(e, 'guest-checkout-password-email-failed');
          })
        )
        .catch(e => {
          if (isMounted.current) {
            setNotice(guestNoticeOf(e));
          }
        })
        .then(() => {
          if (isMounted.current) {
            setGuestBusy(false);
          }
        });
    getHandleSubmitSignup({
      submitSignup,
      userFields: config.user?.userFields || [],
      userTypes: userTypesConfig,
    })({ ...values, userType: guestUserType, email: guestEmail, password });
  };

  const onLogIn = values => {
    const loginEmail = values.email.trim();
    setEmail(loginEmail);
    setNotice(null);
    dispatch(login(loginEmail, values.password)).catch(e => {
      if (isMounted.current) {
        setNotice(noticeFor(e, NOTICE_LOGIN_FAILED));
      }
    });
  };

  const forgotPasswordHref = pathByRouteName('PasswordRecoveryPage', routes);
  const modeLink = (mode, textId) => (
    <NamedLink
      className={css.inlineLink}
      name="CheckoutDetailsPage"
      to={{ search: mode ? `?mode=${mode}` : '', state: location.state }}
    >
      <FormattedMessage id={textId} />
    </NamedLink>
  );

  const emailTakenNotice = (
    <div className={css.infoNote} role="alert" data-testid="email-taken">
      <p className={css.noteTitle}>
        <FormattedMessage id="HeroDrop.checkoutDetails.emailTaken.title" />
      </p>
      <p className={css.noteText}>
        <FormattedMessage id="HeroDrop.checkoutDetails.emailTaken.text" />
      </p>
      <div className={css.noteActions}>
        <NamedLink
          className={css.noteButton}
          name="CheckoutDetailsPage"
          to={{ search: `?mode=${MODE_LOG_IN}`, state: location.state }}
        >
          <FormattedMessage id="HeroDrop.checkoutDetails.emailTaken.logIn" />
        </NamedLink>
        <a
          className={css.inlineLink}
          href={forgotPasswordHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={intl.formatMessage({
            id: 'HeroDrop.checkoutDetails.emailTaken.forgotPasswordLabel',
          })}
        >
          <FormattedMessage id="HeroDrop.checkoutDetails.emailTaken.forgotPassword" />
        </a>
      </div>
      <p className={css.noteSmall}>
        <FormattedMessage id="HeroDrop.checkoutDetails.emailTaken.newTab" />
      </p>
    </div>
  );

  const errorNotice = id => (
    <p className={css.errorNote} role="alert">
      <FormattedMessage id={id} />
    </p>
  );

  const connectionNotice =
    notice === NOTICE_TOO_MANY_TRIES
      ? errorNotice('AuthenticationPage.tooManyTries')
      : notice === NOTICE_NOT_REACHED
      ? errorNotice('AuthenticationPage.notReached')
      : null;
  const signupNotice =
    connectionNotice ||
    (notice === NOTICE_EMAIL_TAKEN
      ? emailTakenNotice
      : notice === NOTICE_SIGNUP_FAILED
      ? errorNotice('HeroDrop.checkoutDetails.signupFailed')
      : null);
  const loginNotice =
    connectionNotice ||
    (notice === NOTICE_LOGIN_FAILED ? errorNotice('HeroDrop.checkoutDetails.loginFailed') : null);

  // CapeSwap New 12 (2): "Continue as a guest", next to "Log in" and "Create your free account".
  // Nothing at all with the switch off.
  const guestChoiceLine = guestOn ? (
    <p className={css.switchLine}>
      <FormattedMessage
        id="HeroDrop.guestCheckout.choice"
        values={{ guestLink: modeLink(MODE_GUEST, 'HeroDrop.guestCheckout.link') }}
      />
    </p>
  ) : null;

  // Read in the browser only: until then, the page shows that it is loading
  const isReading = order === null;
  // The item is not known (the tab was closed, or a day went by): it has to be chosen again
  const hasNothingToBuy = !isReading && !order.listing;
  const itemPath = getItemPathFrom(from, routes);
  const isSignedIn = isAuthenticated && !!currentUserId;

  const content = isReading ? (
    <main className={css.formColumn}>
      <p className={css.status} role="status">
        <FormattedMessage id="HeroDrop.checkoutDetails.loading" />
      </p>
    </main>
  ) : hasNothingToBuy ? (
    <main className={css.formColumn}>
      <h1 className={css.heading}>
        <FormattedMessage id="HeroDrop.checkoutDetails.noOrder.title" />
      </h1>
      <p className={css.intro}>
        <FormattedMessage id="HeroDrop.checkoutDetails.noOrder.text" />
      </p>
      <div className={css.noOrderActions}>
        {itemPath ? (
          <Link className={css.pillLink} to={itemPath}>
            <FormattedMessage id="HeroDrop.checkoutDetails.noOrder.item" />
          </Link>
        ) : (
          <NamedLink className={css.pillLink} name="SearchPage">
            <FormattedMessage id="HeroDrop.checkoutDetails.noOrder.shop" />
          </NamedLink>
        )}
        <NamedLink className={css.inlineLink} name="CartPage">
          <FormattedMessage id="HeroDrop.checkoutDetails.noOrder.cart" />
        </NamedLink>
      </div>
    </main>
  ) : (
    <>
      <main className={css.formColumn}>
        <p className={css.step}>
          <FormattedMessage id="HeroDrop.checkoutDetails.step" />
        </p>
        <h1 className={css.heading}>{title}</h1>
        {isLogInMode ? (
          <>
            <p className={css.intro}>
              <FormattedMessage id="HeroDrop.checkoutDetails.loginIntro" />
            </p>
            <p className={css.switchLine}>
              <FormattedMessage
                id="HeroDrop.checkoutDetails.newHere"
                values={{
                  signUpLink: modeLink(null, 'HeroDrop.checkoutDetails.signUpLink'),
                }}
              />
            </p>
            {guestChoiceLine}
            <LogInForm
              key="log-in"
              onSubmit={onLogIn}
              inProgress={!!loginInProgress || isSignedIn}
              initialValues={email ? { email } : undefined}
              forgotPasswordHref={forgotPasswordHref}
              notice={loginNotice}
            />
          </>
        ) : isGuestMode ? (
          <>
            <p className={css.intro}>
              <FormattedMessage id="HeroDrop.guestCheckout.intro" />
            </p>
            <p className={css.switchLine}>
              <FormattedMessage
                id="HeroDrop.checkoutDetails.haveAccount"
                values={{
                  logInLink: modeLink(MODE_LOG_IN, 'HeroDrop.checkoutDetails.logInLink'),
                }}
              />
            </p>
            <p className={css.switchLine}>
              <FormattedMessage
                id="HeroDrop.guestCheckout.passwordNow"
                values={{
                  signUpLink: modeLink(null, 'HeroDrop.checkoutDetails.signUpLink'),
                }}
              />
            </p>
            <GuestDetailsForm
              key="guest"
              onSubmit={onGuest}
              inProgress={!!signupInProgress || guestBusy || isSignedIn}
              initialValues={email ? { email } : undefined}
              termsHref={pathByRouteName('TermsOfServicePage', routes)}
              privacyHref={pathByRouteName('PrivacyPolicyPage', routes)}
              extraFields={{
                ...guestExtraFieldsOf({
                  userTypeConfig: guestUserTypeConfig,
                  userFields: config.user?.userFields,
                  userType: guestUserType,
                }),
                userTypeConfig: guestUserTypeConfig,
              }}
              notice={signupNotice}
            />
          </>
        ) : (
          <>
            <p className={css.intro}>
              <FormattedMessage id="HeroDrop.checkoutDetails.intro" />
            </p>
            <p className={css.switchLine}>
              <FormattedMessage
                id="HeroDrop.checkoutDetails.haveAccount"
                values={{
                  logInLink: modeLink(MODE_LOG_IN, 'HeroDrop.checkoutDetails.logInLink'),
                }}
              />
            </p>
            {guestChoiceLine}
            <YourDetailsForm
              key="your-details"
              onSubmit={onSignup}
              inProgress={!!signupInProgress || isSignedIn}
              initialValues={email ? { email } : undefined}
              termsHref={pathByRouteName('TermsOfServicePage', routes)}
              privacyHref={pathByRouteName('PrivacyPolicyPage', routes)}
              notice={signupNotice}
            />
          </>
        )}
      </main>
      <CheckoutSummaryCard listing={order.listing} orderData={order.orderData} config={config} />
    </>
  );

  // CapeSwap launch switch (LAUNCH_MODE): while buying is closed there is no checkout to start,
  // so no details are asked and no account is made here. The same panel as the checkout page's.
  if (buyingClosed) {
    return (
      <Page title={schemaTitle} scrollingDisabled={scrollingDisabled}>
        <TopbarSimplified />
        <div className={css.buyingClosedPage}>
          <BuyingClosedNote place="checkout" />
          {itemPath ? (
            <Link className={css.buyingClosedLink} to={itemPath}>
              <FormattedMessage id="HeroDrop.launchMode.closed.backToItem" />
            </Link>
          ) : (
            <NamedLink className={css.buyingClosedLink} name="LandingPage">
              <FormattedMessage id="HeroDrop.launchMode.closed.backHome" />
            </NamedLink>
          )}
        </div>
      </Page>
    );
  }

  return (
    <Page title={schemaTitle} scrollingDisabled={scrollingDisabled}>
      <TopbarSimplified />
      <div className={css.content}>{content}</div>
    </Page>
  );
};

export default CheckoutDetailsPage;
