import React from 'react';
import { useSelector } from 'react-redux';
import { Link, useLocation } from 'react-router-dom';

import configHeroDropPremium from '../../config/configHeroDropPremium';
import configHeroDropGold from '../../config/configHeroDropGold';
import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { parse } from '../../util/urlHelpers';
import { showCreateListingLinkForUser, showPaymentDetailsForUser } from '../../util/userHelpers';
import { useMountedBeforePaint } from '../../util/capeswapSafety';
import {
  getPremiumManageUrl,
  getPremiumManageUrlFor,
  getPremiumPagePath,
  isPremiumMember,
  isPremiumOn,
} from '../../util/heroDropPremium';
import {
  getGoldManageUrl,
  getGoldManageUrlFor,
  isGoldMember,
  isGoldOn,
} from '../../util/heroDropGold';
import { isScrollingDisabled } from '../../ducks/ui.duck';

import { H3, LayoutSideNavigation, Page, UserNav } from '../../components';
import MembershipBilling from '../../components/CapeSwapNew12/MembershipBilling';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';
import NotFoundPage from '../NotFoundPage/NotFoundPage';
import CancelByEmail from '../PremiumPage/CancelByEmail';
import ManageMembership from '../PremiumPage/ManageMembership';

import css from './MembershipPage.module.css';

// What Stripe adds to this page's address after a payment: /account/membership?joined=gold
export const JOINED_VALUES = ['premium-monthly', 'premium-yearly', 'gold'];

const IconMember = () => (
  <svg
    className={css.memberIcon}
    width="22"
    height="22"
    viewBox="0 0 24 24"
    aria-hidden="true"
    focusable="false"
  >
    <circle className={css.memberIconDisc} cx="12" cy="12" r="11" />
    <path className={css.memberIconCheck} d="M7 12.4l3.3 3.3L17 9" />
  </svg>
);

/**
 * Account settings > Membership (/account/membership): the member's CapeSwap Premium and Gold
 * in one place.
 *
 * - Which membership they have (from the account's metadata, which only the owner can set), or
 *   "You don't have a membership" with a link to the plans.
 * - When it renews and what was charged (MembershipBilling, read from Stripe by the server).
 * - "Manage membership": Stripe's own page, where they change or cancel and find their
 *   invoices. It shows to everyone, so someone whose membership just ended can still reach
 *   their invoices. Without the link, who to email (CancelByEmail).
 * - After a payment Stripe can send the member here with ?joined=premium-monthly,
 *   premium-yearly or gold: a thank-you line says the membership can take a minute to show.
 *
 * "Not found" while both Premium and Gold are switched off. The server draws pages signed out,
 * so what depends on who is signed in is drawn once the page runs in the browser.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.premiumConfig the Premium settings. Defaults to configHeroDropPremium.js
 * @param {Object?} props.goldConfig the Gold settings. Defaults to configHeroDropGold.js
 * @param {Object?} props.staticContext from the router (server-side "not found")
 * @returns {JSX.Element}
 */
export const MembershipPageComponent = props => {
  const {
    premiumConfig = configHeroDropPremium,
    goldConfig = configHeroDropGold,
    staticContext,
  } = props;
  const config = useConfiguration();
  const intl = useIntl();
  const location = useLocation();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));
  const isAuthenticated = useSelector(state => state.auth?.isAuthenticated === true);
  const currentUser = useSelector(state => state.user?.currentUser);

  // The server draws pages signed out. What depends on who is signed in is drawn once the page
  // runs in the browser, before anything is painted, so a member opening this page from another
  // page never sees "You don't have a membership" flash by.
  const mounted = useMountedBeforePaint();

  const premiumOn = isPremiumOn(premiumConfig);
  const goldOn = isGoldOn(goldConfig);
  if (!premiumOn && !goldOn) {
    return <NotFoundPage staticContext={staticContext} />;
  }

  // Read from the address only, so the server and the browser draw it the same
  const joined = JOINED_VALUES.includes(`${parse(location?.search || '').joined || ''}`);

  const user = mounted && isAuthenticated && currentUser?.id ? currentUser : null;
  const isPremium = !!user && isPremiumMember(user, premiumConfig);
  const isGold = !!user && goldOn && isGoldMember(user, goldConfig);
  const isMember = isPremium || isGold;

  // Premium and Gold share one portal link. Until the page runs in the browser it carries
  // nobody's email.
  const manageUrl = mounted
    ? getPremiumManageUrlFor(user, premiumConfig) || getGoldManageUrlFor(user, goldConfig)
    : getPremiumManageUrl(premiumConfig) || getGoldManageUrl(goldConfig);

  const title = intl.formatMessage({ id: 'MembershipPage.title' });
  const showManageListingsLink = showCreateListingLinkForUser(config, user);
  const { showPayoutDetails, showPaymentMethods } = showPaymentDetailsForUser(config, user);

  return (
    <Page title={title} scrollingDisabled={scrollingDisabled} noIndex>
      <LayoutSideNavigation
        topbar={
          <>
            <TopbarContainer
              desktopClassName={css.desktopTopbar}
              mobileClassName={css.mobileTopbar}
            />
            <UserNav currentPage="MembershipPage" showManageListingsLink={showManageListingsLink} />
          </>
        }
        sideNav={null}
        useAccountSettingsNav
        accountSettingsNavProps={{
          currentPage: 'MembershipPage',
          showPaymentMethods,
          showPayoutDetails,
        }}
        footer={<FooterContainer />}
        intl={intl}
      >
        <div className={css.content}>
          <H3 as="h1">{title}</H3>

          {joined ? (
            <p className={css.joinedNote} role="status">
              <FormattedMessage id="MembershipPage.joinedNote" />
            </p>
          ) : null}

          {!mounted ? (
            // Keeps the place while the page finds out who is signed in
            <div className={css.statusPlaceholder} />
          ) : isMember ? (
            <div className={css.memberBox}>
              {isPremium ? (
                <p className={css.memberLine}>
                  <IconMember />
                  <FormattedMessage id="HeroDrop.premium.panel.member" />
                </p>
              ) : null}
              {isGold ? (
                <p className={css.memberLine}>
                  <IconMember />
                  <FormattedMessage id="HeroDrop.gold.page.member" />
                </p>
              ) : null}
            </div>
          ) : joined ? null : (
            // Right after paying, the membership can take a minute to show: no "join" link then,
            // so nobody pays twice
            <div className={css.noMembership}>
              <p className={css.text}>
                <FormattedMessage id="MembershipPage.noMembership" />
              </p>
              {premiumOn ? (
                <Link className={css.link} to={getPremiumPagePath(premiumConfig)}>
                  <FormattedMessage id="MembershipPage.seePlans" />
                </Link>
              ) : null}
            </div>
          )}

          {/* When the membership renews and what was charged */}
          <MembershipBilling isSignedIn={!!user} isMember={isMember} />

          <div className={css.manage}>
            {manageUrl ? (
              <ManageMembership manageUrl={manageUrl} />
            ) : (
              <p className={css.text}>
                <CancelByEmail linkClassName={css.link} />
              </p>
            )}
          </div>
        </div>
      </LayoutSideNavigation>
    </Page>
  );
};

const MembershipPage = props => <MembershipPageComponent {...props} />;

export default MembershipPage;
