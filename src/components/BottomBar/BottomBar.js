import React from 'react';
import classNames from 'classnames';
import { Link, useHistory, useLocation } from 'react-router-dom';

import { useRouteConfiguration } from '../../context/routeConfigurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { pathByRouteName } from '../../util/routes';
import { parse, stringify } from '../../util/urlHelpers';
import { openPopupStep } from '../../util/capeswapModalHistory';
import { useSellLink } from '../../util/capeswapSellLink';

import css from './BottomBar.module.css';

// The pages that show the bar on phones: browsing pages only. It never shows on an item page,
// the cart, checkout, a conversation, the sell form or the account pages, so it cannot cover a
// Buy button, a pay button or a form's own bottom buttons.
export const BOTTOM_BAR_PAGES = [
  'LandingPage',
  'SearchPage',
  'SearchPageWithListingType',
  'CMSPage',
  'ProfilePage',
  'ProfilePageVariant',
  'FavoriteListingsPage',
  'WhyCapeSwapPage',
  'GrandOpeningTermsPage',
  'CustomerServicePage',
  'TranslatePage',
  'PremiumPage',
];

/**
 * @param {string?} routeName the name of the page's route
 * @returns {boolean} true when the page shows the bar on phones
 */
export const showsBottomBar = routeName => BOTTOM_BAR_PAGES.includes(routeName);

// The tabs, in order, with the page each one opens and the pages where it is the current one
const TABS = [
  { id: 'home', to: 'LandingPage', current: ['LandingPage'] },
  { id: 'search', to: 'SearchPage', current: ['SearchPage', 'SearchPageWithListingType'] },
  // Where Sell goes depends on who taps it (util/capeswapSellLink.js)
  { id: 'sell', sells: true, current: [] },
  { id: 'hearts', to: 'FavoriteListingsPage', current: ['FavoriteListingsPage'] },
  // User friction X4: Account opens the phone menu (the top bar's ☰), with Messages, the
  // settings and Sign out, or Sign up and Log in for a visitor. It used to open Contact
  // details, with no orders and no way to sign out.
  { id: 'account', opensMenu: true, current: [] },
];

// The phone menu's address part, the same one the top bar's ☰ button adds
const MENU_PARAM = 'mobilemenu';

// Line icons, drawn here so no icon package is needed
const ICONS = {
  home: <path d="M4 11.5 12 4l8 7.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </>
  ),
  sell: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 8v8M8 12h8" />
    </>
  ),
  hearts: (
    <path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.6 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" />
  ),
  account: (
    <>
      <circle cx="12" cy="8.5" r="3.8" />
      <path d="M4.5 20.5c1-4 4-6 7.5-6s6.5 2 7.5 6" />
    </>
  ),
};

/**
 * CapeSwap: the slim bar at the bottom of the screen on phones (fix #11 of the "50 fixes" job),
 * with Home, Search, Sell, Hearts and Account. Only below 768px wide, and only on the pages in
 * BOTTOM_BAR_PAGES (Page.js decides). The page gets room under its content, so the bar never
 * hides the footer.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className more style rules
 * @param {string?} props.routeName the name of the page's route, to mark the current tab
 * @returns {JSX.Element} the bar
 */
const BottomBar = props => {
  const { className, routeName } = props;
  const intl = useIntl();
  const routeConfiguration = useRouteConfiguration();
  const history = useHistory();
  const location = useLocation();
  const sellLink = useSellLink();

  // Opens the phone menu on top of this page, keeping the page's own address parts (a search's
  // filters, say), the same way the top bar's ☰ button does
  const openMenu = () => {
    const { pathname, search } = location;
    const url = `${pathname}?${stringify({ [MENU_PARAM]: 'open', ...parse(search) })}`;
    openPopupStep(history, location, url, MENU_PARAM);
  };

  // A tab whose page is not in the route list (a cut-down list in a test, say) is left out
  // instead of breaking the whole page.
  const tabs = TABS.map(tab => {
    if (tab.opensMenu) {
      return tab;
    }
    try {
      if (tab.sells) {
        const pathname = pathByRouteName(sellLink.name, routeConfiguration);
        return { ...tab, path: { pathname, ...sellLink.to } };
      }
      return { ...tab, path: pathByRouteName(tab.to, routeConfiguration) };
    } catch (e) {
      return null;
    }
  }).filter(Boolean);
  if (tabs.length === 0) {
    return null;
  }
  return (
    <nav
      className={classNames(css.root, className)}
      aria-label={intl.formatMessage({ id: 'HeroDrop.bottomBar.label' })}
    >
      <ul className={css.tabs}>
        {tabs.map(tab => {
          const isCurrent = tab.current.includes(routeName);
          const content = (
            <>
              <svg
                className={css.icon}
                width="24"
                height="24"
                viewBox="0 0 24 24"
                aria-hidden="true"
                focusable="false"
              >
                {ICONS[tab.id]}
              </svg>
              <span className={css.text}>
                <FormattedMessage id={`HeroDrop.bottomBar.${tab.id}`} />
              </span>
            </>
          );
          return (
            <li key={tab.id} className={css.tab}>
              {tab.opensMenu ? (
                <button
                  type="button"
                  className={classNames(css.link, css.menuButton)}
                  aria-haspopup="dialog"
                  onClick={openMenu}
                >
                  {content}
                </button>
              ) : (
                <Link
                  to={tab.path}
                  className={classNames(css.link, { [css.current]: isCurrent })}
                  aria-current={isCurrent ? 'page' : undefined}
                >
                  {content}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
};

export default BottomBar;
