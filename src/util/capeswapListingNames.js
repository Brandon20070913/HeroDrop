/**
 * CapeSwap new 12 (1): Console's category names and listing-field names in the picked language.
 *
 * The categories (Build > Listings > Categories) and the listing fields with their choices
 * (Build > Listings > Listing fields) come from Console in English. They show as search filters,
 * the details on an item page and its card, and the labels of the listing form. Their translation
 * is stored in the language file (src/translations/new12/<code>.json, "listing") next to the
 * English it was made from:
 *   "category.<id>"                    a category name
 *   "field.<key>.label"                a listing field's name (also its filter, page and form name)
 *   "field.<key>.option.<option>"      one choice of a listing field
 *   "field.<key>.helpText"             the help line under a listing field in the form
 * as [English, translation]. A name is translated only while Console still says exactly that
 * English, so a name changed in Console shows (in English) instead of an old translation.
 *
 * Only words change: ids, option values and everything else stay as Console has them, so search
 * links, saved listings and the shop menus work the same in every language.
 */

const translate = (table, key, english) => {
  const entry = table[key];
  return typeof english === 'string' &&
    Array.isArray(entry) &&
    entry[0] === english &&
    typeof entry[1] === 'string' &&
    entry[1].trim()
    ? entry[1]
    : english;
};

const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);

const translateCategories = (table, categories) =>
  Array.isArray(categories)
    ? categories.map(category =>
        isObject(category)
          ? {
              ...category,
              name: translate(table, `category.${category.id}`, category.name),
              ...(Array.isArray(category.subcategories)
                ? { subcategories: translateCategories(table, category.subcategories) }
                : {}),
            }
          : category
      )
    : categories;

const translateLabelIn = (table, key, part) =>
  isObject(part) && 'label' in part
    ? { ...part, label: translate(table, `field.${key}.label`, part.label) }
    : part;

const translateField = (table, field) => {
  if (!isObject(field) || typeof field.key !== 'string') {
    return field;
  }
  const { key } = field;
  return {
    ...field,
    ...('label' in field ? { label: translate(table, `field.${key}.label`, field.label) } : {}),
    ...('filterConfig' in field
      ? { filterConfig: translateLabelIn(table, key, field.filterConfig) }
      : {}),
    ...('showConfig' in field
      ? { showConfig: translateLabelIn(table, key, field.showConfig) }
      : {}),
    ...('saveConfig' in field
      ? { saveConfig: translateLabelIn(table, key, field.saveConfig) }
      : {}),
    ...(typeof field.helpText === 'string'
      ? { helpText: translate(table, `field.${key}.helpText`, field.helpText) }
      : {}),
    ...(Array.isArray(field.enumOptions)
      ? {
          enumOptions: field.enumOptions.map(option =>
            isObject(option)
              ? {
                  ...option,
                  label: translate(table, `field.${key}.option.${option.option}`, option.label),
                }
              : option
          ),
        }
      : {}),
  };
};

/**
 * The app config with Console's category and listing-field names in the picked language.
 *
 * @param {Object} appConfig the merged config (src/config/mergeConfig.js)
 * @param {Object?} files { stock, own } as loaded by src/util/capeswapLanguages.js; null for English
 * @returns {Object} the same config for English, a copy with translated names otherwise
 */
export const withTranslatedListingNames = (appConfig, files) => {
  const table = files?.own?.listing;
  if (!isObject(appConfig) || !isObject(table)) {
    return appConfig;
  }
  const { categoryConfiguration, listing } = appConfig;
  return {
    ...appConfig,
    ...(isObject(categoryConfiguration)
      ? {
          categoryConfiguration: {
            ...categoryConfiguration,
            categories: translateCategories(table, categoryConfiguration.categories),
          },
        }
      : {}),
    ...(isObject(listing) && Array.isArray(listing.listingFields)
      ? {
          listing: {
            ...listing,
            listingFields: listing.listingFields.map(field => translateField(table, field)),
          },
        }
      : {}),
  };
};
