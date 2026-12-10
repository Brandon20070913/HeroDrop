import React, { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useLocation } from 'react-router-dom';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { safetyFetch } from '../../util/capeswapFeatures22';
import { useMounted } from '../../util/capeswapSafety';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import { fetchCurrentUser } from '../../ducks/user.duck';

import { LayoutSingleColumn, NamedLink, Page } from '../../components';
import { PillButton } from '../../components/CapeSwapOneTap/CapeSwapOneTap';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import deals from '../../components/CapeSwapDeals/CapeSwapDeals.module.css';
import css from '../CapeSwapShopToolsPage/CapeSwapShopToolsPage.module.css';

const OFF_KEY = 'capeswapEmailOff';

/**
 * Has this member switched cart reminder emails off? Read from metadata, which only the
 * server writes.
 */
export const cartEmailsOffFor = currentUser =>
  currentUser?.attributes?.profile?.metadata?.[OFF_KEY]?.cart === true;

// The parts of an unsubscribe link: /email-settings?u=<member>&l=cart&t=<check code>
const linkOf = search => {
  const params = new URLSearchParams(search || '');
  const link = { u: params.get('u'), l: params.get('l'), t: params.get('t') };
  return link.u && link.t && link.l === 'cart' ? link : null;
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
        <FormattedMessage id="HeroDrop.emailSettings.cart.title" />
      </h2>
      {state === 'done' ? (
        <>
          <p className={deals.good} role="status">
            <FormattedMessage id="HeroDrop.emailSettings.link.done" />
          </p>
          <p className={deals.note}>
            <FormattedMessage id="HeroDrop.emailSettings.link.undo" />
          </p>
        </>
      ) : (
        <>
          <p className={deals.text}>
            <FormattedMessage id="HeroDrop.emailSettings.link.ask" />
          </p>
          <div className={deals.actions}>
            <PillButton variant="primary" onClick={turnOff} disabled={state === 'busy'}>
              <FormattedMessage id="HeroDrop.emailSettings.link.button" />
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
 * For a signed-in member: cart reminder emails on or off.
 */
const MemberSetting = ({ currentUser }) => {
  const dispatch = useDispatch();
  const [state, setState] = useState({ busy: false, error: false, wanted: null });
  const isOn = state.wanted != null ? state.wanted : !cartEmailsOffFor(currentUser);
  const change = () => {
    const wanted = !isOn;
    setState({ busy: true, error: false, wanted: state.wanted });
    safetyFetch('/api/capeswap/email/preferences', { cart: wanted }).then(answer => {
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
    <section className={deals.panel} aria-labelledby="capeswapEmailCart">
      <h2 id="capeswapEmailCart" className={deals.panelTitle}>
        <FormattedMessage id="HeroDrop.emailSettings.cart.title" />
      </h2>
      <p className={deals.text}>
        <FormattedMessage id="HeroDrop.emailSettings.cart.text" />
      </p>
      <p className={isOn ? deals.good : deals.note} role="status" data-testid="cart-emails-state">
        <FormattedMessage
          id={isOn ? 'HeroDrop.emailSettings.cart.on' : 'HeroDrop.emailSettings.cart.off'}
        />
      </p>
      <div className={deals.actions}>
        <PillButton variant="secondary" onClick={change} disabled={state.busy}>
          <FormattedMessage
            id={isOn ? 'HeroDrop.emailSettings.cart.turnOff' : 'HeroDrop.emailSettings.cart.turnOn'}
          />
        </PillButton>
      </div>
      {state.error ? (
        <p className={deals.error} role="alert">
          <FormattedMessage id="HeroDrop.emailSettings.cart.error" />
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
            <MemberSetting currentUser={currentUser} />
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
