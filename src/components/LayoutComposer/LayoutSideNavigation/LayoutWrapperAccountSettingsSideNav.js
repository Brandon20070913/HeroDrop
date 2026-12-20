/**
 * This is a wrapper component for different Layouts.
 * Navigational 'aside' content should be added to this wrapper.
 */
import React, { useEffect, useState } from 'react';

import { FormattedMessage } from '../../../util/reactIntl';
import { useCapeSwapLabels } from '../../../util/capeswapLabels';
import { useBuying } from '../../../util/capeswapBuying';
import { isPremiumOn } from '../../../util/heroDropPremium';
import { isGoldOn } from '../../../util/heroDropGold';

import { TabNav } from '../../../components';

import { createGlobalState } from './hookGlobalState';

import css from './LayoutSideNavigation.module.css';

const MAX_HORIZONTAL_NAV_SCREEN_WIDTH = 1023;

// Add global state for tab scrolling effect
const initialScrollState = { scrollLeft: 0 };
const { useGlobalState } = createGlobalState(initialScrollState);

// Horizontal scroll animation using element.scrollTo()
const scrollToTab = (currentPage, scrollLeft, setScrollLeft) => {
  const el = document.querySelector(`#${currentPage}Tab`);

  if (el) {
    // el.scrollIntoView doesn't work with Safari and it considers vertical positioning too.
    // This scroll behaviour affects horizontal scrolling only
    // and it expects that the immediate parent element is scrollable.
    const parent = el.parentElement;
    const parentRect = parent.getBoundingClientRect();
    const maxScrollDistance = parent.scrollWidth - parentRect.width;

    const hasParentScrolled = parent.scrollLeft > 0;
    const scrollPositionCurrent = hasParentScrolled ? parent.scrollLeft : scrollLeft;

    const tabRect = el.getBoundingClientRect();
    const diffLeftBetweenTabAndParent = tabRect.left - parentRect.left;
    const tabScrollPosition = parent.scrollLeft + diffLeftBetweenTabAndParent;

    const scrollPositionNew =
      tabScrollPosition > maxScrollDistance
        ? maxScrollDistance
        : parent.scrollLeft + diffLeftBetweenTabAndParent;

    const needsSmoothScroll = scrollPositionCurrent !== scrollPositionNew;

    if (parent.scrollTo && (!hasParentScrolled || (hasParentScrolled && needsSmoothScroll))) {
      // Ensure that smooth scroll animation uses old position as starting point after navigation.
      parent.scrollTo({ left: scrollPositionCurrent });
      // Scroll to new position
      parent.scrollTo({ left: scrollPositionNew, behavior: 'smooth' });
    }
    // Always keep track of new position (even if smooth scrolling is not applied)
    setScrollLeft(scrollPositionNew);
  }
};

/**
 * Side nav with navigation to different account settings.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.accountSettingsNavProps
 * @param {string?} props.accountSettingsNavProps.currentPage
 * @param {boolean?} props.accountSettingsNavProps.showPaymentMethods
 * @param {boolean?} props.accountSettingsNavProps.showPayoutDetails
 * @returns {JSX.Element} Side nav with navigation to different account settings
 */
const LayoutWrapperAccountSettingsSideNav = props => {
  const [mounted, setMounted] = useState(false);
  const [scrollLeft, setScrollLeft] = useGlobalState('scrollLeft');
  const { accountSettingsNavProps, ariaLabel } = props;
  // CapeSwap labels, Build 2: "Ship from" while CapeSwap labels are on
  const labelsOn = useCapeSwapLabels();
  // CapeSwap alerts, Build 7: "Alerts" while ALERTS is on
  const alertsOn = useBuying('alerts');
  // CapeSwap Follow a seller: "Following" while FOLLOW_SELLERS is on
  const followsOn = useBuying('followSellers');
  // Pre-launch fix 4: "Addresses" while faster checkout (CHECKOUT_FAST) is on: it has the
  // address book
  const addressesOn = useBuying('checkoutFast');
  // CapeSwap Premium and Gold: "Membership" while either is switched on (a build setting, so
  // the server and the browser agree)
  const membershipOn = isPremiumOn() || isGoldOn();

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (mounted) {
      const { currentPage } = accountSettingsNavProps;
      const hasMatchMedia = typeof window !== 'undefined' && window?.matchMedia;
      const hasHorizontalTabLayout = hasMatchMedia
        ? window.matchMedia(`(max-width: ${MAX_HORIZONTAL_NAV_SCREEN_WIDTH}px)`)?.matches
        : true;

      // Check if scrollToTab call is needed (tab is not visible on mobile)
      if (hasHorizontalTabLayout) {
        scrollToTab(currentPage, scrollLeft, setScrollLeft);
      }
    }
  }, [mounted]);

  const { currentPage, showPaymentMethods, showPayoutDetails } = accountSettingsNavProps;
  const payoutDetailsMaybe = showPayoutDetails
    ? [
        {
          text: <FormattedMessage id="LayoutWrapperAccountSettingsSideNav.paymentsTabTitle" />,
          selected: currentPage === 'StripePayoutPage',
          id: 'StripePayoutPageTab',
          linkProps: {
            name: 'StripePayoutPage',
          },
        },
      ]
    : [];

  const paymentMethodsMaybe = showPaymentMethods
    ? [
        {
          text: (
            <FormattedMessage id="LayoutWrapperAccountSettingsSideNav.paymentMethodsTabTitle" />
          ),
          selected: currentPage === 'PaymentMethodsPage',
          id: 'PaymentMethodsPageTab',
          linkProps: {
            name: 'PaymentMethodsPage',
          },
        },
      ]
    : [];

  const tabs = [
    {
      text: <FormattedMessage id="LayoutWrapperAccountSettingsSideNav.contactDetailsTabTitle" />,
      selected: currentPage === 'ContactDetailsPage',
      id: 'ContactDetailsPageTab',
      linkProps: {
        name: 'ContactDetailsPage',
      },
    },
    {
      text: <FormattedMessage id="LayoutWrapperAccountSettingsSideNav.passwordTabTitle" />,
      selected: currentPage === 'PasswordChangePage',
      id: 'PasswordChangePageTab',
      linkProps: {
        name: 'PasswordChangePage',
      },
    },
    ...payoutDetailsMaybe,
    ...paymentMethodsMaybe,
    ...(addressesOn
      ? [
          {
            text: <FormattedMessage id="HeroDrop.addresses.navTab" />,
            selected: currentPage === 'CapeSwapAddressesPage',
            id: 'CapeSwapAddressesPageTab',
            linkProps: {
              name: 'CapeSwapAddressesPage',
            },
          },
        ]
      : []),
    ...(labelsOn
      ? [
          {
            text: <FormattedMessage id="LayoutWrapperAccountSettingsSideNav.shipFromTabTitle" />,
            selected: currentPage === 'ShipFromPage',
            id: 'ShipFromPageTab',
            linkProps: {
              name: 'ShipFromPage',
            },
          },
        ]
      : []),
    ...(alertsOn
      ? [
          {
            text: <FormattedMessage id="HeroDrop.alerts.navTab" />,
            selected: currentPage === 'CapeSwapAlertsPage',
            id: 'CapeSwapAlertsPageTab',
            linkProps: {
              name: 'CapeSwapAlertsPage',
            },
          },
        ]
      : []),
    ...(followsOn
      ? [
          {
            text: <FormattedMessage id="HeroDrop.follow.navTab" />,
            selected: currentPage === 'CapeSwapFollowingPage',
            id: 'CapeSwapFollowingPageTab',
            linkProps: {
              name: 'CapeSwapFollowingPage',
            },
          },
        ]
      : []),
    ...(membershipOn
      ? [
          {
            text: <FormattedMessage id="LayoutWrapperAccountSettingsSideNav.membershipTabTitle" />,
            selected: currentPage === 'MembershipPage',
            id: 'MembershipPageTab',
            linkProps: {
              name: 'MembershipPage',
            },
          },
        ]
      : []),
    {
      text: <FormattedMessage id="LayoutWrapperAccountSettingsSideNav.manageAccountTabTitle" />,
      selected: currentPage === 'ManageAccountPage',
      id: 'ManageAccountPageTab',
      linkProps: {
        name: 'ManageAccountPage',
      },
    },
  ];

  return (
    <TabNav rootClassName={css.tabs} tabRootClassName={css.tab} tabs={tabs} ariaLabel={ariaLabel} />
  );
};

export default LayoutWrapperAccountSettingsSideNav;
