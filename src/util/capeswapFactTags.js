/**
 * CapeSwap Collector fact tags (22 features, 21), in the browser: the search filter.
 *
 * The tags are not a Console listing field: the listing form draws them itself, with the key
 * issue note and the AI's suggestions. For the search page they are described here in the
 * same form as a Console field, so the page's own filter parts (the tick list, the address
 * bar, the "Reset all" link) work for them as for any other filter.
 *
 * The rules themselves are in capeswapFactTagsCore.js.
 */
import configFeatures22 from '../config/configFeatures22';
import { hasAnyFactTag } from './capeswapFactTagsCore';

export const FACT_TAGS_KEY = 'factTags';
export const FACT_TAGS_PARAM = `pub_${FACT_TAGS_KEY}`;
const TAGS = configFeatures22.factTags;

/**
 * The tags as a listing field with a search filter, with its words in the site's language.
 */
export const factTagsFilterField = intl => {
  const label = intl.formatMessage({ id: 'HeroDrop.factTags.filter.label' });
  return {
    key: FACT_TAGS_KEY,
    scope: 'public',
    schemaType: 'multi-enum',
    enumOptions: TAGS.map(tag => ({
      option: tag,
      label: intl.formatMessage({ id: `HeroDrop.factTags.tag.${tag}` }),
    })),
    filterConfig: {
      indexForSearch: true,
      // The search page draws a filter only when this is set (isFilterEnabled in util/search.js)
      showFilter: true,
      filterType: 'SelectMultipleFilter',
      label,
      searchMode: 'has_any',
      group: 'secondary',
    },
    showConfig: { label, isDetail: false },
    saveConfig: { label, isRequired: false },
  };
};

/**
 * The site's settings with the tags added to the listing fields, for the search page. The
 * settings are returned as they are while the feature is off, or when Console already has a
 * field with this key.
 */
export const withFactTagsFilter = (config, isOn, intl) => {
  const fields = config?.listing?.listingFields || [];
  if (!isOn || !config?.listing || fields.some(f => f?.key === FACT_TAGS_KEY)) {
    return config;
  }
  return {
    ...config,
    listing: { ...config.listing, listingFields: [...fields, factTagsFilterField(intl)] },
  };
};

/**
 * The tags a search address asks for: "has_any:key-issue,chase" => ['key-issue', 'chase'].
 */
export const wantedFactTags = value => {
  if (typeof value !== 'string' || !value) {
    return [];
  }
  const list = value.includes(':') ? value.slice(value.indexOf(':') + 1) : value;
  return list.split(',').filter(tag => TAGS.includes(tag));
};

/**
 * Does the listing match a search for these tags?
 */
export const matchesFactTags = (listing, wanted) =>
  wanted.length === 0 || hasAnyFactTag(listing?.attributes?.publicData, wanted, TAGS);
