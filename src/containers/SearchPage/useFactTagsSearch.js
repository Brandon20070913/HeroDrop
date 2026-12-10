import { useMemo } from 'react';

import { useFeature22 } from '../../util/capeswapFeatures22';
import { FACT_TAGS_PARAM, matchesFactTags, wantedFactTags } from '../../util/capeswapFactTags';
import { parse } from '../../util/urlHelpers';

/**
 * The listings that match the "Collector facts" filter in a search address
 * ("?pub_factTags=has_any:key-issue,chase"). Without the filter, all of them.
 *
 * @param {Array<Object>} listings the results
 * @param {string?} search the address's query string
 * @returns {Array<Object>}
 */
export const factTagMatches = (listings, search) => {
  const wanted = wantedFactTags(parse(search || '')[FACT_TAGS_PARAM]);
  return wanted.length > 0
    ? listings.filter(listing => matchesFactTags(listing, wanted))
    : listings;
};

/**
 * CapeSwap Collector fact tags (22 features, 21) on the search page: the page keeps only the
 * listings that match the "Collector facts" filter itself. While Sharetribe can't filter on
 * the tags (its search schema isn't set yet) this is what does the filtering; the count and
 * the pages then still show what Sharetribe found, so the schema is worth setting (see the
 * batch notes). Once Sharetribe filters, every result matches already and nothing changes.
 *
 * It depends on the address only, never on what a search answered, so the server and the
 * browser draw the same first page.
 *
 * @param {Array<Object>} listings the results
 * @param {Object} props the page's props (location)
 * @returns {Array<Object>}
 */
export const useFactTagsSearch = (listings, props) => {
  const isOn = useFeature22('factTags');
  const search = props?.location?.search;
  return useMemo(() => (isOn ? factTagMatches(listings, search) : listings), [
    listings,
    isOn,
    search,
  ]);
};
