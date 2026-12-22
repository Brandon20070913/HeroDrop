/**
 * CapeSwap Reused photo catcher (feature 8). No AI.
 *
 * When a listing is published or its photos change, each photo gets a visual fingerprint
 * (photoFingerprint.js), saved in the listing's metadata (only the marketplace can write it):
 *
 *   capeswapPhotoPrints: { v: 1, images: { '<image id>': '<16 hex characters>' | '' } }
 *
 * ('' means the photo couldn't be read; it isn't tried again.) The fingerprints are compared
 * with those of every other seller's listing, open, waiting for approval or closed (a sold
 * item's photos are the ones most often copied). A close match is flagged on /admin/review
 * with both listings side by side. By itself this check never closes a listing. The same seller
 * using their own photos again is fine, and a pair the owner already looked at is not flagged
 * again.
 *
 * With the protection suite's edition lock (PROTECT_EDITION_LOCK) the listing is closed until the
 * team has looked, also when an earlier look only flagged it. A listing that was for sale before
 * the lock was switched on is flagged and stays open, until its seller changes the price or the
 * photos (capeswapProtection/existingListings.js).
 *
 * Listings published before this check was switched on get their fingerprints a few at a time,
 * each time the list of fingerprints is read again (every 10 minutes at most).
 *
 * At launch size, reading every listing's fingerprints is quick and the list is kept in memory
 * for 10 minutes. Once there are thousands of listings, move the fingerprints to a small
 * database (one row per photo: listing, seller, fingerprint), and look up close matches there
 * instead of reading every listing (see listingScan.js).
 */
const flags = require('./flags');
const reviewStore = require('./reviewStore');
const { scanListings, includedLookup, imagesOf, idOf } = require('./listingScan');
const { fingerprintJpeg, isSamePhoto } = require('./photoFingerprint');
const { isLeftAlone } = require('../capeswapProtection/existingListings');
const { isProtectionOn } = require('../capeswapProtection/settings');

const PRINTS_KEY = 'capeswapPhotoPrints';
const VERSION = 1;
const VARIANT = 'scaled-small';
const MAX_PHOTOS = 12;
const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
const PHOTO_TIMEOUT_MS = 10 * 1000;
const INDEX_MS = 10 * 60 * 1000;
const BACKFILL_PER_INDEX = 10;
const MAX_MATCHED_LISTINGS = 3;
const COLLECTION_LISTING_TYPE = 'capeswap-collection';
const CHECKED_STATES = ['published', 'pendingApproval'];
const INDEXED_STATES = 'published,pendingApproval,closed';

let index = null; // { at, entries: Map(listingId => entry) }
let building = null;

const log = entry => {
  // Listing IDs and counts only. Never a person's details.
  console.log(`[capeswap-photo-reuse] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * Downloads one listing photo (a small JPEG from Sharetribe's image service).
 *
 * @returns {Promise<Buffer|null>}
 */
const downloadPhoto = async url => {
  if (typeof url !== 'string' || !/^https:\/\//.test(url)) {
    return null;
  }
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS) });
    if (!res.ok) {
      return null;
    }
    const size = parseInt(res.headers.get('content-length'), 10);
    if (Number.isFinite(size) && size > MAX_PHOTO_BYTES) {
      return null;
    }
    const data = Buffer.from(await res.arrayBuffer());
    return data.length <= MAX_PHOTO_BYTES ? data : null;
  } catch (e) {
    return null;
  }
};

let fetchPhoto = downloadPhoto;

/**
 * A listing's saved fingerprints: { imageId: hex or '' }
 */
const printsOf = metadata => {
  const raw = metadata && metadata[PRINTS_KEY];
  return raw && raw.v === VERSION && raw.images && typeof raw.images === 'object' ? raw.images : {};
};

const hasPrints = metadata => {
  const raw = metadata && metadata[PRINTS_KEY];
  return !!raw && raw.v === VERSION;
};

/**
 * Fingerprints for a listing's photos: the saved ones, and new ones for new photos.
 *
 * @param {Array<{ id, url }>} photos
 * @param {Object} saved { imageId: hex }
 * @returns {Promise<{ prints: Object, changed: boolean }>}
 */
const fingerprintPhotos = async (photos, saved) => {
  const prints = {};
  let changed = false;
  for (const photo of photos.slice(0, MAX_PHOTOS)) {
    if (typeof saved[photo.id] === 'string') {
      prints[photo.id] = saved[photo.id];
    } else {
      changed = true;
      const data = await fetchPhoto(photo.url);
      prints[photo.id] = (data && fingerprintJpeg(data)) || '';
    }
  }
  if (Object.keys(saved).some(id => !(id in prints))) {
    changed = true;
  }
  return { prints, changed };
};

const savePrints = (client, listingId, prints) =>
  client.post('listings/update', {
    id: listingId,
    metadata: { [PRINTS_KEY]: { v: VERSION, images: prints } },
  });

/**
 * The other listings this listing was already flagged with, or approved with, for reused
 * photos. Those pairs are not flagged again.
 */
const pairsOf = (metadata, { approvedOnly = false } = {}) => {
  const review = flags.reviewOf(metadata);
  const ids = new Set();
  const add = f => {
    if (f && f.kind === 'photo-reuse' && typeof f.otherListingId === 'string') {
      ids.add(f.otherListingId);
    }
  };
  const isWaiting = review.state === flags.STATE_OPEN || review.state === flags.STATE_KEPT_CLOSED;
  if (isWaiting && !approvedOnly) {
    review.flags.forEach(add);
  }
  (review.approvedFlags || []).forEach(add);
  return ids;
};

const entryOf = (listing, prints) => ({
  authorId: idOf(listing.relationships?.author?.data?.id),
  title: listing.attributes?.title || '',
  prints,
  pairs: pairsOf(listing.attributes?.metadata),
});

const isCollectionItem = listing =>
  listing?.attributes?.publicData?.listingType === COLLECTION_LISTING_TYPE;

/**
 * Reads every listing's fingerprints (and makes a few missing ones).
 */
const buildIndex = async (client, now) => {
  const { data, included } = await scanListings(client, {
    states: INDEXED_STATES,
    include: 'author,images',
    'fields.image': `variants.${VARIANT}`,
    'limit.images': MAX_PHOTOS,
  });
  const lookup = includedLookup(included);
  const entries = new Map();
  let backfilled = 0;
  for (const listing of data) {
    const id = idOf(listing.id);
    if (!id || isCollectionItem(listing)) {
      continue;
    }
    const metadata = listing.attributes?.metadata;
    let prints = printsOf(metadata);
    if (!hasPrints(metadata) && backfilled < BACKFILL_PER_INDEX) {
      backfilled += 1;
      const result = await fingerprintPhotos(imagesOf(listing, lookup, VARIANT), {});
      prints = result.prints;
      try {
        await savePrints(client, id, prints);
      } catch (e) {
        // Tried again next time
      }
    }
    entries.set(id, entryOf(listing, prints));
  }
  log({ event: 'index', listings: entries.size, backfilled });
  return { at: now, entries };
};

const getIndex = async (client, now) => {
  if (index && now - index.at < INDEX_MS) {
    return index;
  }
  if (!building) {
    building = buildIndex(client, now)
      .then(built => {
        index = built;
        return built;
      })
      .finally(() => {
        building = null;
      });
  }
  return building;
};

/**
 * The other sellers' listings with a photo that matches one of this listing's.
 *
 * @returns {Array<{ otherListingId, title, mine: Array<string>, theirs: Array<string> }>}
 */
const findMatches = (listingId, me, entries) => {
  const found = new Map();
  entries.forEach((other, otherId) => {
    if (otherId === listingId || !other.authorId || !me.authorId) {
      return;
    }
    if (other.authorId === me.authorId || me.pairs.has(otherId) || other.pairs.has(listingId)) {
      return;
    }
    Object.entries(me.prints).forEach(([myImage, myPrint]) => {
      Object.entries(other.prints).forEach(([theirImage, theirPrint]) => {
        if (isSamePhoto(myPrint, theirPrint)) {
          const match = found.get(otherId) || {
            otherListingId: otherId,
            title: other.title,
            mine: [],
            theirs: [],
          };
          if (!match.mine.includes(myImage)) {
            match.mine.push(myImage);
          }
          if (!match.theirs.includes(theirImage)) {
            match.theirs.push(theirImage);
          }
          found.set(otherId, match);
        }
      });
    });
  });
  return [...found.values()]
    .sort((a, b) => b.mine.length - a.mine.length)
    .slice(0, MAX_MATCHED_LISTINGS);
};

/**
 * Checks one listing's photos against every other seller's.
 *
 * @param {Object} params
 * @param {Object} params.client the Integration API client
 * @param {string} params.listingId
 * @returns {Promise<{ skipped?: string, matched: number }>}
 */
const checkPhotoReuse = async ({ client, listingId, now = Date.now() }) => {
  const shown = await client.get('listings/show', {
    id: listingId,
    include: 'author,images',
    'fields.image': `variants.${VARIANT}`,
    'limit.images': MAX_PHOTOS,
  });
  const listing = shown?.data;
  if (!listing) {
    return { skipped: 'not-found', matched: 0 };
  }
  if (isCollectionItem(listing)) {
    return { skipped: 'collection', matched: 0 };
  }
  if (!CHECKED_STATES.includes(listing.attributes?.state)) {
    return { skipped: 'not-live', matched: 0 };
  }
  const lookup = includedLookup(shown.included);
  const saved = printsOf(listing.attributes?.metadata);
  const { prints, changed } = await fingerprintPhotos(imagesOf(listing, lookup, VARIANT), saved);
  if (changed) {
    await savePrints(client, listingId, prints);
  }

  const { entries } = await getIndex(client, now);
  const me = entryOf(listing, prints);
  entries.set(listingId, me);

  // With the edition lock, a listing that was flagged but is still for sale is looked at again
  const lockOn = isProtectionOn('editionLock');
  const review = flags.reviewOf(listing.attributes?.metadata);
  const isFlaggedOnly = review.state === flags.STATE_OPEN && !review.closedByReview;
  const looked =
    lockOn && isFlaggedOnly
      ? { ...me, pairs: pairsOf(listing.attributes?.metadata, { approvedOnly: true }) }
      : me;
  const found = findMatches(listingId, looked, entries);
  const holds =
    lockOn &&
    found.length > 0 &&
    !(await isLeftAlone({ client, listingId, rule: 'editionLock', now }));
  const matches = holds ? found : found.filter(match => !me.pairs.has(match.otherListingId));
  for (const match of matches) {
    const count = match.mine.length;
    await reviewStore.flagListing({
      client,
      listingId,
      flag: {
        kind: 'photo-reuse',
        reason: `${count} ${
          count === 1 ? 'photo looks' : 'photos look'
        } the same as in another seller's listing: ${match.title}`,
        otherListingId: match.otherListingId,
        imageIds: [...match.mine, ...match.theirs],
      },
      // The protection suite's edition lock holds the listing until the team has looked
      close: holds,
    });
    me.pairs.add(match.otherListingId);
  }
  log({ event: 'checked', listingId, photos: Object.keys(prints).length, matched: matches.length });
  return { matched: matches.length };
};

// Tests only
const setPhotoFetcherForTests = fn => {
  fetchPhoto = fn || downloadPhoto;
};
const clearForTests = () => {
  index = null;
  building = null;
};

module.exports = {
  checkPhotoReuse,
  fingerprintPhotos,
  findMatches,
  printsOf,
  PRINTS_KEY,
  setPhotoFetcherForTests,
  clearForTests,
};
