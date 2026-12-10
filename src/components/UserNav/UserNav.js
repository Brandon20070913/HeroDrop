import React from 'react';
import { useSelector } from 'react-redux';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useFeature22 } from '../../util/capeswapFeatures22';
import { creatorNumbersOf } from '../../util/capeswapDeals';
import classNames from 'classnames';
import { ACCOUNT_SETTINGS_PAGES } from '../../routing/routeConfiguration';
import { LinkTabNavHorizontal } from '../../components';

import css from './UserNav.module.css';

/**
 * A component that renders a navigation bar for a user-specific pages.
 *
 * @component
 * @param {Object} props
 * @param {string} [props.className] - Custom class that extends the default class for the root element
 * @param {string} [props.rootClassName] - Custom class that overrides the default class for the root element
 * @param {string} props.currentPage - The current page (e.g. 'ManageListingsPage')
 * @returns {JSX.Element} User navigation component
 */
const UserNav = props => {
  const { className, rootClassName, currentPage, showManageListingsLink } = props;
  const intl = useIntl();
  const classes = classNames(rootClassName || css.root, className);
  const invitesOn = useFeature22('sellerInvites');
  const shopSalesOn = useFeature22('shopSales');
  const bundlesOn = useFeature22('bundles');
  const creatorCodesOn = useFeature22('creatorCodes');
  // The signed-in member is known only in the browser, after the page has loaded
  const isCreator = useSelector(
    state => creatorNumbersOf(state.user?.currentUser).codes.length > 0
  );

  const manageListingsTabMaybe = showManageListingsLink
    ? [
        {
          text: <FormattedMessage id="UserNav.yourListings" />,
          selected: currentPage === 'ManageListingsPage',
          linkProps: {
            name: 'ManageListingsPage',
          },
        },
      ]
    : [];

  // CapeSwap Shop tools (22 features, Batch 3): shown while one of its parts is switched on
  const shopToolsTabMaybe =
    invitesOn || shopSalesOn || bundlesOn
      ? [
          {
            text: <FormattedMessage id="HeroDrop.shopTools.tab" />,
            selected: currentPage === 'CapeSwapShopToolsPage',
            linkProps: {
              name: 'CapeSwapShopToolsPage',
            },
          },
        ]
      : [];

  // CapeSwap Creator codes (22 features, 28): only for a member who has a creator code
  const creatorTabMaybe =
    creatorCodesOn && isCreator
      ? [
          {
            text: <FormattedMessage id="HeroDrop.creator.tab" />,
            selected: currentPage === 'CapeSwapCreatorPage',
            linkProps: {
              name: 'CapeSwapCreatorPage',
            },
          },
        ]
      : [];

  const tabs = [
    // HeroDrop: the listings saved with the heart
    {
      text: <FormattedMessage id="HeroDrop.favorites.link" />,
      selected: currentPage === 'FavoriteListingsPage',
      disabled: false,
      linkProps: {
        name: 'FavoriteListingsPage',
      },
    },
    ...manageListingsTabMaybe,
    ...shopToolsTabMaybe,
    ...creatorTabMaybe,
    {
      text: <FormattedMessage id="UserNav.profileSettings" />,
      selected: currentPage === 'ProfileSettingsPage',
      disabled: false,
      linkProps: {
        name: 'ProfileSettingsPage',
      },
    },
    {
      text: <FormattedMessage id="UserNav.accountSettings" />,
      selected: ACCOUNT_SETTINGS_PAGES.includes(currentPage),
      disabled: false,
      linkProps: {
        name: 'ContactDetailsPage',
      },
    },
  ];

  return (
    <LinkTabNavHorizontal
      className={classes}
      tabRootClassName={css.tab}
      tabs={tabs}
      skin="dark"
      ariaLabel={intl.formatMessage({ id: 'UserNav.screenreader.userNav' })}
    />
  );
};

export default UserNav;
