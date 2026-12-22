/**
 * CapeSwap sell links (Rival Radar, finding 10): where "Start selling" and "Sell" go.
 *
 *   - A signed-in member goes to the sell form, /l/new.
 *   - A visitor goes to the public Sell page, /sell. The sell form needs an account, so a link
 *     to it answered a visitor (and every search engine) with a 401.
 *   - A visitor who is on the Sell page already goes to sign up, and from there on to the sell
 *     form. So the Sell page never links to itself.
 *
 * Every sell link on the site uses this: the SellLink component (components/SellLink) or, for a
 * plain address, the hook below. The sell form keeps its own sign-in rule (routeConfiguration.js).
 */
import { useSelector } from 'react-redux';
import { useLocation } from 'react-router-dom';

import { useMounted } from './capeswapSafety';

// The names of the pages in routing/routeConfiguration.js
export const SELL_FORM_ROUTE = 'NewListingPage';
export const SELL_PAGE_ROUTE = 'SellPage';
const SIGNUP_ROUTE = 'SignupPage';

export const IMPORT_ROUTE = 'CapeSwapEbayImportPage';

export const SELL_FORM_PATH = '/l/new';
export const SELL_PAGE_PATH = '/sell';
export const IMPORT_PATH = '/import-listings';

const pathOnly = path =>
  typeof path === 'string' ? path.split(/[?#]/)[0].replace(/(.)\/+$/, '$1') : null;

/**
 * Is this address the sell form?
 *
 * @param {string?} path an address on this site, for example "/l/new"
 * @returns {boolean}
 */
export const isSellFormPath = path => pathOnly(path) === SELL_FORM_PATH;

/**
 * Did this person sign up to start listing: from the sell form's link or the eBay import's? They
 * go straight on to it after signing up.
 *
 * @param {string?} path the page to come back to after signing up
 * @returns {boolean}
 */
export const isListingStartPath = path => isSellFormPath(path) || pathOnly(path) === IMPORT_PATH;

/**
 * Where a sell link goes, as the "name" and "to" of a NamedLink.
 *
 * @param {Object} params
 * @param {boolean} params.isAuthenticated is the visitor signed in
 * @param {string?} params.pathname the page the link is on
 * @returns {{ name: string, to: Object }}
 */
export const sellLinkProps = ({ isAuthenticated, pathname }) =>
  isAuthenticated
    ? { name: SELL_FORM_ROUTE, to: {} }
    : pathOnly(pathname) === SELL_PAGE_PATH
    ? { name: SIGNUP_ROUTE, to: { state: { from: SELL_FORM_PATH } } }
    : { name: SELL_PAGE_ROUTE, to: {} };

/**
 * Where a link to the eBay import tool goes. The tool needs an account.
 *
 * @param {Object} params
 * @param {boolean} params.isAuthenticated is the visitor signed in
 * @returns {{ name: string, to: Object }}
 */
export const importLinkProps = ({ isAuthenticated }) =>
  isAuthenticated
    ? { name: IMPORT_ROUTE, to: {} }
    : { name: SIGNUP_ROUTE, to: { state: { from: IMPORT_PATH } } };

// Is the visitor signed in? The server draws every page signed out, so a member's own link waits
// until the page runs in the browser. (React never repairs a link when only its address differs
// from the server's.)
const useIsSignedIn = () => {
  const mounted = useMounted();
  const isAuthenticated = useSelector(state => !!state?.auth?.isAuthenticated);
  return mounted && isAuthenticated;
};

/**
 * React hook: where a sell link on this page goes for this visitor.
 *
 * @returns {{ name: string, to: Object }}
 */
export const useSellLink = () => {
  const isAuthenticated = useIsSignedIn();
  const location = useLocation();
  return sellLinkProps({ isAuthenticated, pathname: location?.pathname });
};

/**
 * React hook: where a link to the eBay import tool goes for this visitor.
 *
 * @returns {{ name: string, to: Object }}
 */
export const useImportListingsLink = () => importLinkProps({ isAuthenticated: useIsSignedIn() });
