/**
 * CapeSwap one-tap seller tools that work on the listing being edited: shared pieces.
 *
 * The browser sends what the form holds now (the seller may not have saved yet); the server
 * adds the listing's own photos when the listing exists. Only the seller's own listings are
 * read (ownListings.show answers 404 for anyone else's).
 */
const { types } = require('sharetribe-flex-sdk');

const PHOTO_VARIANT = 'scaled-medium';
const MAX_TEXT = 5000;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const text = (value, max = MAX_TEXT) =>
  typeof value === 'string' ? value.replace(/\u0000/g, '').slice(0, max) : '';

/**
 * The form values the browser sent, tidied: only plain text and option values.
 *
 * @param {Object} raw { title, description, listingType, categories: [ids], fields: { key: value } }
 * @param {Object} setup from marketplaceSetup.loadSetup
 * @returns {{ title, description, listingType, categories, fields }}
 */
const readFormValues = (raw, setup) => {
  const r = raw && typeof raw === 'object' ? raw : {};
  const categories = Array.isArray(r.categories)
    ? r.categories.filter(id => typeof id === 'string').slice(0, 4)
    : [];
  const fields = {};
  const sent = r.fields && typeof r.fields === 'object' ? r.fields : {};
  (setup.fields || []).forEach(field => {
    const value = sent[field.key];
    if (value == null || value === '') {
      return;
    }
    if (Array.isArray(value)) {
      fields[field.key] = value.filter(v => typeof v === 'string').slice(0, 20);
    } else if (['string', 'number', 'boolean'].includes(typeof value)) {
      fields[field.key] = typeof value === 'string' ? text(value, 500) : value;
    }
  });
  return {
    title: text(r.title, 200),
    description: text(r.description),
    listingType: typeof r.listingType === 'string' ? r.listingType.slice(0, 80) : null,
    categories,
    fields,
  };
};

/**
 * The listing's photo addresses, for the AI to look at. Empty for a new listing.
 *
 * @param {Object} sdk the seller's SDK
 * @param {string?} listingId
 * @param {number} max
 * @returns {Promise<{ found: boolean, photoUrls: Array<string>, listing: Object|null }>}
 */
const ownListingPhotos = async (sdk, listingId, max = 4) => {
  if (!listingId) {
    return { found: true, photoUrls: [], listing: null };
  }
  if (typeof listingId !== 'string' || !UUID_PATTERN.test(listingId)) {
    return { found: false, photoUrls: [], listing: null };
  }
  try {
    const response = await sdk.ownListings.show({
      id: new types.UUID(listingId),
      include: ['images'],
      'fields.image': [`variants.${PHOTO_VARIANT}`],
      'limit.images': max,
    });
    const data = response?.data?.data;
    const included = response?.data?.included || [];
    const byId = new Map(included.map(i => [`${i.type}/${i.id?.uuid}`, i]));
    const photoUrls = (data?.relationships?.images?.data || [])
      .map(ref => byId.get(`image/${ref.id?.uuid}`)?.attributes?.variants?.[PHOTO_VARIANT]?.url)
      .filter(url => typeof url === 'string' && /^https:\/\//.test(url))
      .slice(0, max);
    return { found: !!data, photoUrls, listing: data || null };
  } catch (e) {
    return { found: false, photoUrls: [], listing: null };
  }
};

const photoBlocks = urls => urls.map(url => ({ type: 'image', source: { type: 'url', url } }));

/**
 * A photo the seller just took in the browser (base64), checked: JPEG, PNG or WebP, at most
 * about 5 MB.
 */
const readPhoto = photo => {
  const mediaType = photo?.mediaType;
  const data = photo?.data;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mediaType)) {
    return null;
  }
  if (typeof data !== 'string' || data.length < 100 || data.length > 7 * 1024 * 1024) {
    return null;
  }
  if (!/^[A-Za-z0-9+/=]+$/.test(data.slice(0, 200))) {
    return null;
  }
  return { mediaType, data };
};

const base64Block = photo => ({
  type: 'image',
  source: { type: 'base64', media_type: photo.mediaType, data: photo.data },
});

const nullable = schema => ({ anyOf: [schema, { type: 'null' }] });

module.exports = {
  readFormValues,
  ownListingPhotos,
  photoBlocks,
  readPhoto,
  base64Block,
  nullable,
  PHOTO_VARIANT,
  UUID_PATTERN,
};
