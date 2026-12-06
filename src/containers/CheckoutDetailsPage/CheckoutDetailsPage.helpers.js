// HeroDrop: helpers for the "Your details" step of checkout.
import { matchPathname, pathByRouteName } from '../../util/routes';
import { createSlug } from '../../util/urlHelpers';
import { resolveLatestProcessName } from '../../transactions/transaction';

// The key the item page uses to keep the checkout data in the browser tab
export const CHECKOUT_STORAGE_KEY = 'CheckoutPage';

/**
 * Is this the address of a checkout page? Only such an address is ever followed after the
 * visitor has signed up or logged in, so the page cannot be used to send anyone elsewhere.
 *
 * @param {string?} path an address on this site, e.g. "/l/red-cape/1234.../checkout"
 * @param {Array<Object>} routes the route configuration
 * @returns {boolean}
 */
export const isCheckoutPath = (path, routes) => {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//')) {
    return false;
  }
  const [pathname] = path.split(/[?#]/);
  const matches = matchPathname(pathname, routes);
  return matches.length === 1 && matches[0].route?.name === 'CheckoutPage';
};

/**
 * Where the visitor goes after this step: the checkout of the item they clicked "Buy now" on.
 * The item kept for checkout wins. Without it, the checkout address the visitor came from is
 * used, if it is one.
 *
 * @param {Object} options
 * @param {Object?} options.listing the item kept for checkout
 * @param {string?} options.from the address the visitor came from
 * @param {Array<Object>} options.routes the route configuration
 * @returns {string|null} the checkout address, or null when there is nothing to check out
 */
export const getCheckoutPath = ({ listing, from, routes }) => {
  const id = listing?.id?.uuid;
  if (id) {
    const slug = createSlug(listing.attributes?.title || '');
    return pathByRouteName('CheckoutPage', routes, { id, slug });
  }
  return isCheckoutPath(from, routes) ? from : null;
};

/**
 * The item page of the checkout address the visitor came from, if it is one.
 *
 * @param {string?} from the address the visitor came from
 * @param {Array<Object>} routes the route configuration
 * @returns {string|null} e.g. "/l/red-cape/1234...", or null
 */
export const getItemPathFrom = (from, routes) =>
  isCheckoutPath(from, routes) ? from.split(/[?#]/)[0].replace(/\/checkout$/, '') : null;

/**
 * The user type a new account made at checkout gets: the only one there is, or the first one
 * that can buy.
 *
 * @param {Array<Object>} userTypes the user types set in Console
 * @returns {string|null}
 */
export const getBuyerUserType = userTypes => {
  if (!Array.isArray(userTypes) || userTypes.length === 0) {
    return null;
  }
  if (userTypes.length === 1) {
    return userTypes[0].userType || null;
  }
  const buyer = userTypes.find(t => t?.roles?.customer !== false);
  return buyer?.userType || userTypes[0].userType || null;
};

/**
 * The name of the order process the item is sold with, as the checkout page reads it.
 *
 * @param {Object?} listing the item
 * @returns {string|null}
 */
export const getProcessNameOf = listing => {
  const alias = listing?.attributes?.publicData?.transactionProcessAlias;
  return alias ? resolveLatestProcessName(`${alias}`.split('/')[0]) : null;
};
