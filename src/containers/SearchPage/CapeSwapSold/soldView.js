import { useLocation } from 'react-router-dom';

import { createResourceLocatorString } from '../../../util/routes';
import { useFamilyMode } from '../../../util/capeswapFamilyMode';
import { usePriceCheckOn } from '../../../util/capeswapPriceCheck';
import { getSearchPageResourceLocatorStringParams } from '../SearchPage.shared';
import { isSoldChosen } from './soldParam';

/**
 * CapeSwap Price Check (Build 5, PRICE_CHECK): the "Sold" switch on the search page, the part
 * the page and its pieces share.
 *
 * The switch is offered only while the build is on. It is not offered while the visitor has
 * Family Mode on: a sold record doesn't carry what Family Mode checks (whether the item was
 * marked mature), so sold items can't be filtered for it. Then "sold=1" in the address is
 * ignored and the items for sale show as usual.
 */

/**
 * Hook: can this visitor use the "Sold" switch right now?
 *
 * @returns {boolean}
 */
export const useSoldOffered = () => {
  const isOn = usePriceCheckOn();
  const familyMode = useFamilyMode();
  return isOn && !familyMode;
};

/**
 * Hook: does the page show sold items now, in place of the items for sale?
 *
 * @returns {boolean}
 */
export const useSoldView = () => {
  const offered = useSoldOffered();
  const location = useLocation();
  return offered && isSoldChosen(location?.search);
};

/**
 * The address of this search page with other values after the "?".
 *
 * @param {Array} routeConfiguration
 * @param {Object} location the page's location now
 * @param {Object} params the values for the new address
 * @returns {string} e.g. "/s?keywords=lego&sold=1"
 */
export const soldAddressOf = (routeConfiguration, location, params) => {
  const { routeName, pathParams } = getSearchPageResourceLocatorStringParams(
    routeConfiguration,
    location
  );
  return createResourceLocatorString(routeName, routeConfiguration, pathParams, params);
};
