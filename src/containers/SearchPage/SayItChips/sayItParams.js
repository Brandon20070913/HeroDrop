/**
 * CapeSwap Say-it search (feature 1): the URL parameter helpers, kept apart from the component
 * so they can be tested on their own.
 */

// The topbar adds sayit=1 to a search of three or more words. After the AI has read the
// sentence, the page keeps said=<the sentence> so the chips know where the filters came from.
export const SAYIT_PARAM = 'sayit';
export const SAID_PARAM = 'said';

export const wordCount = text =>
  typeof text === 'string'
    ? text
        .trim()
        .split(/\s+/)
        .filter(Boolean).length
    : 0;

/**
 * Is this a search for Say-it? Three words or more.
 */
export const isSentence = text => wordCount(text) >= 3;

/**
 * The search the top bar starts for what was typed: a fresh Say-it search for a sentence while
 * the switch is on, otherwise null (the top bar then searches as it always did, keeping the
 * filters already chosen).
 *
 * @param {string} keywords what was typed in the search box
 * @param {boolean} sayItOn whether Say-it search is switched on
 * @returns {Object|null}
 */
export const sayItSearchParams = (keywords, sayItOn) => {
  const sentence = `${keywords || ''}`.trim();
  return sayItOn && isSentence(sentence) ? { keywords: sentence, [SAYIT_PARAM]: 1 } : null;
};

/**
 * The search the big search box on the home page starts (Console's hero search). A sentence
 * typed there with nothing else chosen (no category, place or dates) becomes a Say-it search,
 * the same as in the top bar. Otherwise it searches as typed and chosen, so the AI doesn't
 * replace choices the person made themselves.
 *
 * @param {Object} queryParams what the home page search box would search for
 * @param {boolean} sayItOn whether Say-it search is switched on
 * @returns {Object}
 */
export const homeSearchParams = (queryParams, sayItOn) => {
  const params = queryParams || {};
  const onlyWords = Object.keys(params).every(key => key === 'keywords');
  const sayIt = onlyWords ? sayItSearchParams(params.keywords, sayItOn) : null;
  return sayIt || params;
};

const priceFilterOf = config =>
  (config?.search?.defaultFilters || []).find(f => f && f.schemaType === 'price') || null;

/**
 * Fills the open end of a price range ("under 400" is ",400") with the price filter's own
 * lowest or highest value, and keeps it inside that range. A range that doesn't fit at all is
 * dropped, so the search still shows results.
 *
 * @param {Object} params URL parameters from the server
 * @param {Object} config the app config
 * @returns {Object} the same parameters, price filled in or removed
 */
export const completePrice = (params, config) => {
  const { price, ...rest } = params || {};
  if (!price) {
    return rest;
  }
  const filter = priceFilterOf(config);
  if (!filter) {
    return rest;
  }
  const [rawMin, rawMax] = `${price}`.split(',');
  const low = Number(filter.min);
  const high = Number(filter.max);
  const min = rawMin === '' || rawMin == null ? low : Math.max(low, Number(rawMin));
  const max = rawMax === '' || rawMax == null ? high : Math.min(high, Number(rawMax));
  if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) {
    return rest;
  }
  if (min === low && max === high) {
    return rest;
  }
  return { ...rest, price: `${min},${max}` };
};

const findCategory = (categories, id) => {
  for (const category of categories || []) {
    if (category.id === id) {
      return category;
    }
    const found = findCategory(category.subcategories, id);
    if (found) {
      return found;
    }
  }
  return null;
};

/**
 * The chips for the filters in the URL: one for the words, the category, each filter, the
 * price and the order. Each says which parameters go when it is removed.
 *
 * @param {Object} params parsed URL parameters
 * @param {Object} config the app config
 * @param {Object} intl react-intl
 * @returns {Array<{ key, label, drop: Array<string> }>}
 */
export const chipsFromParams = (params, config, intl) => {
  const chips = [];
  if (params.keywords) {
    chips.push({
      key: 'keywords',
      label: intl.formatMessage({ id: 'HeroDrop.sayIt.keywords' }, { keywords: params.keywords }),
      drop: ['keywords'],
    });
  }

  const categoryConfig = config?.categoryConfiguration || {};
  const categoryKey = categoryConfig.key || 'categoryLevel';
  const levels = [1, 2, 3, 4].map(n => `pub_${categoryKey}${n}`).filter(p => params[p]);
  if (levels.length > 0) {
    const deepest = params[levels[levels.length - 1]];
    const category = findCategory(categoryConfig.categories, deepest);
    chips.push({
      key: 'category',
      label: category?.name || deepest,
      drop: levels,
    });
  }

  (config?.listing?.listingFields || []).forEach(field => {
    const param = `pub_${field.key}`;
    const value = params[param];
    if (!value || !field.filterConfig?.indexForSearch) {
      return;
    }
    const options = `${value}`
      .replace(/^has_(any|all):/, '')
      .split(',')
      .filter(Boolean);
    const labels = options.map(
      option => (field.enumOptions || []).find(o => `${o.option}` === option)?.label || option
    );
    chips.push({ key: param, label: labels.join(', '), drop: [param] });
  });

  if (params.price) {
    const filter = priceFilterOf(config);
    const [min, max] = `${params.price}`.split(',').map(Number);
    const money = value =>
      intl.formatNumber(value, {
        style: 'currency',
        currency: config?.currency || 'USD',
        maximumFractionDigits: 0,
      });
    const id =
      filter && min <= Number(filter.min)
        ? 'HeroDrop.sayIt.under'
        : filter && max >= Number(filter.max)
        ? 'HeroDrop.sayIt.over'
        : 'HeroDrop.sayIt.between';
    chips.push({
      key: 'price',
      label: intl.formatMessage({ id }, { min: money(min), max: money(max) }),
      drop: ['price'],
    });
  }

  if (params.sort) {
    const option = (config?.search?.sortConfig?.options || []).find(o => o.key === params.sort);
    if (option) {
      chips.push({
        key: 'sort',
        label: option.labelTranslationKey
          ? intl.formatMessage({ id: option.labelTranslationKey })
          : option.label || params.sort,
        drop: ['sort'],
      });
    }
  }
  return chips;
};

/**
 * The parameters without the ones a chip drops. Page numbers start again.
 */
export const withoutChip = (params, chip) => {
  const next = { ...params };
  chip.drop.forEach(p => {
    delete next[p];
  });
  delete next.page;
  return next;
};
