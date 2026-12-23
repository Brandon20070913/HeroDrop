/**
 * CapeSwap search filters (RR-12), in the browser and on the page's server: the grade range,
 * the maker and "Accepts offers" on the search page, and which type filter goes under its
 * category.
 *
 * They are not Console listing fields: the sell form asks for them in its own steps. For the
 * search page they are described here in the same form as a Console field, so the page's own
 * parts (the filter column, the phone's panel, the address bar, "Reset all") work for them as
 * for any other filter. Two things a Console field doesn't have:
 *
 *   showWhen(searchParams)          is the filter offered for this search at all?
 *   acceptsValue(value, params)     is this a value the filter could have made?
 *
 * SearchPage.shared.js drops a filter from the address when either says no.
 */
import settings from '../config/configSearchFilters';

const { maker, grade, offers, typeUnderCategory } = settings;

export const MAKER_PARAM = `pub_${maker.key}`;
export const GRADE_PARAM = `pub_${grade.key}`;
export const OFFERS_PARAM = `pub_${offers.key}`;

const CATEGORY_PARAM = 'pub_categoryLevel1';
const COMPANY_PARAM = `pub_${grade.gradingCompanyKey}`;

const listOf = value =>
  (Array.isArray(value) ? value : `${value ?? ''}`.split(','))
    .map(v => `${v}`.trim())
    .filter(Boolean);

// ================ Grade ================ //

/**
 * Is the grade filter offered? For Comics, Trading cards, or once a grading company is picked.
 */
export const isGradeOffered = (params = {}) =>
  grade.categories.includes(params?.[CATEGORY_PARAM]) || listOf(params?.[COMPANY_PARAM]).length > 0;

/**
 * The lowest and highest grade of the filter, times 10: 0.5 to 10, or up to 100 when only AFA
 * (which grades to 100) is picked.
 */
export const gradeLimits = (params = {}) => {
  const companies = listOf(params?.[COMPANY_PARAM]);
  const isHundred =
    companies.length > 0 && companies.every(id => grade.hundredPointCompanies.includes(id));
  return { min: grade.min, max: isHundred ? grade.hundredPointMax : grade.max };
};

/**
 * "96,98" => { min: 96, max: 98 }, or null when it is not a range within these limits.
 */
export const gradeRangeIn = (value, limits) => {
  const match = /^(\d{1,4}),(\d{1,4})$/.exec(`${value ?? ''}`);
  if (!match) {
    return null;
  }
  const [min, max] = [Number(match[1]), Number(match[2])];
  return min >= limits.min && max <= limits.max && min <= max ? { min, max } : null;
};

/**
 * The same, within the limits of the grade filter for this search.
 */
export const gradeRangeOf = (value, params) => gradeRangeIn(value, gradeLimits(params));

/**
 * 98 => "9.8", 100 => "10", 850 => "85": a grade as people write it.
 */
export const gradeText = times10 => `${times10 / 10}`;

/**
 * "9.8" => 98: what a person typed, or null when it isn't a grade.
 */
export const gradeTimes10OfText = text => {
  const clean = `${text ?? ''}`.trim().replace(',', '.');
  return /^\d{1,3}(\.\d{1,2})?$/.test(clean) ? Math.floor(Number(clean) * 10 + 1e-6) : null;
};

const gradeField = intl => {
  const label = intl.formatMessage({ id: 'HeroDrop.filters.grade.label' });
  return {
    key: grade.key,
    scope: 'public',
    schemaType: 'long',
    minimum: grade.min,
    maximum: grade.max,
    step: 1,
    showWhen: isGradeOffered,
    acceptsValue: (value, params) => !!gradeRangeOf(value, params),
    filterConfig: {
      indexForSearch: true,
      showFilter: true,
      filterType: 'GradeRangeFilter',
      label,
      group: 'secondary',
      // The phone's line of picked filters: "Grade 9.6–9.8"
      chipOf: value => {
        const range = gradeRangeOf(value, { [COMPANY_PARAM]: grade.hundredPointCompanies });
        return range
          ? intl.formatMessage(
              { id: 'HeroDrop.filters.grade.chip' },
              { min: gradeText(range.min), max: gradeText(range.max) }
            )
          : null;
      },
    },
    showConfig: { label, isDetail: false },
    saveConfig: { label, isRequired: false },
  };
};

// ================ Maker ================ //

export const makerName = (id, intl) => {
  const option = maker.options.find(o => o.id === id);
  return option ? option.name || intl.formatMessage({ id: `HeroDrop.filters.maker.${id}` }) : null;
};

/**
 * Is the maker filter offered? Not for Comics: a comic has a publisher.
 */
export const isMakerOffered = (params = {}) =>
  !maker.notForCategories.includes(params?.[CATEGORY_PARAM]);

const makerField = intl => {
  const label = intl.formatMessage({ id: 'HeroDrop.filters.maker.label' });
  return {
    key: maker.key,
    scope: 'public',
    schemaType: 'enum',
    enumOptions: maker.options.map(o => ({ option: o.id, label: makerName(o.id, intl) })),
    showWhen: isMakerOffered,
    filterConfig: {
      indexForSearch: true,
      showFilter: true,
      filterType: 'SelectMultipleFilter',
      label,
      group: 'primary',
    },
    showConfig: { label, isDetail: false },
    saveConfig: { label, isRequired: false },
  };
};

// ================ Accepts offers ================ //

const offersField = intl => {
  const label = intl.formatMessage({ id: 'HeroDrop.filters.offers.label' });
  return {
    key: offers.key,
    scope: 'public',
    schemaType: 'boolean',
    acceptsValue: value => `${value}` === offers.wanted,
    filterConfig: {
      indexForSearch: true,
      showFilter: true,
      filterType: 'SwitchFilter',
      onValue: offers.wanted,
      label,
      group: 'secondary',
      chipOf: value => (`${value}` === offers.wanted ? label : null),
    },
    showConfig: { label, isDetail: false },
    saveConfig: { label, isRequired: false },
  };
};

// ================ Type, under its category ================ //

/**
 * The type filter of the picked category (Format for Comics, LEGO type for LEGO sets), which the
 * page shows right under the category. Null when no category is picked or its type filter isn't
 * offered; every filter then has its usual place.
 *
 * @param {Object} params the address's parameters
 * @param {Array<Object>} filterConfigs the filters the page offers
 * @returns {Object|null} the filter's config, one of filterConfigs
 */
export const typeFilterOf = (params, filterConfigs = []) => {
  const key = typeUnderCategory[(params?.[CATEGORY_PARAM])];
  const hasCategoryFilter = filterConfigs.some(f => f?.schemaType === 'category');
  const found = key && hasCategoryFilter ? filterConfigs.find(f => f?.key === key) : null;
  return ['enum', 'multi-enum'].includes(found?.schemaType) ? found : null;
};

// ================ The search page ================ //

/**
 * The site's settings with these filters among the listing fields, for the search page. The
 * maker comes after the universe, the grade after the grading company, and "Accepts offers"
 * first of the rest (right after the price). A key Console already has is left to Console.
 *
 * @param {Object} config the site's settings
 * @param {Object} options
 * @param {boolean} options.offersOn are offers on?
 * @param {Object} options.intl
 */
export const withSearchFilters = (config, { offersOn, intl }) => {
  const fields = config?.listing?.listingFields;
  if (!Array.isArray(fields)) {
    return config;
  }
  const has = key => fields.some(f => f?.key === key);
  const after = (list, key, field) => {
    if (has(field.key)) {
      return list;
    }
    const at = list.findIndex(f => f?.key === key);
    return at < 0 ? [...list, field] : [...list.slice(0, at + 1), field, ...list.slice(at + 1)];
  };
  let list = after(fields, 'universe', makerField(intl));
  list = after(list, grade.gradingCompanyKey, gradeField(intl));
  if (offersOn && !has(offers.key)) {
    list = [offersField(intl), ...list];
  }
  return { ...config, listing: { ...config.listing, listingFields: list } };
};

/**
 * A search's parameters without a grade, maker or offers part that the page wouldn't offer or
 * couldn't have made (an old or hand-written address), so the results are those of the filters
 * the page shows.
 *
 * @param {Object} params the address's parameters
 * @param {Object} options
 * @param {boolean} options.offersOn are offers on?
 * @returns {Object}
 */
export const cleanSearchFilterParams = (params, { offersOn }) => {
  const {
    [GRADE_PARAM]: gradeValue,
    [MAKER_PARAM]: makerValue,
    [OFFERS_PARAM]: offersValue,
    ...rest
  } = params || {};
  const gradeOk =
    gradeValue != null && isGradeOffered(params) && !!gradeRangeOf(gradeValue, params);
  const makers = isMakerOffered(params)
    ? listOf(makerValue).filter(id => maker.options.some(o => o.id === id))
    : [];
  const offersOk = offersOn && `${offersValue}` === offers.wanted;
  return {
    ...rest,
    ...(gradeOk ? { [GRADE_PARAM]: `${gradeValue}` } : {}),
    ...(makers.length > 0 ? { [MAKER_PARAM]: makers.join(',') } : {}),
    ...(offersOk ? { [OFFERS_PARAM]: offers.wanted } : {}),
  };
};

/**
 * Does a listing fit these three filters? Sharetribe's search answers with the right listings
 * once the search schemas are set. Without a schema it ignores the filter and answers with
 * everything, so the page leaves out what doesn't fit itself: a wrong item never shows.
 *
 * @param {Object} listing
 * @param {Object} params the address's parameters, from cleanSearchFilterParams
 * @returns {boolean}
 */
export const fitsSearchFilters = (listing, params) => {
  const publicData = listing?.attributes?.publicData || {};
  const range = params?.[GRADE_PARAM] ? gradeRangeOf(params[GRADE_PARAM], params) : null;
  const makers = listOf(params?.[MAKER_PARAM]);
  const number = publicData[grade.key];
  return (
    (!range || (typeof number === 'number' && number >= range.min && number <= range.max)) &&
    (makers.length === 0 || makers.includes(publicData[maker.key])) &&
    (!params?.[OFFERS_PARAM] || publicData[offers.key] !== true)
  );
};
