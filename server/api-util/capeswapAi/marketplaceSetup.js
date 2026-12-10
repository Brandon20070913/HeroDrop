/**
 * CapeSwap AI features: reads the listing setup from Sharetribe Console (listing fields,
 * categories and listing types), so the AI only fills fields that really exist and only picks
 * options that really exist. Nothing about the fields is written into the code: when a field is
 * added in Console, the AI sees it within ten minutes.
 */

const { withFiveGradesFields } = require('../../../src/util/capeswapGradesCore');

const CACHE_MS = 10 * 60 * 1000;
const PATHS = [
  'listings/listing-fields.json',
  'listings/listing-categories.json',
  'listings/listing-types.json',
  'general/localization.json',
];

let cached = null; // { at, setup }

const assetData = (response, path) => {
  const assets = response?.data?.data || [];
  const asset = assets.find(a => {
    const assetPath = a?.attributes?.assetPath || '';
    return assetPath.replace(/^\//, '') === path;
  });
  return asset?.attributes?.data || {};
};

// Categories can be nested up to three levels. Each one keeps its full path of ids
// (["action-figures", "marvel-legends"]) and of names, for the label.
const flattenCategories = (categories = [], parentPath = [], parentNames = []) =>
  categories.reduce((all, category) => {
    if (!category || !category.id) {
      return all;
    }
    const name = category.name || category.id;
    const path = [...parentPath, category.id];
    const names = [...parentNames, name];
    const entry = { id: category.id, name, path, label: names.join(' > ') };
    const children = flattenCategories(category.subcategories || [], path, names);
    return [...all, entry, ...children];
  }, []);

const toField = field => {
  const enumOptions = Array.isArray(field.enumOptions)
    ? field.enumOptions
        .filter(o => o && o.option != null)
        .map(o => ({ option: `${o.option}`, label: o.label || `${o.option}` }))
    : [];
  const categoryConfig = field.categoryConfig || {};
  const listingTypeConfig = field.listingTypeConfig || {};
  return {
    key: field.key,
    label: field.label || field.key,
    scope: field.scope || 'public',
    schemaType: field.schemaType,
    enumOptions,
    required: !!field.saveConfig?.required,
    // Shown as a filter on the search page (Console: "Include this field in keyword search
    // and filters"). Say-it search only uses these.
    filterable: !!field.filterConfig?.indexForSearch,
    helpText: field.helpText || field.saveConfig?.placeholderMessage || '',
    categoryIds: categoryConfig.limitToCategoryIds ? categoryConfig.categoryIds || [] : null,
    listingTypeIds: listingTypeConfig.limitToListingTypeIds
      ? listingTypeConfig.listingTypeIds || []
      : null,
  };
};

// Fields the AI may fill: options, text, whole numbers ('long') and yes/no. Video links and
// other types are left to the seller.
const FILLABLE_TYPES = ['enum', 'multi-enum', 'text', 'shortText', 'long', 'boolean'];

/**
 * Turns the three Console files into the plain setup the AI features use.
 */
const buildSetup = ({
  fieldsData = {},
  categoriesData = {},
  typesData = {},
  localizationData = {},
}) => {
  // CapeSwap trust rebuild (2-1): without the old "Graded" condition and "Grade" field
  const fields = withFiveGradesFields(fieldsData.listingFields || [])
    .filter(f => f && f.key && FILLABLE_TYPES.includes(f.schemaType))
    // Only fields everyone can see on the listing page are filled. Private and protected
    // fields hold things like the seller's own notes.
    .filter(f => (f.scope || 'public') === 'public')
    .map(toField);

  const categories = flattenCategories(categoriesData.categories || []);

  const listingTypes = (typesData.listingTypes || [])
    .filter(t => t && t.id)
    .map(t => ({
      id: t.id,
      label: t.label || t.id,
      transactionProcessAlias: t.transactionProcess?.alias,
      unitType: t.unitType,
    }));

  // The marketplace's currency, e.g. "USD": eBay prices in another currency are not used
  const currency =
    typeof localizationData.currency === 'string' ? localizationData.currency.toUpperCase() : null;

  return { fields, categories, listingTypes, currency };
};

/**
 * The listing setup, from Console, kept for ten minutes.
 *
 * @param {Object} sdk a Sharetribe SDK instance (any; these files are public)
 * @returns {Promise<{ fields, categories, listingTypes, currency }>}
 */
const loadSetup = async sdk => {
  if (cached && Date.now() - cached.at < CACHE_MS) {
    return cached.setup;
  }
  const response = await sdk.assetsByAlias({ paths: PATHS, alias: 'latest' });
  const setup = buildSetup({
    fieldsData: assetData(response, PATHS[0]),
    categoriesData: assetData(response, PATHS[1]),
    typesData: assetData(response, PATHS[2]),
    localizationData: assetData(response, PATHS[3]),
  });
  cached = { at: Date.now(), setup };
  return setup;
};

const clearCacheForTests = () => {
  cached = null;
};

/**
 * Is this field used for this category? Fields limited to some categories (in Console) are
 * only filled for those.
 */
const fieldAppliesTo = (field, categoryId, listingTypeId) => {
  const categoryOk =
    !field.categoryIds || (categoryId && field.categoryIds.includes(categoryId)) || false;
  const typeOk =
    !field.listingTypeIds || (listingTypeId && field.listingTypeIds.includes(listingTypeId));
  return categoryOk && !!typeOk;
};

/**
 * The setup written out for Claude: categories, then each field with its options.
 */
const describeSetupForAi = setup => {
  const categoryLines = setup.categories.map(c => `- ${c.id}: ${c.label}`);
  const fieldLines = setup.fields.map(f => {
    const options =
      f.enumOptions.length > 0
        ? ` Options: ${f.enumOptions.map(o => `${o.option} (${o.label})`).join(', ')}.`
        : '';
    const limited = f.categoryIds ? ` Only for categories: ${f.categoryIds.join(', ')}.` : '';
    const kind =
      f.schemaType === 'multi-enum'
        ? 'Pick any number of options.'
        : f.schemaType === 'enum'
        ? 'Pick one option.'
        : f.schemaType === 'boolean'
        ? 'Yes or no: answer "true" or "false".'
        : 'Free text.';
    const help = f.helpText ? ` Seller help text: ${f.helpText}` : '';
    return `- ${f.key} ("${f.label}"). ${kind}${options}${limited}${help}`;
  });
  return [
    'CapeSwap categories (id: name):',
    ...categoryLines,
    '',
    'CapeSwap item detail fields (key ("label")):',
    ...fieldLines,
  ].join('\n');
};

/**
 * Checks one value the AI suggested for a field, and turns it into what the form stores.
 * Answers null when the value does not fit the field (an option that doesn't exist, empty text).
 *
 * @param {Object} field from setup.fields
 * @param {string} value as the AI wrote it
 * @returns {string|Array<string>|boolean|null}
 */
const cleanFieldValue = (field, value) => {
  if (value == null) {
    return null;
  }
  const text = `${value}`.trim();
  if (!text) {
    return null;
  }
  const findOption = v => {
    const wanted = `${v}`.trim().toLowerCase();
    const match = field.enumOptions.find(
      o => o.option.toLowerCase() === wanted || o.label.toLowerCase() === wanted
    );
    return match ? match.option : null;
  };

  switch (field.schemaType) {
    case 'enum':
      return findOption(text);
    case 'multi-enum': {
      const picked = text
        .split(',')
        .map(findOption)
        .filter(Boolean);
      const unique = [...new Set(picked)];
      return unique.length > 0 ? unique : null;
    }
    case 'long': {
      // A whole number field: only a plain number fits
      const number = /^-?\d{1,15}$/.test(text.replace(/,/g, ''))
        ? Number(text.replace(/,/g, ''))
        : NaN;
      return Number.isSafeInteger(number) ? number : null;
    }
    case 'boolean':
      if (/^(true|yes)$/i.test(text)) {
        return true;
      }
      if (/^(false|no)$/i.test(text)) {
        return false;
      }
      return null;
    default:
      return text.slice(0, field.schemaType === 'shortText' ? 200 : 2000);
  }
};

module.exports = {
  loadSetup,
  buildSetup,
  clearCacheForTests,
  fieldAppliesTo,
  describeSetupForAi,
  cleanFieldValue,
  PATHS,
};
