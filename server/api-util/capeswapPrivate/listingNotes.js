/**
 * CapeSwap private notes on a listing: reports, and what the checks and the team wrote down.
 *
 * Everyone can read a listing's metadata, signed in or not, also when the listing is closed. The
 * listing's privateData can be read and changed by its seller. Neither is a place for "someone
 * reported this" or "looks like a copy of that listing". So these notes are sealed (AES-256-GCM,
 * with a key made from the server's Integration API secret) and only this server can open them:
 *
 *   metadata.capeswapReview              { state: 'open', closedByReview: true }   what is left
 *   metadata.capeswapNote<16 letters>    the whole note, sealed
 *   privateData.editionReviewReason      why the team kept it closed, for the seller only
 *
 * The 16 letters are different for every listing and every note, so they don't say which note it
 * is, and the text is filled up to full blocks, so its length says little.
 *
 * It happens inside the Integration API client (capeswapSellerStats/integrationClient.js), for
 * every read and every save. The rest of the server reads and writes metadata.capeswapReview,
 * metadata.capeswapReports and so on as if they were whole. A new private note only needs a line
 * in PUBLIC_PARTS.
 *
 * Notes from before December 2026 are whole in metadata. They are read as they are, and sealed at
 * the next save; move.js seals the others.
 *
 * If SHARETRIBE_INTEGRATION_CLIENT_SECRET is changed, older notes can't be opened any more. What
 * is left in metadata still counts: a listing stays open or closed as it was.
 */
const crypto = require('crypto');
const { codeOf, isObject, stableText } = require('./codes');

const SEALED_PREFIX = 'capeswapNote';
const VERSION = 'v1';
const BLOCK = 256;

const orNull = value => (Object.keys(value).length > 0 ? value : null);

// The part of each note that the listing's page needs, which everyone may read. null: nothing.
const PUBLIC_PARTS = {
  // Block and report, "Report this listing" (capeswapListingReports.js)
  capeswapReports: () => null,
  // The checks and the team's decision (capeswapReview/flags.js). That a price is far below
  // retail can be seen by anyone, and the seller's page says so.
  capeswapReview: ({ state, closedByReview, flags }) =>
    ['open', 'kept-closed'].includes(state)
      ? {
          state,
          closedByReview: closedByReview === true,
          ...(state === 'open' && Array.isArray(flags) && flags.some(f => f?.kind === 'low-price')
            ? { flags: [{ kind: 'low-price' }] }
            : {}),
        }
      : null,
  // Edition Number Guard, CapeSwap History (capeswapFirsts/editionGuard.js, listingGuards.js)
  editionReview: ({ status, kind, closedByReview }) =>
    ['pending', 'rejected'].includes(status)
      ? {
          status,
          closedByReview: closedByReview === true,
          ...(kind === 'history' ? { kind } : {}),
        }
      : null,
  // The certificate check (capeswapLaunchBasics/certGuard.js)
  certReview: ({ status, closedByReview }) =>
    ['pending', 'rejected'].includes(status)
      ? { status, closedByReview: closedByReview === true }
      : null,
  // Family Mode's check (capeswapFirsts/listingGuards.js): metadata.matureFlag has the answer
  matureReview: () => null,
  // Photo proof waiting for the team (capeswapOneTap/photoProof.js)
  photoProofPending: ({ imageId }) => orNull(imageId ? { imageId } : {}),
};

// The team's reason, which the seller reads on "Your listings": note => key in privateData
const SELLER_REASONS = { editionReview: 'editionReviewReason', certReview: 'certReviewReason' };

const isSaved = value => value !== null && value !== undefined;

const publicPartOf = (key, value) => (isObject(value) ? PUBLIC_PARTS[key](value) : null);

const isSame = (a, b) => stableText(a) === stableText(b);

const idTextOf = id =>
  `${(id && typeof id === 'object' ? id.uuid || id.id : id) || ''}`.toLowerCase();

const sealedKeyOf = (env, listingId, key) =>
  `${SEALED_PREFIX}${codeOf(env, `capeswap-listing-note-name:${idTextOf(listingId)}:${key}`).slice(
    0,
    16
  )}`;

const cipherKeyOf = env => Buffer.from(codeOf(env, 'capeswap-listing-note-key'), 'hex');
// A sealed note only opens on its own listing, as its own kind
const boundTo = (listingId, key) => Buffer.from(`${idTextOf(listingId)}:${key}`);

const seal = (env, listingId, key, value) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', cipherKeyOf(env), iv);
  cipher.setAAD(boundTo(listingId, key));
  const text = Buffer.from(JSON.stringify(value));
  // Spaces at the end change nothing for JSON
  const full = Buffer.concat([text, Buffer.alloc((BLOCK - (text.length % BLOCK)) % BLOCK, ' ')]);
  const sealed = Buffer.concat([cipher.update(full), cipher.final()]);
  return [VERSION, iv, cipher.getAuthTag(), sealed]
    .map(part => (Buffer.isBuffer(part) ? part.toString('base64') : part))
    .join('.');
};

// null when it can't be opened: made with another secret, or changed
const open = (env, listingId, key, text) => {
  const [version, iv, tag, sealed] = `${text}`.split('.');
  if (version !== VERSION || !iv || !tag || !sealed) {
    return null;
  }
  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      cipherKeyOf(env),
      Buffer.from(iv, 'base64'),
      { authTagLength: 16 }
    );
    decipher.setAAD(boundTo(listingId, key));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    const full = Buffer.concat([decipher.update(Buffer.from(sealed, 'base64')), decipher.final()]);
    return JSON.parse(full.toString());
  } catch (e) {
    return null;
  }
};

/**
 * What is sent to listings/update, with every private note in it sealed.
 *
 * @param {Object} env
 * @param {Object} body { id, metadata, ... }
 * @returns {Object} body itself when there is no private note in it
 */
const sealListingUpdate = (env, body) => {
  const keys = Object.keys(PUBLIC_PARTS).filter(key => body?.metadata?.[key] !== undefined);
  if (keys.length === 0) {
    return body;
  }
  const metadata = { ...body.metadata };
  const privateData = {};
  keys.forEach(key => {
    const value = body.metadata[key];
    metadata[key] = publicPartOf(key, value);
    metadata[sealedKeyOf(env, body.id, key)] = isSaved(value)
      ? seal(env, body.id, key, value)
      : null;
    if (SELLER_REASONS[key]) {
      privateData[SELLER_REASONS[key]] =
        value?.status === 'rejected' && value.reason ? value.reason : null;
    }
  });
  return {
    ...body,
    metadata,
    ...(Object.keys(privateData).length > 0
      ? { privateData: { ...(body.privateData || {}), ...privateData } }
      : {}),
  };
};

const openListing = (env, listing) => {
  const saved = listing.attributes?.metadata;
  if (!saved || !Object.keys(saved).some(key => key.startsWith(SEALED_PREFIX))) {
    return listing;
  }
  const metadata = { ...saved };
  Object.keys(PUBLIC_PARTS).forEach(key => {
    const sealedKey = sealedKeyOf(env, listing.id, key);
    const value = sealedKey in saved ? open(env, listing.id, key, saved[sealedKey]) : null;
    delete metadata[sealedKey];
    // An older version of the site, back for a while, writes the note itself and leaves the
    // sealed one behind: then the two don't belong together, and what is in metadata is newer
    if (value !== null && isSame(publicPartOf(key, value), saved[key])) {
      metadata[key] = value;
    }
  });
  return { ...listing, attributes: { ...listing.attributes, metadata } };
};

const openResource = (env, resource) => {
  if (Array.isArray(resource)) {
    return resource.map(r => openResource(env, r));
  }
  if (resource?.type === 'listing') {
    return openListing(env, resource);
  }
  // An event carries the listing as it was at that moment
  if (resource?.type === 'event' && resource.attributes?.resource?.type === 'listing') {
    const { attributes } = resource;
    return {
      ...resource,
      attributes: { ...attributes, resource: openListing(env, attributes.resource) },
    };
  }
  return resource;
};

/**
 * An answer of the Integration API, with every sealed note of every listing in it opened.
 */
const openAnswer = (env, answer) =>
  answer && typeof answer === 'object'
    ? {
        ...answer,
        ...(answer.data ? { data: openResource(env, answer.data) } : {}),
        ...(answer.included ? { included: openResource(env, answer.included) } : {}),
      }
    : answer;

/**
 * The private notes that are still whole in a listing's metadata: { [key]: value }, or null when
 * there are none.
 *
 * @param {Object} listing as Sharetribe has it, not opened (client.getAsSaved)
 */
const publicNotesOf = listing => {
  const metadata = listing?.attributes?.metadata || {};
  const left = Object.keys(PUBLIC_PARTS).filter(
    key => isSaved(metadata[key]) && !isSame(publicPartOf(key, metadata[key]), metadata[key])
  );
  return left.length === 0
    ? null
    : left.reduce((all, key) => ({ ...all, [key]: metadata[key] }), {});
};

module.exports = {
  PUBLIC_PARTS,
  SEALED_PREFIX,
  SELLER_REASONS,
  openAnswer,
  publicNotesOf,
  sealListingUpdate,
};
