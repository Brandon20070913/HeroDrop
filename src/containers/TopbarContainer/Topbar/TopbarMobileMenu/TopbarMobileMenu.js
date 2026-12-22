/**
 *  TopbarMobileMenu prints the menu content for authenticated user or
 * shows login actions for those who are not authenticated.
 */
import React from 'react';
import { useSelector } from 'react-redux';
import { useLocation } from 'react-router-dom';
import classNames from 'classnames';

import { ACCOUNT_SETTINGS_PAGES } from '../../../../routing/routeConfiguration';
import { FormattedMessage } from '../../../../util/reactIntl';
import { ensureCurrentUser } from '../../../../util/data';
import { useDisplayCurrency } from '../../../../context/displayCurrencyContext';
import { selectCartCount } from '../../../../ducks/cart.duck';
import { isPremiumOn } from '../../../../util/heroDropPremium';
import { useAiFeatures } from '../../../../util/capeswapAi';
import { authLinkTo } from '../../../../util/capeswapAuthReturn';
import { SELL_FORM_ROUTE } from '../../../../util/capeswapSellLink';
import { findMenuFor } from '../../../../util/capeswapMegaMenu';
import MegaMenuMobileSection from '../../../../components/MegaMenu/MegaMenuMobileSection';

import {
  AvatarLarge,
  CurrencyPicker,
  ExternalLink,
  InlineTextButton,
  NamedLink,
  NotificationBadge,
  SellLink,
} from '../../../../components';

import IconGlobe from '../IconGlobe';
import { useOwnProfileLink } from '../ownProfileLink';
import FamilyModeSwitch from '../../../../components/CapeSwapFirsts/FamilyModeSwitch';
import { useFirst } from '../../../../util/capeswapFirsts';

import css from './TopbarMobileMenu.module.css';

// HeroDrop: "Translate" near the bottom of the menu. Topbar.js works out where it goes
// and passes nothing when that address is not a page yet. Then the link is left out.
const TranslateLink = ({ linkConfig, intl, marketplaceName }) => {
  if (!linkConfig) {
    return null;
  }
  const { route, href } = linkConfig;
  const ariaLabel = intl.formatMessage(
    { id: 'HeroDrop.topbar.translateLabel' },
    { marketplaceName }
  );
  const content = (
    <>
      <IconGlobe className={css.translateIcon} />
      <FormattedMessage id="HeroDrop.topbar.translate" />
    </>
  );
  return route ? (
    <NamedLink
      className={css.translateLink}
      name={route.name}
      params={route.params}
      to={route.to}
      ariaLabel={ariaLabel}
    >
      {content}
    </NamedLink>
  ) : (
    <ExternalLink className={css.translateLink} href={href} aria-label={ariaLabel}>
      {content}
    </ExternalLink>
  );
};

const CustomLinkComponent = ({ linkConfig, currentPage }) => {
  const { group, text, type, href, route } = linkConfig;

  // CapeSwap: a shop bar item with a big menu (config/configMegaMenu.js) opens like a drawer
  // here, with the same links. The page itself is its "Shop all" link.
  const megaMenu = findMenuFor(linkConfig);
  if (megaMenu) {
    return <MegaMenuMobileSection linkConfig={linkConfig} menu={megaMenu} />;
  }
  const getCurrentPageClass = page => {
    const hasPageName = name => currentPage?.indexOf(name) === 0;
    const isCMSPage = pageId => hasPageName('CMSPage') && currentPage === `${page}:${pageId}`;
    const isInboxPage = tab => hasPageName('InboxPage') && currentPage === `${page}:${tab}`;
    const isCurrentPage = currentPage === page;

    return isCMSPage(route?.params?.pageId) || isInboxPage(route?.params?.tab) || isCurrentPage
      ? css.currentPage
      : null;
  };

  // Note: if the config contains 'route' keyword,
  // then in-app linking config has been resolved already.
  if (type === 'internal' && route) {
    // Internal link
    const { name, params, to } = route || {};
    const className = classNames(css.navigationLink, getCurrentPageClass(name));
    // A menu link to the sell form follows the site's sell link rule
    const PageLink = name === SELL_FORM_ROUTE ? SellLink : NamedLink;
    return (
      <li className={className}>
        <PageLink name={name} params={params} to={to}>
          <span className={css.menuItemBorder} />
          {text}
        </PageLink>
      </li>
    );
  }
  return (
    <li className={css.navigationLink}>
      <ExternalLink href={href}>
        <span className={css.menuItemBorder} />
        {text}
      </ExternalLink>
    </li>
  );
};

/**
 * Menu for mobile layout (opens through hamburger icon)
 *
 * @component
 * @param {Object} props
 * @param {boolean} props.isAuthenticated
 * @param {string?} props.currentPage
 * @param {boolean} props.currentUserHasListings
 * @param {Object?} props.currentUser API entity
 * @param {number} props.notificationCount
 * @param {Array<Object>} props.customLinks Contains object like { group, text, type, href, route }
 * @param {Object?} props.translateLink resolved link for "Translate", or null to leave it out
 * @param {string?} props.marketplaceName
 * @param {Object} props.intl
 * @param {Function} props.onLogout
 * @returns {JSX.Element} search icon
 */
const TopbarMobileMenu = props => {
  const {
    isAuthenticated,
    currentPage,
    inboxTab,
    currentUser,
    notificationCount = 0,
    customLinks,
    onLogout,
    showCreateListingsLink,
    translateLink,
    marketplaceName,
    intl,
  } = props;

  const { isOn: showCurrency } = useDisplayCurrency();
  const familyModeOn = useFirst('familyMode');
  // The menu opens through the address (?mobilemenu=open); authLinkTo leaves that out
  const authBack = authLinkTo(useLocation());
  // CapeSwap: "Set up your shop" shows in the menu while Shop set up is switched on
  const aiFeatures = useAiFeatures();
  // HeroDrop: how many items are in the cart. Read from the user data that is loaded already.
  const cartCount = useSelector(selectCartCount);
  const user = ensureCurrentUser(currentUser);
  // CapeSwap: the member's own public profile, as in the desktop menu
  const ownProfile = useOwnProfileLink(currentUser);

  const extraLinks = customLinks.map((linkConfig, index) => {
    return (
      <CustomLinkComponent
        key={`${linkConfig.text}_${index}`}
        linkConfig={linkConfig}
        currentPage={currentPage}
      />
    );
  });

  // HeroDrop: "Translate", the display currency button and CapeSwap Family Mode (10) share
  // one row near the bottom
  const translateLinkMaybe =
    translateLink || showCurrency || familyModeOn ? (
      <div className={css.translate}>
        <TranslateLink linkConfig={translateLink} intl={intl} marketplaceName={marketplaceName} />
        <CurrencyPicker buttonClassName={css.translateLink} />
        <FamilyModeSwitch className={css.translateLink} tone="light" />
      </div>
    ) : null;

  const createListingsLinkMaybe = showCreateListingsLink ? (
    <SellLink className={css.createNewListingLink}>
      <FormattedMessage id="TopbarMobileMenu.newListingLink" />
    </SellLink>
  ) : null;

  // HeroDrop Premium: a link to the membership page, only while Premium is switched on.
  // Signed-out visitors get it too: the page tells them to create an account to join.
  const premiumLinkMaybe = isPremiumOn() ? (
    <li
      className={classNames(css.navigationLink, {
        [css.currentPage]: currentPage === 'PremiumPage',
      })}
    >
      <NamedLink name="PremiumPage">
        <FormattedMessage id="HeroDrop.premium.link" />
      </NamedLink>
    </li>
  ) : null;

  // HeroDrop: "Help" opens the Customer Service page, signed in or not
  const helpLink = (
    <li
      className={classNames(css.navigationLink, {
        [css.currentPage]: currentPage === 'CustomerServicePage',
      })}
    >
      <NamedLink name="CustomerServicePage">
        <FormattedMessage id="HeroDrop.topbar.help" />
      </NamedLink>
    </li>
  );

  if (!isAuthenticated) {
    // User friction #28: signing in or up from the menu comes back to this page after
    const signup = (
      <NamedLink name="SignupPage" className={css.signupLink} to={authBack}>
        <FormattedMessage id="TopbarMobileMenu.signupLink" />
      </NamedLink>
    );

    const login = (
      <NamedLink name="LoginPage" className={css.loginLink} to={authBack}>
        <FormattedMessage id="TopbarMobileMenu.loginLink" />
      </NamedLink>
    );

    const signupOrLogin = (
      <span className={css.authenticationLinks}>
        <FormattedMessage
          id="TopbarMobileMenu.signupOrLogin"
          values={{ lineBreak: <br />, signup, login }}
        />
      </span>
    );
    return (
      <nav className={css.root}>
        <div className={css.content}>
          <div className={css.authenticationGreeting}>
            <FormattedMessage
              id="TopbarMobileMenu.unauthorizedGreeting"
              values={{ lineBreak: <br />, signupOrLogin }}
            />
          </div>

          <ul className={css.customLinksWrapper}>
            {premiumLinkMaybe}
            {helpLink}
            {extraLinks}
          </ul>
          {translateLinkMaybe}

          <div className={css.spacer} />
        </div>
        <div className={css.footer}>{createListingsLinkMaybe}</div>
      </nav>
    );
  }

  const notificationCountBadge =
    notificationCount > 0 ? (
      <NotificationBadge className={css.notificationBadge} count={notificationCount} />
    ) : null;

  const displayName = user.attributes.profile.firstName;
  const currentPageClass = page => {
    const isAccountSettingsPage =
      page === 'AccountSettingsPage' && ACCOUNT_SETTINGS_PAGES.includes(currentPage);
    const isInboxPage = currentPage?.indexOf('InboxPage') === 0 && page?.indexOf('InboxPage') === 0;
    return currentPage === page || isAccountSettingsPage || isInboxPage ? css.currentPage : null;
  };

  const manageListingsLinkMaybe = showCreateListingsLink ? (
    <li className={classNames(css.navigationLink, currentPageClass('ManageListingsPage'))}>
      <NamedLink name="ManageListingsPage">
        <FormattedMessage id="TopbarMobileMenu.yourListingsLink" />
      </NamedLink>
    </li>
  ) : null;

  // CapeSwap: the way back to Shop set up after its banner is gone
  const shopSetupLinkMaybe =
    showCreateListingsLink && aiFeatures.shopSetup ? (
      <li className={classNames(css.navigationLink, currentPageClass('CapeSwapShopSetupPage'))}>
        <NamedLink name="CapeSwapShopSetupPage">
          <FormattedMessage id="HeroDrop.shopSetup.menuLink" />
        </NamedLink>
      </li>
    ) : null;

  return (
    <div className={css.root}>
      <AvatarLarge className={css.avatar} user={currentUser} />
      <div className={css.content}>
        <span className={css.greeting}>
          <FormattedMessage id="TopbarMobileMenu.greeting" values={{ displayName }} />
        </span>
        <InlineTextButton rootClassName={css.logoutButton} onClick={onLogout}>
          <FormattedMessage id="TopbarMobileMenu.logoutLink" />
        </InlineTextButton>

        <ul className={css.accountLinksWrapper}>
          {/* CapeSwap: the member's own public profile, first, as in the desktop menu */}
          {ownProfile.linkProps ? (
            <li
              className={classNames(css.navigationLink, {
                [css.currentPage]: ownProfile.isCurrent,
              })}
            >
              <NamedLink name={ownProfile.linkProps.name} params={ownProfile.linkProps.params}>
                <FormattedMessage id="HeroDrop.topbar.viewProfile" />
              </NamedLink>
            </li>
          ) : null}
          <li className={classNames(css.inbox, currentPageClass(`InboxPage:${inboxTab}`))}>
            <NamedLink name="InboxPage" params={{ tab: inboxTab }}>
              <FormattedMessage id="TopbarMobileMenu.inboxLink" />
              {notificationCountBadge}
            </NamedLink>
          </li>
          {/* HeroDrop: the listings saved with the heart */}
          <li className={classNames(css.navigationLink, currentPageClass('FavoriteListingsPage'))}>
            <NamedLink name="FavoriteListingsPage">
              <FormattedMessage id="HeroDrop.hearts.link" />
            </NamedLink>
          </li>
          {/* HeroDrop: the shopping cart */}
          <li className={classNames(css.navigationLink, currentPageClass('CartPage'))}>
            <NamedLink name="CartPage">
              {cartCount > 0 ? (
                <FormattedMessage
                  id="HeroDrop.cart.menuLinkWithCount"
                  values={{ count: cartCount }}
                />
              ) : (
                <FormattedMessage id="HeroDrop.cart.menuLink" />
              )}
            </NamedLink>
          </li>
          {manageListingsLinkMaybe}
          {shopSetupLinkMaybe}
          {premiumLinkMaybe}
          <li className={classNames(css.navigationLink, currentPageClass('ProfileSettingsPage'))}>
            <NamedLink name="ProfileSettingsPage">
              <FormattedMessage id="TopbarMobileMenu.profileSettingsLink" />
            </NamedLink>
          </li>
          <li className={classNames(css.navigationLink, currentPageClass('AccountSettingsPage'))}>
            <NamedLink name="AccountSettingsPage">
              <FormattedMessage id="TopbarMobileMenu.accountSettingsLink" />
            </NamedLink>
          </li>
        </ul>
        <ul className={css.customLinksWrapper}>
          {helpLink}
          {extraLinks}
        </ul>
        {translateLinkMaybe}
        <div className={css.spacer} />
      </div>
      <div className={css.footer}>{createListingsLinkMaybe}</div>
    </div>
  );
};

export default TopbarMobileMenu;
