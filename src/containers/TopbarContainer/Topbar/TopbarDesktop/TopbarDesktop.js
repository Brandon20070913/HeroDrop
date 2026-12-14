import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import classNames from 'classnames';

import configHeroDrop from '../../../../config/configHeroDrop';
import configMegaMenu from '../../../../config/configMegaMenu';
import { useRouteConfiguration } from '../../../../context/routeConfigurationContext';
import { findRouteByRouteName } from '../../../../util/routes';
import { FormattedMessage } from '../../../../util/reactIntl';
import { ACCOUNT_SETTINGS_PAGES } from '../../../../routing/routeConfiguration';
import { showCreateListingLinkForUser } from '../../../../util/userHelpers';
import { isPremiumOn } from '../../../../util/heroDropPremium';
import { useDisplayCurrency } from '../../../../context/displayCurrencyContext';
import { useAiFeatures } from '../../../../util/capeswapAi';
import { authLinkTo } from '../../../../util/capeswapAuthReturn';
import {
  Avatar,
  CartLink,
  CurrencyPicker,
  ExternalLink,
  InlineTextButton,
  LinkedLogo,
  Menu,
  MenuLabel,
  MenuContent,
  MenuItem,
  NamedLink,
} from '../../../../components';

import { useMegaMenu } from '../../../../components/MegaMenu/useMegaMenu';

import IconGlobe from '../IconGlobe';
import TopbarSearchForm from '../TopbarSearchForm/TopbarSearchForm';
import { useOwnProfileLink } from '../ownProfileLink';

import FamilyModeSwitch from '../../../../components/CapeSwapFirsts/FamilyModeSwitch';

import css from './TopbarDesktop.module.css';

// User friction #28: signing in or up from the top bar comes back to this page after
const SignupLink = () => {
  const location = useLocation();
  return (
    <NamedLink
      id="signup-link"
      name="SignupPage"
      className={css.topbarLink}
      to={authLinkTo(location)}
    >
      <span className={css.topbarLinkLabel}>
        <FormattedMessage id="TopbarDesktop.signup" />
      </span>
    </NamedLink>
  );
};

const LoginLink = () => {
  const location = useLocation();
  return (
    <NamedLink
      id="login-link"
      name="LoginPage"
      className={css.topbarLink}
      to={authLinkTo(location)}
    >
      <span className={css.topbarLinkLabel}>
        <FormattedMessage id="TopbarDesktop.login" />
      </span>
    </NamedLink>
  );
};

// HeroDrop: "Help" opens the Customer Service page. It shows only on wide screens (from
// 1280px), where the search box keeps enough room (see .helpLink in TopbarDesktop.module.css).
// On a phone the menu has it.
const HelpLink = ({ isCurrentPage }) => (
  <NamedLink
    id="help-link"
    className={classNames(css.topbarLink, css.helpLink, {
      [css.topbarLinkCurrent]: isCurrentPage,
    })}
    name="CustomerServicePage"
  >
    <FormattedMessage id="HeroDrop.topbar.help" />
  </NamedLink>
);

const InboxLink = ({ notificationCount, inboxTab, isCurrentPage }) => {
  const notificationDot = notificationCount > 0 ? <div className={css.notificationDot} /> : null;
  return (
    <NamedLink
      id="inbox-link"
      className={classNames(css.topbarLink, { [css.topbarLinkCurrent]: isCurrentPage })}
      name="InboxPage"
      params={{ tab: inboxTab }}
    >
      <span className={css.topbarLinkLabel}>
        <FormattedMessage id="TopbarDesktop.inbox" />
        {notificationDot}
      </span>
    </NamedLink>
  );
};

// HeroDrop: "Translate" with a globe icon. Topbar.js works out where it goes from
// configHeroDrop.translatePath and passes nothing when that address is not a page yet.
const TranslateLink = ({ linkConfig, intl, marketplaceName }) => {
  if (!linkConfig) {
    return null;
  }
  const { route, href } = linkConfig;
  const ariaLabel = intl.formatMessage(
    { id: 'HeroDrop.topbar.translateLabel' },
    { marketplaceName }
  );
  // The word is in its own span so a narrow laptop screen can show the globe alone
  // (see .translateText in TopbarDesktop.module.css).
  const content = (
    <>
      <IconGlobe className={css.translateIcon} />
      <span className={css.translateText}>
        <FormattedMessage id="HeroDrop.topbar.translate" />
      </span>
    </>
  );
  const linkClasses = classNames(css.topbarLink, css.translateLink);
  return route ? (
    <NamedLink
      id="translate-link"
      className={linkClasses}
      name={route.name}
      params={route.params}
      to={route.to}
      ariaLabel={ariaLabel}
    >
      {content}
    </NamedLink>
  ) : (
    <ExternalLink className={linkClasses} href={href} aria-label={ariaLabel}>
      {content}
    </ExternalLink>
  );
};

// HeroDrop: the red pill. It is the template's "post a new listing" link with its own label.
const CreateListingLink = () => {
  return (
    <NamedLink id="create-listing-link" name="NewListingPage" className={css.createListingLink}>
      <FormattedMessage id="TopbarDesktop.createListing" />
    </NamedLink>
  );
};

// The account menu's items, the same in both ways of opening it (see ProfileMenu)
const profileMenuItems = props => {
  const {
    currentPage,
    profileLink,
    isOwnProfilePage,
    onLogout,
    showManageListingsLink,
    showShopSetupLink,
  } = props;
  const currentPageClass = page => {
    const isAccountSettingsPage =
      page === 'AccountSettingsPage' && ACCOUNT_SETTINGS_PAGES.includes(currentPage);
    return currentPage === page || isAccountSettingsPage ? css.currentPage : null;
  };

  return [
    // CapeSwap: the member's own public profile, the same page the avatar opens
    profileLink ? (
      <MenuItem key="ViewProfilePage">
        <NamedLink
          className={classNames(css.menuLink, { [css.currentPage]: isOwnProfilePage })}
          name={profileLink.name}
          params={profileLink.params}
        >
          <span className={css.menuItemBorder} />
          <FormattedMessage id="HeroDrop.topbar.viewProfile" />
        </NamedLink>
      </MenuItem>
    ) : null,
    // HeroDrop: the listings saved with the heart
    <MenuItem key="FavoriteListingsPage">
      <NamedLink
        className={classNames(css.menuLink, currentPageClass('FavoriteListingsPage'))}
        name="FavoriteListingsPage"
      >
        <span className={css.menuItemBorder} />
        <FormattedMessage id="HeroDrop.favorites.link" />
      </NamedLink>
    </MenuItem>,
    showManageListingsLink ? (
      <MenuItem key="ManageListingsPage">
        <NamedLink
          className={classNames(css.menuLink, currentPageClass('ManageListingsPage'))}
          name="ManageListingsPage"
        >
          <span className={css.menuItemBorder} />
          <FormattedMessage id="TopbarDesktop.yourListingsLink" />
        </NamedLink>
      </MenuItem>
    ) : null,
    // CapeSwap: the way back to Shop set up after its banner is gone
    showShopSetupLink ? (
      <MenuItem key="CapeSwapShopSetupPage">
        <NamedLink
          className={classNames(css.menuLink, currentPageClass('CapeSwapShopSetupPage'))}
          name="CapeSwapShopSetupPage"
        >
          <span className={css.menuItemBorder} />
          <FormattedMessage id="HeroDrop.shopSetup.menuLink" />
        </NamedLink>
      </MenuItem>
    ) : null,
    // HeroDrop Premium: the membership page, only while Premium is switched on
    isPremiumOn() ? (
      <MenuItem key="PremiumPage">
        <NamedLink
          className={classNames(css.menuLink, currentPageClass('PremiumPage'))}
          name="PremiumPage"
        >
          <span className={css.menuItemBorder} />
          <FormattedMessage id="HeroDrop.premium.link" />
        </NamedLink>
      </MenuItem>
    ) : null,
    <MenuItem key="ProfileSettingsPage">
      <NamedLink
        className={classNames(css.menuLink, currentPageClass('ProfileSettingsPage'))}
        name="ProfileSettingsPage"
      >
        <span className={css.menuItemBorder} />
        <FormattedMessage id="TopbarDesktop.profileSettingsLink" />
      </NamedLink>
    </MenuItem>,
    <MenuItem key="AccountSettingsPage">
      <NamedLink
        className={classNames(css.menuLink, currentPageClass('AccountSettingsPage'))}
        name="AccountSettingsPage"
      >
        <span className={css.menuItemBorder} />
        <FormattedMessage id="TopbarDesktop.accountSettingsLink" />
      </NamedLink>
    </MenuItem>,
    <MenuItem key="logout">
      <InlineTextButton rootClassName={css.logoutButton} onClick={onLogout}>
        <span className={css.menuItemBorder} />
        <FormattedMessage id="TopbarDesktop.logout" />
      </InlineTextButton>
    </MenuItem>,
  ];
};

// The old way: the avatar is a button and a click opens the menu
// (configHeroDrop.profileMenuOpensOnHover set to false)
const ClickProfileMenu = props => {
  const { currentUser, intl } = props;
  return (
    <Menu skipFocusOnNavigation={true}>
      <MenuLabel
        id="profile-menu-label"
        className={css.profileMenuLabel}
        isOpenClassName={css.profileMenuIsOpen}
        ariaLabel={intl.formatMessage({ id: 'TopbarDesktop.screenreader.profileMenu' })}
      >
        <Avatar className={css.avatar} user={currentUser} disableProfileLink disableTitle />
      </MenuLabel>
      <MenuContent className={css.profileMenuContent}>{profileMenuItems(props)}</MenuContent>
    </Menu>
  );
};

const PROFILE_MENU_KEY = 'profile';
const PROFILE_MENU_CONTENT_ID = 'profile-menu-content';

/**
 * CapeSwap: the avatar is a link to the member's own public profile. The account menu opens
 * like the shop bar's menus (MegaMenu/useMegaMenu.js, with the same timing from
 * config/configMegaMenu.js): when the mouse rests on the avatar, and it stays open while the
 * mouse is on the avatar or the menu. On a touch screen the first tap opens the menu instead of
 * following the link. Tabbing onto the avatar opens it too, and Esc closes it. After a click
 * on the avatar the menu stays closed until the mouse leaves it, so it does not open over the
 * profile page the click opened.
 */
const HoverProfileMenu = props => {
  const { currentUser, profileLink, profilePathname, onLogout, intl } = props;
  const routeConfiguration = useRouteConfiguration();
  const hoverMenu = useMegaMenu({
    openDelayMs: configMegaMenu.openDelayMs,
    closeDelayMs: configMegaMenu.closeDelayMs,
    openOnFocus: true,
    stayClosedAfterClick: true,
  });
  const contentRef = useRef(null);
  const isOpen = hoverMenu.openKey === PROFILE_MENU_KEY;

  // The menu's place is measured while drawing (see menuPosition). A narrower window draws it
  // again, so the hidden menu never sticks out past the right edge (no sideways scrolling).
  const [, setWindowWidth] = useState(null);
  useEffect(() => {
    // Browsers send at most one resize event per screen frame
    const onResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const avatar = (
    <Avatar className={css.avatar} user={currentUser} disableProfileLink disableTitle />
  );

  // While the member's data is still loading there is no address yet: the avatar is only a picture
  if (!profileLink) {
    return (
      <div className={css.profileMenu}>
        <span className={css.profileMenuLabel}>{avatar}</span>
      </div>
    );
  }

  // The menu lines up with the avatar's left edge, or its right edge when there is no room on
  // the right (the same rule as the shared Menu component). Before it can be measured it waits,
  // hidden, at the avatar's right edge: from there it cannot widen the page, and it does not
  // slide in from far off the screen the first time it opens.
  const menuPosition = () => {
    const wrapper = hoverMenu.navRef.current;
    const content = contentRef.current;
    if (wrapper && content && typeof window !== 'undefined') {
      const labelWidth = wrapper.offsetWidth;
      const distanceToRight = window.innerWidth - wrapper.getBoundingClientRect().right;
      const widerThanLabel = content.offsetWidth - labelWidth;
      return distanceToRight < widerThanLabel
        ? { right: 0, minWidth: labelWidth }
        : { left: 0, minWidth: labelWidth };
    }
    return { right: 0 };
  };

  // Like the other links: the profile page starts loading when the mouse is over the avatar
  const preload = () => {
    const Page = findRouteByRouteName(profileLink.name, routeConfiguration)?.component;
    if (Page?.preload) {
      Page.preload();
    }
  };

  const onLogoutClick = () => {
    hoverMenu.close();
    onLogout();
  };

  return (
    <div
      ref={hoverMenu.navRef}
      className={css.profileMenu}
      {...hoverMenu.itemWrapperProps(PROFILE_MENU_KEY, true)}
    >
      <Link
        id="profile-menu-label"
        to={profilePathname}
        className={classNames(css.profileMenuLabel, css.profileMenuLink, {
          [css.profileMenuIsOpen]: isOpen,
        })}
        aria-label={intl.formatMessage({ id: 'HeroDrop.topbar.yourProfile' })}
        aria-haspopup="true"
        aria-expanded={isOpen}
        {...(isOpen ? { 'aria-controls': PROFILE_MENU_CONTENT_ID } : {})}
        onMouseOver={preload}
        onTouchStart={preload}
        {...hoverMenu.itemProps(PROFILE_MENU_KEY, true)}
      >
        {avatar}
      </Link>
      <div id={PROFILE_MENU_CONTENT_ID} {...hoverMenu.panelProps}>
        <MenuContent
          className={classNames(css.profileMenuContent, css.profileMenuContentHover)}
          contentRef={node => {
            contentRef.current = node;
          }}
          isOpen={isOpen}
          style={menuPosition()}
        >
          {profileMenuItems({ ...props, onLogout: onLogoutClick })}
        </MenuContent>
      </div>
    </div>
  );
};

/**
 * The avatar and the account menu. configHeroDrop.profileMenuOpensOnHover (true) picks the
 * hover way; false brings back the old click-to-open menu.
 */
const ProfileMenu = props => {
  const opensOnHover = configHeroDrop.profileMenuOpensOnHover !== false;
  return opensOnHover ? <HoverProfileMenu {...props} /> : <ClickProfileMenu {...props} />;
};

/**
 * Topbar for desktop layout
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to components own css.root
 * @param {string?} props.rootClassName overwrite components own css.root
 * @param {CurrentUser} props.currentUser API entity
 * @param {string?} props.currentPage
 * @param {boolean} props.isAuthenticated
 * @param {number} props.notificationCount
 * @param {Function} props.onLogout
 * @param {Function} props.onSearchSubmit
 * @param {Object?} props.initialSearchFormValues
 * @param {Object} props.intl
 * @param {Object} props.config
 * @param {boolean} props.showSearchForm
 * @param {boolean} props.showCreateListingsLink
 * @param {string} props.inboxTab
 * @param {Object?} props.translateLink resolved link for "Translate", or null to leave it out
 * @returns {JSX.Element} search icon
 */
const TopbarDesktop = props => {
  const {
    className,
    config,
    currentUser,
    currentPage,
    rootClassName,
    notificationCount = 0,
    intl,
    isAuthenticated,
    onLogout,
    onSearchSubmit,
    initialSearchFormValues = {},
    showSearchForm,
    showCreateListingsLink,
    inboxTab,
    translateLink,
  } = props;
  const [mounted, setMounted] = useState(false);
  // CapeSwap: the member's own public profile, opened by the avatar and "View profile"
  const ownProfile = useOwnProfileLink(currentUser);
  // HeroDrop: is the display currency button shown? It decides how much room the row keeps.
  const { isOn: showCurrency } = useDisplayCurrency();
  // CapeSwap: "Set up your shop" shows in the menu while Shop set up is switched on
  const aiFeatures = useAiFeatures();

  useEffect(() => {
    setMounted(true);
  }, []);

  const marketplaceName = config.marketplaceName;
  const authenticatedOnClientSide = mounted && isAuthenticated;
  const isAuthenticatedOrJustHydrated = isAuthenticated || !mounted;

  // Create-listing visibility depends on currentUser. Until mount, use the anonymous rule on
  // both SSR and the first client render so the markup matches (avoids React #418/#425).
  const showCreateListingsLinkHydrationSafe = mounted
    ? showCreateListingsLink
    : showCreateListingLinkForUser(config, null);

  const classes = classNames(rootClassName || css.root, className);

  const inboxLinkMaybe = authenticatedOnClientSide ? (
    <InboxLink
      notificationCount={notificationCount}
      inboxTab={inboxTab}
      isCurrentPage={!!currentPage && currentPage.indexOf('InboxPage') === 0}
    />
  ) : null;

  const profileMenuMaybe = authenticatedOnClientSide ? (
    <ProfileMenu
      currentPage={currentPage}
      currentUser={currentUser}
      profileLink={ownProfile.linkProps}
      profilePathname={ownProfile.pathname}
      isOwnProfilePage={ownProfile.isCurrent}
      onLogout={onLogout}
      showManageListingsLink={showCreateListingsLink}
      showShopSetupLink={!!showCreateListingsLink && !!aiFeatures.shopSetup}
      intl={intl}
    />
  ) : null;

  const signupLinkMaybe = isAuthenticatedOrJustHydrated ? null : <SignupLink />;
  const loginLinkMaybe = isAuthenticatedOrJustHydrated ? null : <LoginLink />;

  const searchFormMaybe = showSearchForm ? (
    <TopbarSearchForm
      className={css.searchLink}
      desktopInputRoot={css.searchField}
      onSubmit={onSearchSubmit}
      initialValues={initialSearchFormValues}
      appConfig={config}
    />
  ) : (
    <div className={css.spacer} />
  );

  // HeroDrop: the links the owner adds in Console are not in this dark row.
  // The ShopMenuBar component shows them in the white row under it.

  const createListingLinkMaybe = showCreateListingsLinkHydrationSafe ? <CreateListingLink /> : null;

  return (
    <nav
      className={classes}
      aria-label={intl.formatMessage({ id: 'TopbarDesktop.screenreader.topbarNavigation' })}
    >
      <div className={css.content}>
        <LinkedLogo
          id="logo-topbar-desktop"
          rootClassName={css.logoLink}
          layout="desktop"
          alt={intl.formatMessage({ id: 'TopbarDesktop.logo' }, { marketplaceName })}
          linkToExternalSite={config?.topbar?.logoLink}
        />
        {searchFormMaybe}

        <div
          className={classNames(css.account, {
            [css.accountWithTranslate]: !!translateLink,
            [css.accountWithCurrency]: showCurrency,
          })}
        >
          <HelpLink isCurrentPage={currentPage === 'CustomerServicePage'} />
          <TranslateLink linkConfig={translateLink} intl={intl} marketplaceName={marketplaceName} />
          {/* HeroDrop: the display currency button, right next to "Translate" */}
          <CurrencyPicker buttonClassName={css.topbarLink} />
          {/* CapeSwap Family Mode (10): hides mature listings while it is on */}
          <FamilyModeSwitch className={css.topbarLink} />
          {inboxLinkMaybe}
          {profileMenuMaybe}
          {signupLinkMaybe}
          {loginLinkMaybe}
          {/* HeroDrop: the shopping cart, just before the red pill */}
          <CartLink id="cart-link" />
          {createListingLinkMaybe}
        </div>
      </div>
    </nav>
  );
};

export default TopbarDesktop;
