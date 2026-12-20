/**
 * CapeSwap AI features: what the browser needs.
 *
 * The browser never talks to Claude and never sees the key. It calls this site's own server
 * (server/api/capeswap-ai.js), which does.
 */
import { useEffect, useState } from 'react';
import { apiBaseUrl } from './api';
import { isPrinted, numbersNotPrinted } from './capeswapPrintedNumberCore';

// Every AI feature the server may switch on (server/api-util/capeswapAi/settings.js). The 20
// one-tap features of AI-20-SPEC.md come after the first four.
export const AI_FEATURES = [
  'snap',
  'import',
  'ask',
  'photoMatch',
  'sayItSearch',
  'exactItem',
  'categoryPicker',
  'listingBetter',
  'condition',
  'boxContents',
  'photoProof',
  'photoReuse',
  'knockoffCheck',
  'shippingHelper',
  'packingGuide',
  'sellAnother',
  'bulkEdit',
  'atAGlance',
  'translate',
  'helpAssistant',
  'shopSetup',
  'altText',
  'seo',
  'closestMatches',
  // Price help on the price step (fix #37)
  'priceEstimate',
  // Collector fact tags (22 features, 21): tag suggestions in the listing form
  'factTags',
];

const readSwitches = data =>
  AI_FEATURES.reduce((all, name) => ({ ...all, [name]: data?.[name] === true }), {});

const OFF = readSwitches({});

// The on/off answer is asked once per page load and shared.
let featuresPromise = null;

/**
 * Which AI features are on. Everything is off until the server says otherwise, and stays off
 * if the server can't be reached, so the site works as before.
 *
 * @returns {Promise<Object<string, boolean>>} one entry for each name in AI_FEATURES
 */
export const fetchAiFeatures = () => {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') {
    return Promise.resolve(OFF);
  }
  if (!featuresPromise) {
    featuresPromise = window
      .fetch(`${apiBaseUrl()}/api/ai/features`, {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      })
      .then(res => (res.ok ? res.json() : OFF))
      .then(readSwitches)
      .catch(() => OFF);
  }
  return featuresPromise;
};

// Tests only
export const resetAiFeaturesForTests = () => {
  featuresPromise = null;
};

/**
 * React hook: which AI features are on. All off on the server render and until the answer
 * comes, so nothing shows that might then disappear.
 */
export const useAiFeatures = () => {
  const [features, setFeatures] = useState(OFF);
  useEffect(() => {
    let active = true;
    fetchAiFeatures().then(f => {
      if (active) {
        setFeatures(f);
      }
    });
    return () => {
      active = false;
    };
  }, []);
  return features;
};

/**
 * Sends JSON to one of the AI addresses and returns the answer. Never throws: a failure is
 * { ok: false, error } like the server's own failures.
 *
 * @param {string} path e.g. '/api/ai/snap'
 * @param {Object} body
 * @returns {Promise<Object>}
 */
export const postAi = (path, body) =>
  window
    .fetch(`${apiBaseUrl()}${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    })
    .then(res =>
      res
        .json()
        .catch(() => null)
        .then(data =>
          data && typeof data === 'object'
            ? data
            : { ok: false, error: res.status === 413 ? 'bad-request' : 'failed' }
        )
    )
    .catch(() => ({ ok: false, error: 'failed' }));

/**
 * Shrinks a photo in the browser before it is sent, so less is uploaded and the AI costs less.
 * The photo's own file is not changed; the listing gets the original.
 *
 * @param {File} file
 * @param {number} longestSide in pixels
 * @returns {Promise<{ mediaType: 'image/jpeg', data: string }>} data is base64
 */
export const shrinkPhoto = (file, longestSide = 1024) =>
  new Promise((resolve, reject) => {
    const draw = (source, width, height, cleanUp) => {
      const scale = Math.min(1, longestSide / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext('2d');
      // White under see-through PNGs, as JPEG has no see-through parts
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(source, 0, 0, canvas.width, canvas.height);
      cleanUp();
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      const data = dataUrl.split(',')[1];
      if (!data) {
        reject(new Error('shrink-failed'));
        return;
      }
      resolve({ mediaType: 'image/jpeg', data });
    };

    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      try {
        draw(img, img.naturalWidth, img.naturalHeight, () => URL.revokeObjectURL(url));
      } catch (e) {
        URL.revokeObjectURL(url);
        reject(e);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('unreadable-photo'));
    };
    img.src = url;
  });

const sameValue = (a, b) => {
  if (Array.isArray(a) || Array.isArray(b)) {
    const listA = Array.isArray(a) ? [...a].sort() : [];
    const listB = Array.isArray(b) ? [...b].sort() : [];
    return listA.length === listB.length && listA.every((v, i) => v === listB[i]);
  }
  return a === b;
};

/**
 * Does the field still hold what the AI suggested? (Then it is still marked as a suggestion.)
 */
export const isStillAiValue = (note, value) => !!note && sameValue(note.value, value);

const isEmpty = value =>
  value == null ||
  (typeof value === 'string' && !value.trim()) ||
  (Array.isArray(value) && !value.length);

// Finds the category path in the site's own category list, so only real categories are set.
const isKnownCategoryPath = (categories, path) => {
  let options = categories;
  return path.every(id => {
    const found = (options || []).find(c => c.id === id);
    options = found?.subcategories;
    return !!found;
  });
};

/**
 * Turns the AI's suggestion into values for the listing details form, and notes on which
 * fields the AI filled (with how sure it was). Pure, so it can be tested.
 *
 * Only empty fields are filled: anything the seller already chose stays. One exception: when
 * the photos show the item or set number printed, a different number already in the title,
 * the description or the number field is replaced by the suggestion's.
 *
 * @param {Object} params
 * @param {Object} params.suggestion from the server (see server/api-util/capeswapAi/snap.js)
 * @param {Object} params.currentValues the form's values now
 * @param {string} params.categoryKey e.g. 'categoryLevel'
 * @param {Array} params.categories the site's categories (config.categoryConfiguration.categories)
 * @param {Array} params.listingFields the site's listing fields (config.listing.listingFields)
 * @returns {{ values: Object, notes: Object }} values: the whole form; notes: name => { value, confidence }
 */
export const buildAiFormValues = params => {
  const {
    suggestion = {},
    currentValues = {},
    categoryKey,
    categories = [],
    listingFields = [],
  } = params;
  const values = { ...currentValues };
  const notes = {};

  const fill = (name, value, confidence) => {
    if (isEmpty(value) || !isEmpty(values[name])) {
      return;
    }
    values[name] = value;
    notes[name] = { value, confidence };
  };

  // The item or set number printed in the photos wins over a different number already in the
  // form, for example an earlier guess kept from before a refresh (CapeSwap, Dec 2026: a box
  // printed "76348" stayed listed as set 76131). The seller sees the AI mark on what changed.
  const printedNumber = suggestion.printedNumber;
  const printed = Array.isArray(suggestion.printedNumbers) ? suggestion.printedNumbers : [];
  if (printedNumber) {
    const replace = (name, value, confidence) => {
      values[name] = value;
      notes[name] = { value, confidence };
    };
    ['title', 'description'].forEach(name => {
      const better = suggestion[name];
      const current = values[name];
      if (better && !isEmpty(current) && numbersNotPrinted(current, printed).length > 0) {
        replace(name, better.value, better.confidence);
      }
    });
    const numberField = listingFields.find(f => f.key === 'itemNumber');
    const numberName = numberField
      ? `${numberField.scope === 'private' ? 'priv' : 'pub'}_itemNumber`
      : null;
    if (numberName && !isEmpty(values[numberName]) && !isPrinted(values[numberName], printed)) {
      replace(numberName, printedNumber, 'high');
    }
  }

  if (suggestion.title) {
    fill('title', suggestion.title.value, suggestion.title.confidence);
  }
  if (suggestion.description) {
    fill('description', suggestion.description.value, suggestion.description.confidence);
  }

  const path = suggestion.category?.path || [];
  const categoryChosen = !isEmpty(values[`${categoryKey}1`]);
  if (!categoryChosen && path.length > 0 && isKnownCategoryPath(categories, path)) {
    path.forEach((id, i) => fill(`${categoryKey}${i + 1}`, id, suggestion.category.confidence));
  }

  Object.entries(suggestion.fields || {}).forEach(([key, field]) => {
    const config = listingFields.find(f => f.key === key);
    if (!config || !field) {
      return;
    }
    const name = config.scope === 'private' ? `priv_${key}` : `pub_${key}`;
    const isOption = o => (config.enumOptions || []).some(e => `${e.option}` === `${o}`);
    const fits =
      config.schemaType === 'enum'
        ? isOption(field.value)
        : config.schemaType === 'multi-enum'
        ? Array.isArray(field.value) && field.value.every(isOption)
        : true;
    if (fits) {
      fill(name, field.value, field.confidence);
    }
  });

  return { values, notes };
};

/**
 * The translation id of the friendly message for a failure code from the server.
 *
 * @param {string} error the code
 * @param {'snap'|'import'|'ask'} feature
 */
export const aiErrorMessageId = (error, feature = 'snap') => {
  switch (error) {
    case 'limit-day':
      return `HeroDrop.ai.error.limitDay.${feature}`;
    case 'limit-minute':
      return 'HeroDrop.ai.error.limitMinute';
    case 'login':
      return 'HeroDrop.ai.error.login';
    case 'bad-request':
      return `HeroDrop.ai.error.badRequest.${feature}`;
    case 'timeout':
      return 'HeroDrop.ai.error.timeout';
    case 'off':
      return 'HeroDrop.ai.error.off';
    case 'bad-file':
      return 'HeroDrop.ai.error.badFile';
    case 'empty-file':
      return 'HeroDrop.ai.error.emptyFile';
    case 'expired':
      return 'HeroDrop.ai.error.expired';
    case 'not-found':
      return 'HeroDrop.ai.error.notFound';
    default:
      return 'HeroDrop.ai.error.failed';
  }
};

const isBlank = value =>
  value == null ||
  (typeof value === 'string' && !value.trim()) ||
  (Array.isArray(value) && value.length === 0);

/**
 * What an imported eBay draft still needs, worked out from the draft as it is now (so a step
 * the seller has done drops off the list). Pure, so it can be tested.
 *
 * @param {Object} listing an own listing with its images (from denormalisedResponseEntities)
 * @param {string} categoryKey e.g. 'categoryLevel'
 * @returns {Array<string>} in order: 'photos', 'condition', 'setPrice' or 'price', 'category',
 *   'description', and 'field:<key>' for each required item detail still empty
 */
export const ebayDraftToFix = (listing, categoryKey = 'categoryLevel') => {
  const { description, price, publicData = {}, privateData = {} } = listing?.attributes || {};
  const ai = privateData?.capeswapAi || {};
  const reviewed = ai.needsReview === false;
  const stored = Array.isArray(ai.toFix) ? ai.toFix : [];
  const toFix = [];
  if (!(listing?.images || []).length) {
    toFix.push('photos');
  }
  if (!reviewed) {
    toFix.push('condition');
  }
  if (!price) {
    toFix.push('setPrice');
  } else if (!reviewed) {
    toFix.push('price');
  }
  if (isBlank(publicData[`${categoryKey}1`])) {
    toFix.push('category');
  }
  if (isBlank(description)) {
    toFix.push('description');
  }
  stored
    .filter(item => typeof item === 'string' && item.startsWith('field:'))
    .filter(item => isBlank(publicData[item.slice('field:'.length)]))
    .forEach(item => toFix.push(item));
  return toFix;
};

/**
 * Is this own listing a draft made from the seller's eBay file?
 */
export const isEbayDraft = listing =>
  listing?.attributes?.state === 'draft' &&
  listing?.attributes?.privateData?.capeswapAi?.source === 'ebay';
