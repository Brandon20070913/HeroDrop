import React, { createContext, useContext, useMemo } from 'react';

import settings from '../../../config/configSearchFilters';
import { filterCountGroups, useFilterCounts } from '../../../util/capeswapFilterCounts';

const FilterCountsContext = createContext(null);

const NO_GROUPS = [];

/**
 * CapeSwap search filters (RR-12): finds the item counts of the filters inside it.
 *
 * @component
 * @param {Object} props
 * @param {boolean} props.isOn false while the results are loading, or when they are not the
 *   plain search (sold items, Family Mode): no numbers then
 * @param {Object?} props.countQuery the search as Sharetribe got it (state.SearchPage)
 * @param {Object} props.urlQueryParams the filters in the page's address
 * @param {Array<Object>} props.filterConfigs the filters the page offers
 * @param {Array<Object>} props.listingCategories the category tree
 * @param {Function} props.keptParams (params) => the ones the page would keep
 * @param {React.ReactNode} props.children
 * @returns {JSX.Element}
 */
const FilterCounts = props => {
  const {
    isOn,
    countQuery,
    urlQueryParams,
    filterConfigs,
    listingCategories,
    keptParams,
    children,
  } = props;

  const filters = (filterConfigs || [])
    .map(({ key, schemaType, enumOptions }) =>
      schemaType === 'category'
        ? { key: `${key}1`, options: (listingCategories || []).map(c => c.id) }
        : { key, options: (enumOptions || []).map(o => `${o.option}`) }
    )
    .filter(({ key, options }) => settings.counts.keys.includes(key) && options.length > 0);
  const groups = isOn
    ? filterCountGroups({ countQuery, urlQueryParams, filters, keptParams })
    : NO_GROUPS;
  const counts = useFilterCounts(groups);

  const value = useMemo(() => counts, [counts]);
  return <FilterCountsContext.Provider value={value}>{children}</FilterCountsContext.Provider>;
};

/**
 * Hook: how many items each option of a filter finds: { marvel: 3 }. undefined while that isn't
 * known.
 *
 * @param {string} key the filter's public data key
 * @returns {Object|undefined}
 */
export const useOptionCounts = key => useContext(FilterCountsContext)?.[key];

export default FilterCounts;
