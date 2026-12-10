import { useMemo } from 'react';

import { useFeature22 } from '../../util/capeswapFeatures22';
import { FACT_TAGS_PARAM, matchesFactTags, wantedFactTags } from '../../util/capeswapFactTags';
import { parse } from '../../util/urlHelpers';

import { isFactTagsSearchRefused } from './SearchPage.duck';

/**
 * CapeSwap Collector fact tags (22 features, 21) on the search page: while Sharetribe can't
 * filter on the tags (its search schema isn't set yet), the page keeps only the listings that
 * match the "Collector facts" filter itself. The count and the pages then still show what
 * Sharetribe found, so the schema is worth setting (see the batch notes).
 *
 * @param {Array<Object>} listings the results
 * @param {Object} props the page's props (location)
 * @returns {Array<Object>}
 */
export const useFactTagsSearch = (listings, props) => {
  const isOn = useFeature22('factTags');
  const search = props?.location?.search;
  const wanted = useMemo(() => wantedFactTags(parse(search || '')[FACT_TAGS_PARAM]).join(','), [
    search,
  ]);
  // Read at every draw: it is set while a search runs, and new results draw the page again
  const refused = isFactTagsSearchRefused();
  return useMemo(
    () =>
      isOn && refused && wanted
        ? listings.filter(listing => matchesFactTags(listing, wanted.split(',')))
        : listings,
    [listings, isOn, refused, wanted]
  );
};
