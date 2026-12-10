import React, { useState, useEffect } from 'react';
import classNames from 'classnames';

import { FormattedMessage } from '../../../../util/reactIntl';
import { ACCOUNT_SETTINGS_PAGES } from '../../../../routing/routeConfiguration';
import { showCreateListingLinkForUser } from '../../../../util/userHelpers';
import { isPremiumOn } from '../../../../util/heroDropPremium';
import { useDisplayCurrency } from '../../../../context/displayCurrencyContext';
import { useAiFeatures } from '../../../../util/capeswapAi';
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

import IconGlobe from '../IconGlobe';
import TopbarSearchForm from '../TopbarSearchForm/TopbarSearchForm';

import FamilyModeSwitch from '../../../../components/CapeSwapFirsts/FamilyModeSwitch';

import css from './TopbarDesktop.module.css';

const SignupLink = () => {
  return (
    <NamedLink id="signup-link" name="SignupPage" className={css.topbarLink}>
      <span className={css.topbarLinkLabel}>
        <FormattedMessage id="TopbarDesktop.signup" />
      </span>
    </NamedLink>
  );
};

const LoginLink = () => {
  return (
    <NamedLink id="login-link" name="LoginPage" className={css.topbarLink}>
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

const ProfileMenu = ({
  currentPage,
  currentUser,
  onLogout,
  showManageListingsLink,
  showShopSetupLink,
  intl,
}) => {
  const currentPageClass = page => {
    const isAccountSettingsPage =
      page === 'AccountSettingsPage' && ACCOUNT_SETTINGS_PAGES.includes(currentPage);
    return currentPage === page || isAccountSettingsPage ? css.currentPage : null;
  };

  return (
    <Menu skipFocusOnNavigation={true}>
      <MenuLabel
        id="profile-menu-label"
        className={css.profileMenuLabel}
        isOpenClassName={css.profileMenuIsOpen}
        ariaLabel={intl.formatMessage({ id: 'TopbarDesktop.screenreader.profileMenu' })}
      >
        <Avatar className={css.avatar} user={currentUser} disableProfileLink />
      </MenuLabel>
      <MenuContent className={css.profileMenuContent}>
        {/* HeroDrop: the listings saved with the heart */}
        <MenuItem key="FavoriteListingsPage">
          <NamedLink
            className={classNames(css.menuLink, currentPageClass('FavoriteListingsPage'))}
            name="FavoriteListingsPage"
          >
            <span className={css.menuItemBorder} />
            <FormattedMessage id="HeroDrop.favorites.link" />
          </NamedLink>
        </MenuItem>
        {showManageListingsLink ? (
          <MenuItem key="ManageListingsPage">
            <NamedLink
              className={classNames(css.menuLink, currentPageClass('ManageListingsPage'))}
              name="ManageListingsPage"
            >
              <span className={css.menuItemBorder} />
              <FormattedMessage id="TopbarDesktop.yourListingsLink" />
            </NamedLink>
          </MenuItem>
        ) : null}
        {/* CapeSwap: the way back to Shop set up after its banner is gone */}
        {showShopSetupLink ? (
          <MenuItem key="CapeSwapShopSetupPage">
            <NamedLink
              className={classNames(css.menuLink, currentPageClass('CapeSwapShopSetupPage'))}
              name="CapeSwapShopSetupPage"
            >
              <span className={css.menuItemBorder} />
              <FormattedMessage id="HeroDrop.shopSetup.menuLink" />
            </NamedLink>
          </MenuItem>
        ) : null}
        {/* HeroDrop Premium: the membership page, only while Premium is switched on */}
        {isPremiumOn() ? (
          <MenuItem key="PremiumPage">
            <NamedLink
              className={classNames(css.menuLink, currentPageClass('PremiumPage'))}
              name="PremiumPage"
            >
              <span className={css.menuItemBorder} />
              <FormattedMessage id="HeroDrop.premium.link" />
            </NamedLink>
          </MenuItem>
        ) : null}
        <MenuItem key="ProfileSettingsPage">
          <NamedLink
            className={classNames(css.menuLink, currentPageClass('ProfileSettingsPage'))}
            name="ProfileSettingsPage"
          >
            <span className={css.menuItemBorder} />
            <FormattedMessage id="TopbarDesktop.profileSettingsLink" />
          </NamedLink>
        </MenuItem>
        <MenuItem key="AccountSettingsPage">
          <NamedLink
            className={classNames(css.menuLink, currentPageClass('AccountSettingsPage'))}
            name="AccountSettingsPage"
          >
            <span className={css.menuItemBorder} />
            <FormattedMessage id="TopbarDesktop.accountSettingsLink" />
          </NamedLink>
        </MenuItem>
        <MenuItem key="logout">
          <InlineTextButton rootClassName={css.logoutButton} onClick={onLogout}>
            <span className={css.menuItemBorder} />
            <FormattedMessage id="TopbarDesktop.logout" />
          </InlineTextButton>
        </MenuItem>
      </MenuContent>
    </Menu>
  );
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
