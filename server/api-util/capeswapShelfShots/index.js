/**
 * CapeSwap Shelf shot reviews (22 features, 22).
 *
 * After an order is done and the buyer has left their review, the buyer can add up to 2 photos
 * of the item on their shelf. The photos wait on /admin until the owner approves them. Then
 * they show on the seller's shop and in the "Fresh on shelves" row on the home page.
 *
 * Where things are kept (no outside storage):
 *
 *   - The photos: Sharetribe keeps them in the buyer's "photo holder", a draft listing that is
 *     never published (src/util/capeswapPhotoHolder.js). Only the buyer and this server can
 *     read a draft, so nobody sees the photos before they are approved.
 *   - Waiting for approval: one short line in the admin inbox (IDs and public names only). The
 *     photos are read from the holder each time the admin page opens.
 *   - Approved: the photo's address, the two public names and the item's title, in the
 *     seller's user metadata (capeswapShelfShots, newest first, 12 at most) and in the
 *     server's notebook for the home page row (capeswapFreshOnShelves, 24 at most). Only this
 *     server can write either, so nobody can approve their own photos.
 *   - The order's metadata says where the buyer's photos stand:
 *     capeswapShelfShots: { status: 'waiting'|'approved'|'rejected', count, at }.
 */
const configFeatures22 = require('../../../src/config/configFeatures22');
const inbox = require('../capeswapSafety/inbox');

const SHOTS_KEY = 'capeswapShelfShots';
const FRESH_KEY = 'capeswapFreshOnShelves';
const HOLDER_KEY = 'capeswapHolder';
const HOLDER_KIND = 'shelf-shot';
const STATUS_WAITING = 'waiting';
const STATUS_APPROVED = 'approved';
const STATUS_REJECTED = 'rejected';

// A square tile for the shop and the home page, and the whole photo for the admin page
const TILE_VARIANT = 'square-small2x';
const FULL_VARIANT = 'scaled-medium';
const PHOTO_HOST = 'https://sharetribe.imgix.net/';
const MAX_PER_SELLER = 12;
const FRESH_KEPT = 24;
const MAX_TITLE = 80;
const FRESH_CACHE_MS = 60 * 1000;
const CUSTOMER_REVIEWS = ['transition/review-1-by-customer', 'transition/review-2-by-customer'];

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid : ref) || null;
const isPhotoUrl = url => typeof url === 'string' && url.startsWith(PHOTO_HOST);
const shortTitle = text =>
  `${text || ''}`
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TITLE);

const log = fields =>
  // eslint-disable-next-line no-console
  console.log(JSON.stringify({ capeswap: 'shelf-shots', ...fields }));

const showOrNull = async (client, path, query) => {
  try {
    return await client.get(path, query);
  } catch (e) {
    if (e?.status === 404) {
      return null;
    }
    throw e;
  }
};

/**
 * A photo holder with its photos, or null when it is gone.
 *
 * @returns {Promise<{ authorId, state, publicData, photos: Array<{ url, full }> }|null>}
 */
const readHolder = async (client, holderId) => {
  const res = await showOrNull(client, 'listings/show', {
    id: holderId,
    include: 'author,images',
    'fields.image': `variants.${TILE_VARIANT},variants.${FULL_VARIANT}`,
  });
  const data = res?.data;
  if (!data?.attributes) {
    return null;
  }
  const included = res.included || [];
  const photos = (data.relationships?.images?.data || [])
    .map(ref => included.find(i => i?.type === 'image' && idOf(i.id) === idOf(ref.id)))
    .map(image => ({
      url: image?.attributes?.variants?.[TILE_VARIANT]?.url,
      full: image?.attributes?.variants?.[FULL_VARIANT]?.url,
    }))
    .filter(photo => isPhotoUrl(photo.url))
    .map(photo => ({ url: photo.url, full: isPhotoUrl(photo.full) ? photo.full : photo.url }));
  return {
    authorId: idOf(data.relationships?.author?.data?.id),
    state: data.attributes.state,
    publicData: data.attributes.publicData || {},
    photos,
  };
};

const shotsStatusOf = tx => {
  const saved = tx?.attributes?.metadata?.[SHOTS_KEY];
  return saved && typeof saved === 'object' ? saved.status || null : null;
};

const markOrder = (client, transactionId, status, count, now) =>
  client.post('transactions/update_metadata', {
    id: transactionId,
    metadata: { [SHOTS_KEY]: { status, count, at: now.toISOString() } },
  });

const pointerId = transactionId => inbox.entryId('shot', transactionId);

/**
 * The buyer sends photos for an order. Checks, all on the server: the order is the buyer's,
 * the buyer has left their review, no photos were sent for it before (unless they were
 * turned down), and the holder is the buyer's own draft with 1 or 2 photos.
 *
 * @returns {Promise<{ ok: true, count }|{ ok: false, error }>}
 *   error: 'not-found' | 'no-review' | 'already' | 'bad-photos'
 */
const submitShots = async ({
  client,
  keeper,
  userId,
  transactionId,
  holderId,
  now = new Date(),
}) => {
  const shown = await showOrNull(client, 'transactions/show', {
    id: transactionId,
    include: 'customer,provider,listing',
  });
  const tx = shown?.data;
  const customerId = idOf(tx?.relationships?.customer?.data?.id);
  const providerId = idOf(tx?.relationships?.provider?.data?.id);
  // To anyone but the buyer the order doesn't exist
  if (!tx || customerId !== userId || !providerId) {
    return { ok: false, error: 'not-found' };
  }
  const transitions = (tx.attributes?.transitions || []).map(t => t?.transition);
  if (!transitions.some(t => CUSTOMER_REVIEWS.includes(t))) {
    return { ok: false, error: 'no-review' };
  }
  if ([STATUS_WAITING, STATUS_APPROVED].includes(shotsStatusOf(tx))) {
    return { ok: false, error: 'already' };
  }
  const holder = await readHolder(client, holderId);
  const max = configFeatures22.shelfShotsPerReview;
  const isOwnHolder =
    holder &&
    holder.authorId === userId &&
    holder.state === 'draft' &&
    holder.publicData[HOLDER_KEY] === HOLDER_KIND &&
    holder.publicData.transactionId === transactionId;
  if (!isOwnHolder || holder.photos.length < 1 || holder.photos.length > max) {
    return { ok: false, error: 'bad-photos' };
  }
  const included = shown.included || [];
  const find = (type, id) => included.find(i => i?.type === type && idOf(i.id) === id);
  const listingId = idOf(tx.relationships?.listing?.data?.id);
  await inbox.addEntry(keeper, {
    id: pointerId(transactionId),
    k: 'shot',
    at: now.toISOString(),
    tx: transactionId,
    holder: holderId,
    buyer: userId,
    buyerName: inbox.nameOf(find('user', customerId)),
    seller: providerId,
    sellerName: inbox.nameOf(find('user', providerId)),
    listing: listingId,
    title: shortTitle(find('listing', listingId)?.attributes?.title),
  });
  await markOrder(client, transactionId, STATUS_WAITING, holder.photos.length, now);
  log({ event: 'sent', count: holder.photos.length });
  return { ok: true, count: holder.photos.length };
};

/**
 * The waiting photos for the admin page: each inbox line with its photos, newest first.
 * A line whose holder is gone has no photos (the owner can only turn it down).
 */
const waitingShots = async ({ client, entries }) =>
  Promise.all(
    entries.map(async entry => {
      const holder = await readHolder(client, entry.holder).catch(() => null);
      return { ...entry, photos: holder?.photos || [] };
    })
  );

const cleanShots = value =>
  (Array.isArray(value) ? value : []).filter(
    s => s && isPhotoUrl(s.url) && typeof s.tx === 'string'
  );

let freshCache = null; // { at, shots }

/**
 * The owner approves or turns down an order's photos.
 *
 * @param {Object} params
 * @param {Object} params.entry the inbox line
 * @param {'approve'|'reject'} params.action
 * @returns {Promise<{ ok: true, shown? }|{ ok: false, error }>}
 */
const decideShots = async ({ client, keeper, entry, action, now = new Date() }) => {
  if (!['approve', 'reject'].includes(action)) {
    return { ok: false, error: 'bad-request' };
  }
  const leave = () => inbox.removeEntries(keeper, i => i.id === entry.id);
  if (action === 'reject') {
    await markOrder(client, entry.tx, STATUS_REJECTED, 0, now);
    await leave();
    log({ event: 'rejected' });
    return { ok: true };
  }
  const holder = await readHolder(client, entry.holder);
  const photos = (holder?.photos || []).slice(0, configFeatures22.shelfShotsPerReview);
  if (photos.length === 0) {
    // The buyer's photos are gone: nothing to show
    await markOrder(client, entry.tx, STATUS_REJECTED, 0, now);
    await leave();
    return { ok: false, error: 'changed' };
  }
  const shots = photos.map(photo => ({
    url: photo.url,
    tx: entry.tx,
    by: entry.buyerName || '',
    title: entry.title || '',
    listing: entry.listing || null,
    seller: entry.seller,
    shop: entry.sellerName || '',
    at: now.toISOString(),
  }));
  const seller = (await showOrNull(client, 'users/show', { id: entry.seller }))?.data;
  if (seller) {
    const saved = cleanShots(seller.attributes?.profile?.metadata?.[SHOTS_KEY]);
    await client.post('users/update_profile', {
      id: entry.seller,
      metadata: {
        [SHOTS_KEY]: [...shots, ...saved.filter(s => s.tx !== entry.tx)].slice(0, MAX_PER_SELLER),
      },
    });
  }
  await keeper.update(FRESH_KEY, current =>
    [...shots, ...cleanShots(current).filter(s => s.tx !== entry.tx)].slice(0, FRESH_KEPT)
  );
  freshCache = null;
  await markOrder(client, entry.tx, STATUS_APPROVED, shots.length, now);
  await leave();
  log({ event: 'approved', count: shots.length });
  return { ok: true, shown: shots.length };
};

/**
 * Takes an order's approved photos down again, from the seller's shop and the home page row.
 */
const takeDownShots = async ({ client, keeper, transactionId, now = new Date() }) => {
  let sellerId = null;
  await keeper.update(FRESH_KEY, current => {
    const saved = cleanShots(current);
    sellerId = saved.find(s => s.tx === transactionId)?.seller || null;
    return saved.filter(s => s.tx !== transactionId);
  });
  freshCache = null;
  if (!sellerId) {
    // Not in the notebook any more (older than the newest 24): the order says whose shop
    const shown = await showOrNull(client, 'transactions/show', { id: transactionId });
    sellerId = idOf(shown?.data?.relationships?.provider?.data?.id);
  }
  const seller = sellerId ? (await showOrNull(client, 'users/show', { id: sellerId }))?.data : null;
  if (seller) {
    const saved = cleanShots(seller.attributes?.profile?.metadata?.[SHOTS_KEY]);
    if (saved.some(s => s.tx === transactionId)) {
      await client.post('users/update_profile', {
        id: sellerId,
        metadata: { [SHOTS_KEY]: saved.filter(s => s.tx !== transactionId) },
      });
    }
  }
  await markOrder(client, transactionId, STATUS_REJECTED, 0, now).catch(() => null);
  log({ event: 'taken-down' });
  return { ok: true };
};

/**
 * The approved photos, newest first (for the admin page).
 */
const approvedShots = async keeper => cleanShots(await keeper.read(FRESH_KEY, { fresh: true }));

const publicShot = ({ url, by, title, listing, seller }) => ({ url, by, title, listing, seller });

/**
 * The home page row: the newest approved photos, or none while there are fewer than 4.
 * Read from the notebook at most once a minute.
 *
 * @returns {Promise<Array<{ url, by, title, listing, seller }>>}
 */
const freshShots = async ({ keeper, now = Date.now() }) => {
  if (!freshCache || now - freshCache.at > FRESH_CACHE_MS) {
    freshCache = { at: now, shots: cleanShots(await keeper.read(FRESH_KEY)) };
  }
  const { shelfShotsHomeMin, shelfShotsHomeMax } = configFeatures22;
  return freshCache.shots.length >= shelfShotsHomeMin
    ? freshCache.shots.slice(0, shelfShotsHomeMax).map(publicShot)
    : [];
};

// Tests only
const forgetFreshCache = () => {
  freshCache = null;
};

module.exports = {
  SHOTS_KEY,
  FRESH_KEY,
  MAX_PER_SELLER,
  approvedShots,
  decideShots,
  forgetFreshCache,
  freshShots,
  pointerId,
  submitShots,
  takeDownShots,
  waitingShots,
};
