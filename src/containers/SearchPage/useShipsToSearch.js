import { useEffect, useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import { useFeature22 } from '../../util/capeswapFeatures22';
import { isHiddenForCountry } from '../../util/capeswapShipsTo';

import { loadData, shipsToSearchKeyOf, shipsToSearchKeyUsed } from './SearchPage.duck';

/**
 * CapeSwap Ships to my country (22 features, 12) on the search page.
 *
 * - The results (and the map) leave out what doesn't ship to the visitor's country.
 * - The visitor's country is only known once the page runs in the browser, and it can be
 *   changed ("Change country"). When the country the last search asked for is not the
 *   visitor's any more, the search runs again, so the count and the pages are right.
 *
 * @param {Array<Object>} listings the results
 * @param {Object} props the page's props (params, location)
 * @returns {Array<Object>} the results that ship to the visitor
 */
export const useShipsToSearch = (listings, props) => {
  const dispatch = useDispatch();
  const config = useConfiguration();
  const isOn = useFeature22('shipsTo');
  const country = useSelector(state => state?.capeswapFeatures22?.buyerCountry?.country || null);
  const ownUserId = useSelector(state => state?.user?.currentUser?.id?.uuid || null);
  const wantedKey = useSelector(state => shipsToSearchKeyOf(state));
  const { params, location } = props;
  const search = location?.search;

  useEffect(() => {
    const usedKey = shipsToSearchKeyUsed();
    // usedKey is null until a search ran in this browser (the server made the first one)
    if (isOn && wantedKey !== (usedKey || '')) {
      dispatch(loadData(params, search, config));
    }
    // Only when the country's choices change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedKey, isOn]);

  return useMemo(
    () =>
      isOn && country
        ? listings.filter(listing => !isHiddenForCountry(listing, country, ownUserId))
        : listings,
    [listings, isOn, country, ownUserId]
  );
};
