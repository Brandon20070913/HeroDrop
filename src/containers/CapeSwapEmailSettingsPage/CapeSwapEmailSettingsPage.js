import React, { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useLocation } from 'react-router-dom';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { safetyFetch } from '../../util/capeswapFeatures22';
import { useMounted } from '../../util/capeswapSafety';
import { useAlertsOn } from '../../util/capeswapAlerts';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import { fetchCurrentUser } from '../../ducks/user.duck';

import { LayoutSingleColumn, NamedLink, Page } from '../../components';
import { PillButton } from '../../components/CapeSwapOneTap/CapeSwapOneTap';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import deals from '../../components/CapeSwapDeals/CapeSwapDeals.module.css';
import css from '../CapeSwapShopToolsPage/CapeSwapShopToolsPage.module.css';

const OFF_KEY = 'capeswapEmailOff';
// The kinds of email a member can switch off: cart reminders, and alert emails (Build 7)
const LISTS = ['cart', 'alerts'];
// The texts of the unsubscribe link, by kind (the cart's keys are older and have no kind)
const LINK_TEXTS = {
  cart: 'HeroDrop.emailSettings.link',
  alerts: 'HeroDrop.emailSettings.alertsLink',
};

/**
 * Has this member switched a kind of email off? Read from private data, or from metadata when the
 * server hasn't moved it yet. Off in one of the two is off (the server counts the same way:
 * server/api-util/capeswapEmail/unsubscribe.js).
 */
export const emailsOffFor = (currentUser, list) => {
  const { privateData, metadata } = currentUser?.attributes?.profile || {};
  return [privateData, metadata].some(saved => saved?.[OFF_KEY]?.[list] === true);
};

/**
 * Has this member switched cart reminder emails off?
 */
export const cartEmailsOffFor = currentUser => emailsOffFor(currentUser, 'cart');

// The parts of an unsubscribe link: /email-settings?u=<member>&l=cart&t=<check code>
const linkOf = search => {
  const params = new URLSearchParams(search || '');
  const link = { u: params.get('u'), l: params.get('l'), t: params.get('t') };
  return link.u && link.t && LISTS.includes(link.l) ? link : null;
};

/**
 * Opened from the link in an email: one button switches the emails off, no sign-in needed.
 * The button is there on purpose: email programs open links by themselves to check them, and
 * that alone should never change anything.
 */
const FromEmailLink = ({ link }) => {
  const [state, setState] = useState('idle');
  const turnOff = () => {
    setState('busy');
    safetyFetch('/api/capeswap/email/unsubscribe', link).then(answer =>
      setState(answer?.ok ? 'done' : 'error')
    );
  };
  return (
    <section className={deals.panel} aria-labelledby="capeswapEmailLink">
      <h2 id="capeswapEmailLink" className={deals.panelTitle}>
        <FormattedMessage id={`HeroDrop.emailSettings.${link.l}.title`} />
      </h2>
      {state === 'done' ? (
        <>
          <p className={deals.good} role="status">
            <FormattedMessage id={`${LINK_TEXTS[link.l]}.done`} />
          </p>
          <p className={deals.note}>
            <FormattedMessage id="HeroDrop.emailSettings.link.undo" />
          </p>
        </>
      ) : (
        <>
          <p className={deals.text}>
            <FormattedMessage id={`${LINK_TEXTS[link.l]}.ask`} />
          </p>
          <div className={deals.actions}>
            <PillButton variant="primary" onClick={turnOff} disabled={state === 'busy'}>
              <FormattedMessage id={`${LINK_TEXTS[link.l]}.button`} />
            </PillButton>
          </div>
          {state === 'error' ? (
            <p className={deals.error} role="alert">
              <FormattedMessage id="HeroDrop.emailSettings.link.error" />
            </p>
          ) : null}
        </>
      )}
    </section>
  );
};

/**
 * For a signed-in member: one kind of email on or off ("cart": cart reminders, "alerts": alert
 * emails).
 */
const MemberSetting = ({ currentUser, list = 'cart' }) => {
  const dispatch = useDispatch();
  const [state, setState] = useState({ busy: false, error: false, wanted: null });
  const isOn = state.wanted != null ? state.wanted : !emailsOffFor(currentUser, list);
  const texts = `HeroDrop.emailSettings.${list}`;
  const titleId = `capeswapEmail-${list}`;
  const change = () => {
    const wanted = !isOn;
    setState({ busy: true, error: false, wanted: state.wanted });
    safetyFetch('/api/capeswap/email/preferences', { [list]: wanted }).then(answer => {
      if (answer?.ok) {
        setState({ busy: false, error: false, wanted });
        // The account as the server saved it, for the rest of the site
        Promise.resolve()
          .then(() => dispatch(fetchCurrentUser({ enforce: true })))
          .catch(() => null);
      } else {
        setState({ busy: false, error: true, wanted: state.wanted });
      }
    });
  };
  return (
    <section className={deals.panel} aria-labelledby={titleId}>
      <h2 id={titleId} className={deals.panelTitle}>
        <FormattedMessage id={`${texts}.title`} />
      </h2>
      <p className={deals.text}>
        <FormattedMessage id={`${texts}.text`} />
      </p>
      <p
        className={isOn ? deals.good : deals.note}
        role="status"
        data-testid={`${list}-emails-state`}
      >
        <FormattedMessage id={isOn ? `${texts}.on` : `${texts}.off`} />
      </p>
      <div className={deals.actions}>
        <PillButton variant="secondary" onClick={change} disabled={state.busy}>
          <FormattedMessage id={isOn ? `${texts}.turnOff` : `${texts}.turnOn`} />
        </PillButton>
      </div>
      {state.error ? (
        <p className={deals.error} role="alert">
          <FormattedMessage id={`${texts}.error`} />
        </p>
      ) : null}
    </section>
  );
};

/**
 * CapeSwap email settings, /email-settings (Cart reminder email, 22 features, 11).
 *
 * Two ways in: the unsubscribe link of an email (no sign-in, the link carries a check code
 * only the server can make), or a signed-in member who wants to switch cart reminder emails
 * off or back on. The page works even while the feature is off, so an old email's link never
 * stops working.
 *
 * CapeSwap alerts (Build 7): alert emails are a second kind. Their link works the same way,
 * and a signed-in member sees their on/off setting while ALERTS is on.
 *
 * What depends on who is signed in is drawn after the page has loaded in the browser, because
 * the server draws pages signed out.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.location the page's address (the router gives it; tests pass their own)
 * @returns {JSX.Element}
 */
export const CapeSwapEmailSettingsPage = props => {
  const intl = useIntl();
  const routerLocation = useLocation();
  const location = props?.location || routerLocation;
  const mounted = useMounted();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));
  const currentUser = useSelector(state => state.user?.currentUser);
  const title = intl.formatMessage({ id: 'HeroDrop.emailSettings.title' });
  const link = linkOf(location?.search);
  const signedIn = mounted && !!currentUser?.id;
  const alertsOn = useAlertsOn();

  return (
    <Page title={title} scrollingDisabled={scrollingDisabled} noIndex>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.content}>
          <header className={css.header}>
            <h1 className={css.title}>{title}</h1>
            <p className={css.intro}>
              <FormattedMessage id="HeroDrop.emailSettings.intro" />
            </p>
          </header>
          {link ? (
            <FromEmailLink link={link} />
          ) : signedIn ? (
            <>
              <MemberSetting currentUser={currentUser} list="cart" />
              {alertsOn ? <MemberSetting currentUser={currentUser} list="alerts" /> : null}
            </>
          ) : mounted ? (
            <section className={deals.panel}>
              <p className={deals.text}>
                <FormattedMessage id="HeroDrop.emailSettings.signIn" />
              </p>
              <div className={deals.actions}>
                <NamedLink name="LoginPage">
                  <FormattedMessage id="HeroDrop.emailSettings.signInLink" />
                </NamedLink>
              </div>
            </section>
          ) : null}
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default CapeSwapEmailSettingsPage;
