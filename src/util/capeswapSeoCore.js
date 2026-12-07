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
 * simple syntax on purpose: keep it free of imports and of React.
 */

var SEO_KEY = 'capeswapSeo';
var MAX_TITLE = 60;
var MAX_DESCRIPTION = 155;

// The listing fields that, with the title and description, the words are written from
var SOURCE_FIELDS = ['universe', 'condition', 'grade', 'categoryLevel1', 'categoryLevel2'];

// Condition options (Console listing field "condition") that say plainly what schema.org
// condition the item is in. Graded items are left out: a grade says nothing about new or used.
var SCHEMA_CONDITIONS = {
  'new-sealed': 'https://schema.org/NewCondition',
  'like-new': 'https://schema.org/UsedCondition',
  good: 'https://schema.org/UsedCondition',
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
  return (typeof condition === 'string' && SCHEMA_CONDITIONS[condition]) || null;
}

module.exports = {
  SEO_KEY: SEO_KEY,
  MAX_TITLE: MAX_TITLE,
  MAX_DESCRIPTION: MAX_DESCRIPTION,
  SOURCE_FIELDS: SOURCE_FIELDS,
  seoSourceKey: seoSourceKey,
  seoHeadFor: seoHeadFor,
  schemaCondition: schemaCondition,
};
