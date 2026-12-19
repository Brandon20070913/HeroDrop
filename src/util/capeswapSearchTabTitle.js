/**
 * Fix round 3: the tab title of a shop page that is picked by a universe, condition or price
 * filter, instead of "Shop all":
 *
 *   /s?pub_universe=marvel        "Marvel | CapeSwap"
 *   /s?pub_condition=graded       "Graded | CapeSwap"
 *   /s?price=0,25                 "Under $25 | CapeSwap"
 *   /s?price=500,10000            "$500 and up | CapeSwap"
 *
 * Several of them are joined: "Marvel, Under $25". The names come from the listing fields in
 * Console (the same option names the filters show), the price from the page address.
 */

// The listing fields that name a page, in the order their names are joined
const NAMING_FIELDS = ['universe', 'condition'];

const idsOf = value =>
  `${value == null ? '' : value}`
    .split(',')
    .map(id => id.trim())
    .filter(id => id.length > 0);

const joinNames = (intl, names) =>
  typeof intl?.formatList === 'function'
    ? intl.formatList(names, { type: 'disjunction' })
    : names.join(' or ');

/**
 * The names of the options picked in one listing field filter, or null when one isn't known.
 *
 * @param {Object} intl
 * @param {Object?} field a listing field from config.listing.listingFields
 * @param {string?} value the filter's value in the page address, e.g. "marvel" or "a,b"
 * @returns {string|null}
 */
const fieldName = (intl, field, value) => {
  const ids = idsOf(value);
  if (!field || ids.length === 0) {
    return null;
  }
  const labels = ids.map(id => {
    const option = (field.enumOptions || []).find(o => `${o.option}` === id);
    return option?.label || null;
  });
  return labels.every(label => !!label) ? joinNames(intl, labels) : null;
};

/**
 * The words for a price filter: "Under $25", "$500 and up" or "$25 to $100".
 *
 * @param {Object} intl
 * @param {string?} value the "price" in the page address, as "min,max" in whole dollars
 * @param {Object} options
 * @param {string} options.currency e.g. 'USD'
 * @param {number?} options.top a max at or over this means "and up"
 * @returns {string|null}
 */
const priceName = (intl, value, { currency, top }) => {
  const [min, max] = idsOf(value).map(Number);
  if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max < min) {
    return null;
  }
  const money = amount =>
    typeof intl?.formatNumber === 'function'
      ? intl.formatNumber(amount, { style: 'currency', currency, maximumFractionDigits: 0 })
      : `$${amount}`;
  const openTop = Number.isFinite(top) && max >= top;
  if (min <= 0 && openTop) {
    // Every price: nothing to name
    return null;
  }
  if (min <= 0) {
    return intl.formatMessage({ id: 'HeroDrop.search.tabTitlePriceUnder' }, { price: money(max) });
  }
  if (openTop) {
    return intl.formatMessage({ id: 'HeroDrop.search.tabTitlePriceFrom' }, { price: money(min) });
  }
  return intl.formatMessage(
    { id: 'HeroDrop.search.tabTitlePriceRange' },
    { min: money(min), max: money(max) }
  );
};

/**
 * The name of a shop page from its universe, condition and price filters, or null with none.
 *
 * @param {Object} intl
 * @param {Object?} queryParams the search parameters in the page address
 * @param {Object?} config the app config (listing fields, price filter, currency)
 * @param {Object?} options
 * @param {number?} options.priceTop the price that counts as "and up" (the menus' top price)
 * @returns {string|null}
 */
export const filterPageName = (intl, queryParams, config, { priceTop } = {}) => {
  const params = queryParams || {};
  const fields = config?.listing?.listingFields || [];
  const names = NAMING_FIELDS.map(key => {
    const field = fields.find(f => f?.key === key);
    const prefix = (field?.scope || 'public') === 'public' ? 'pub_' : 'meta_';
    return fieldName(intl, field, params[`${prefix}${key}`]);
  });
  const priceFilter = (config?.search?.defaultFilters || []).find(f => f?.schemaType === 'price');
  const tops = [priceFilter?.max, priceTop].filter(n => Number.isFinite(n));
  const price = params.price
    ? priceName(intl, params.price, {
        currency: config?.currency || 'USD',
        top: tops.length > 0 ? Math.min(...tops) : null,
      })
    : null;
  const all = [...names, price].filter(name => !!name);
  return all.length > 0 ? all.join(', ') : null;
};
