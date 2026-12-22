import { constructQueryParamName } from '../../../util/search';
import { formatCurrencyMajorUnit } from '../../../util/currency';

/**
 * User friction #5: the names of the filters picked on a search, for the line under the phone's
 * "Filters" button: ["LEGO sets", "Marvel", "$0–$25"]. Only filters the page offers are named, so
 * the line never shows a code. The search words are left out: the search box shows them.
 */

const valuesOf = value =>
  typeof value === 'string'
    ? value
        .replace(/^has_(any|all):/, '')
        .split(',')
        .map(v => v.trim())
        .filter(v => v !== '')
    : [];

// The category names along the picked path: "Trading cards", "Raw singles"
const categoryNames = (filterConfig, urlQueryParams, categories) => {
  const names = [];
  let level = categories || [];
  for (const param of filterConfig.nestedParams || []) {
    const id = urlQueryParams[constructQueryParamName(param, filterConfig.scope)];
    const category = id ? level.find(c => c.id === id) : null;
    if (!category) {
      break;
    }
    names.push(category.name);
    level = category.subcategories || [];
  }
  // The deepest one says it all: "Raw singles" rather than "Trading cards, Raw singles"
  return names.length > 0 ? [names[names.length - 1]] : [];
};

const rangeOf = value => {
  const [min, max] = typeof value === 'string' ? value.split(',').map(v => v.trim()) : [];
  return { min: min === '' ? null : min, max: max === '' ? null : max };
};

/**
 * @param {Object} params
 * @param {Object} params.urlQueryParams the search's filters, as in the page address
 * @param {Array<Object>} params.filterConfigs the filters the page offers
 * @param {Array<Object>?} params.listingCategories the category tree
 * @param {string} params.marketplaceCurrency
 * @param {Object} params.intl
 * @returns {Array<string>}
 */
export const getPickedFilters = ({
  urlQueryParams = {},
  filterConfigs = [],
  listingCategories,
  marketplaceCurrency,
  intl,
}) =>
  filterConfigs.flatMap(filterConfig => {
    const { key, scope, schemaType, enumOptions = [] } = filterConfig || {};
    if (!key) {
      return [];
    }
    if (schemaType === 'category') {
      return categoryNames(filterConfig, urlQueryParams, listingCategories);
    }
    if (schemaType === 'price') {
      const { min, max } = rangeOf(urlQueryParams[key]);
      if (min == null && max == null) {
        return [];
      }
      const money = v => formatCurrencyMajorUnit(intl, marketplaceCurrency, v);
      return [`${money(min ?? 0)}–${max == null ? '' : money(max)}`];
    }
    // CapeSwap search filters (RR-12): "Grade 9.6–9.8" and "Accepts offers"
    if (filterConfig.filterConfig?.chipOf) {
      const name = filterConfig.filterConfig.chipOf(
        urlQueryParams[constructQueryParamName(key, scope)]
      );
      return name ? [name] : [];
    }
    if (schemaType === 'long') {
      const { min, max } = rangeOf(urlQueryParams[constructQueryParamName(key, scope)]);
      const label = filterConfig.filterConfig?.label || filterConfig.label || key;
      return min == null && max == null ? [] : [`${label}: ${min ?? ''}–${max ?? ''}`];
    }
    if (['enum', 'multi-enum'].includes(schemaType)) {
      const picked = valuesOf(urlQueryParams[constructQueryParamName(key, scope)]);
      return picked
        .map(option => enumOptions.find(o => `${o.option}` === option)?.label)
        .filter(label => !!label);
    }
    return [];
  });
