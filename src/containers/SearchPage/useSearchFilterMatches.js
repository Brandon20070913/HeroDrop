import { useMemo } from 'react';

import { useOffersOn } from '../../util/capeswapOffers';
import { cleanSearchFilterParams, fitsSearchFilters } from '../../util/capeswapSearchFilters';
import { parse } from '../../util/urlHelpers';

/**
 * CapeSwap search filters (RR-12): the results that fit the grade range, the maker and
 * "Accepts offers" in the page's address. With the search schemas set in Sharetribe every
 * result fits already and nothing changes; without them Sharetribe ignores these filters.
 *
 * It depends on the address only, so the server and the browser draw the same first page.
 *
 * @param {Array<Object>} listings the results
 * @param {Object} props the page's props (location)
 * @returns {Array<Object>}
 */
export const useSearchFilterMatches = (listings, props) => {
  const offersOn = useOffersOn();
  const search = props?.location?.search;
  return useMemo(() => {
    const params = cleanSearchFilterParams(parse(search || ''), { offersOn });
    const fitting = listings.filter(listing => fitsSearchFilters(listing, params));
    return fitting.length === listings.length ? listings : fitting;
  }, [listings, offersOn, search]);
};
