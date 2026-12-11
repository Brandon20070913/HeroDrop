/**
 * CapeSwap Get found on Google (AI feature 19): the page title and preview description a
 * listing shows to search engines, and the condition in its structured data.
 *
 * The AI writes them when a listing is published or edited, and they are saved in the
 * listing's public data:
 *   publicData.capeswapSeo = { title, description, sourceKey }
 * sourceKey says which version of the listing they were written for. After an edit the key
 * no longer matches, so the page uses the plain title and description until new ones are
 * written: a page never shows words about an older version of the listing.
 *
 * This file is read by the website and by the server. It is a plain CommonJS file with
 * simple syntax on purpose: keep it free of React and of imports other than the shared
 * grade rules.
 */

var isProfessionallyGraded = require('./capeswapGradesCore').isProfessionallyGraded;

var SEO_KEY = 'capeswapSeo';
var MAX_TITLE = 60;
var MAX_DESCRIPTION = 155;

// The listing fields that, with the title and description, the words are written from
var SOURCE_FIELDS = ['universe', 'condition', 'grade', 'categoryLevel1', 'categoryLevel2'];
// CapeSwap trust rebuild (2-1): the grading company and score. Added to the key only when the
// listing has them, so the words of every other listing stay current.
var GRADED_SOURCE_FIELDS = ['gradingCompany', 'gradeScore'];

// Condition options (Console listing field "condition") that say plainly what schema.org
// condition the item is in. Graded items are left out: a grade says nothing about new or used.
var SCHEMA_CONDITIONS = {
  'new-sealed': 'https://schema.org/NewCondition',
  'like-new': 'https://schema.org/UsedCondition',
  'very-good': 'https://schema.org/UsedCondition',
  good: 'https://schema.org/UsedCondition',
  fair: 'https://schema.org/UsedCondition',
};

// A short fingerprint of a text (not for security, only to notice a change)
function hashText(text) {
  var hash = 5381;
  for (var i = 0; i < text.length; i += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  }
  return (hash >>> 0).toString(36);
}

/**
 * Which version of the listing the words belong to.
 *
 * @param {Object} params { title, description, publicData }
 * @returns {string}
 */
function seoSourceKey(params) {
  var p = params || {};
  var publicData = p.publicData || {};
  var parts = [
    typeof p.title === 'string' ? p.title.trim() : '',
    typeof p.description === 'string' ? p.description.trim() : '',
  ];
  SOURCE_FIELDS.forEach(function(key) {
    var value = publicData[key];
    parts.push(value === undefined || value === null ? '' : String(value));
  });
  GRADED_SOURCE_FIELDS.forEach(function(key) {
    var value = publicData[key];
    if (value !== undefined && value !== null && value !== '') {
      parts.push(key + '=' + String(value));
    }
  });
  var text = parts.join('\u0001');
  return 'v1-' + text.length.toString(36) + '-' + hashText(text);
}

/**
 * The saved words of a listing, when they were written for this version of it.
 *
 * @param {Object} listing with attributes.title, description and publicData
 * @param {string?} marketplaceName added to the title when it still fits in 60 characters
 * @returns {{ title: string, description: string }|null}
 */
function seoHeadFor(listing, marketplaceName) {
  var attributes = (listing && listing.attributes) || {};
  var publicData = attributes.publicData || {};
  var saved = publicData[SEO_KEY];
  if (!saved || typeof saved !== 'object') {
    return null;
  }
  var key = seoSourceKey({
    title: attributes.title,
    description: attributes.description,
    publicData: publicData,
  });
  var title = typeof saved.title === 'string' ? saved.title.trim() : '';
  var description = typeof saved.description === 'string' ? saved.description.trim() : '';
  if (
    saved.sourceKey !== key ||
    !title ||
    !description ||
    title.length > MAX_TITLE ||
    description.length > MAX_DESCRIPTION
  ) {
    return null;
  }
  var withName = marketplaceName ? title + ' | ' + marketplaceName : title;
  return {
    title: withName.length <= MAX_TITLE ? withName : title,
    description: description,
  };
}

/**
 * The schema.org condition of the item, or null when the condition doesn't say.
 */
function schemaCondition(publicData) {
  var condition = publicData && publicData.condition;
  if (isProfessionallyGraded(publicData)) {
    return null;
  }
  return (typeof condition === 'string' && SCHEMA_CONDITIONS[condition]) || null;
}

// Google search snippets (22 features, 27). For the product data Google reads, every condition
// is said as new or used. A graded item has been opened, handled and sealed again by a grading
// company, so of the two it is "used".
var PRODUCT_CONDITIONS = {
  'new-sealed': 'https://schema.org/NewCondition',
  'like-new': 'https://schema.org/UsedCondition',
  'very-good': 'https://schema.org/UsedCondition',
  good: 'https://schema.org/UsedCondition',
  fair: 'https://schema.org/UsedCondition',
  graded: 'https://schema.org/UsedCondition',
};

var AVAILABILITY = {
  InStock: 'https://schema.org/InStock',
  SoldOut: 'https://schema.org/SoldOut',
};

function productCondition(publicData) {
  var condition = publicData && publicData.condition;
  if (isProfessionallyGraded(publicData)) {
    return PRODUCT_CONDITIONS.graded;
  }
  return (typeof condition === 'string' && PRODUCT_CONDITIONS[condition]) || null;
}

/**
 * Whether Google is told the item can be bought.
 *
 * @param {Object} params
 * @param {string?} params.state the listing's state
 * @param {number?} params.stock how many are left (null when the listing has no stock set)
 * @returns {'InStock'|'SoldOut'|null} null when the page can't say
 */
function productAvailability(params) {
  var p = params || {};
  if (p.state === 'closed') {
    return 'SoldOut';
  }
  if (typeof p.stock !== 'number') {
    return null;
  }
  return p.stock > 0 ? 'InStock' : 'SoldOut';
}

/**
 * The shipping part of the product data, when the seller's shipping fee is one fixed amount.
 * A listing that ships worldwide names the United States here: Google wants country codes,
 * and the fee is the same wherever it goes.
 *
 * @param {Object} params
 * @param {string?} params.rate the fee as a plain number text, "8.00" ("0.00" is free shipping)
 * @param {string?} params.currency "USD"
 * @param {Array<string>?} params.countries two-letter codes it ships to
 * @param {number?} params.handlingDays the seller ships within this many business days
 * @returns {Object|null}
 */
function productShipping(params) {
  var p = params || {};
  if (typeof p.rate !== 'string' || !p.rate || !p.currency) {
    return null;
  }
  var countries = p.countries && p.countries.length > 0 ? p.countries : ['US'];
  var shipping = {
    '@type': 'OfferShippingDetails',
    shippingRate: { '@type': 'MonetaryAmount', value: p.rate, currency: p.currency },
    shippingDestination: countries.map(function(code) {
      return { '@type': 'DefinedRegion', addressCountry: code };
    }),
  };
  if (typeof p.handlingDays === 'number' && p.handlingDays > 0) {
    shipping.deliveryTime = {
      '@type': 'ShippingDeliveryTime',
      handlingTime: {
        '@type': 'QuantitativeValue',
        minValue: 0,
        maxValue: p.handlingDays,
        unitCode: 'DAY',
      },
    };
  }
  return shipping;
}

/**
 * The product data of a listing page (schema.org Product, as JSON-LD): the one copy the page
 * sends. Only what the listing really says goes in: a part the listing doesn't answer is left
 * out, never guessed.
 *
 * @param {Object} params
 * @param {string} params.name the listing's title
 * @param {string?} params.description
 * @param {Array<string>?} params.images photo addresses
 * @param {string} params.url the listing page's address
 * @param {string?} params.price a plain number text, "500.00"
 * @param {string?} params.currency "USD"
 * @param {'InStock'|'SoldOut'|null} params.availability
 * @param {string?} params.condition a schema.org condition address
 * @param {Object?} params.shipping see productShipping
 * @returns {Object}
 */
function productSchema(params) {
  var p = params || {};
  var offer = { '@type': 'Offer', url: p.url };
  if (typeof p.price === 'string' && p.price && p.currency) {
    offer.price = p.price;
    offer.priceCurrency = p.currency;
  }
  if (p.availability && AVAILABILITY[p.availability]) {
    offer.availability = AVAILABILITY[p.availability];
  }
  if (p.condition) {
    offer.itemCondition = p.condition;
  }
  var shipping = productShipping(p.shipping);
  if (shipping) {
    offer.shippingDetails = shipping;
  }
  var product = { '@context': 'https://schema.org', '@type': 'Product', name: p.name };
  if (p.description) {
    product.description = p.description;
  }
  if (p.images && p.images.length > 0) {
    product.image = p.images;
  }
  product.offers = offer;
  return product;
}

module.exports = {
  productSchema: productSchema,
  productCondition: productCondition,
  productAvailability: productAvailability,
  productShipping: productShipping,
  SEO_KEY: SEO_KEY,
  MAX_TITLE: MAX_TITLE,
  MAX_DESCRIPTION: MAX_DESCRIPTION,
  SOURCE_FIELDS: SOURCE_FIELDS,
  seoSourceKey: seoSourceKey,
  seoHeadFor: seoHeadFor,
  schemaCondition: schemaCondition,
};
