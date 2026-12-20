/**
 * CapeSwap sealed item protection: reading an order for the claims pages, and the small writes
 * every claims route shares. Everything goes through the Integration API (only this server can
 * write order metadata). See server/api/capeswapClaims.js for the routes.
 */
const settings = require('../../../src/config/configSealedProtection');
const claimsCore = require('../../../src/util/capeswapClaimsCore');
const sealedCore = require('../../../src/util/capeswapSealedCore');
const pauseCore = require('../../../src/util/capeswapBuyerPauseCore');
const { idOf } = require('../capeswapFirsts/integration');
const storage = require('../capeswapFirsts/privateStorage');
const { fromVersion } = require('./switches');

const K = settings.keys;
const DAY_MS = 24 * 60 * 60 * 1000;
// The staging test copy (minutes instead of days): its version number, when staging has one
const TEST_VERSION_SETTING = 'CLAIMS_TEST_PROCESS_VERSION';
// make-claims-process.js: one day is 3 minutes in the test copy
const TEST_DAY_MS = 3 * 60 * 1000;

const log = entry => {
  // What happened only. Never a person, a link or a tracking number.
  console.log(`[capeswap-claims] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const includedLookup = included => {
  const map = new Map();
  (included || []).forEach(r => map.set(`${r.type}/${idOf(r.id)}`, r));
  return map;
};

/**
 * One order with its listing, buyer and seller, through the Integration API.
 *
 * @returns {Promise<{ tx, listing, customerId, providerId }|null>}
 */
const loadOrder = async (client, transactionId) => {
  const shown = await client.get('transactions/show', {
    id: transactionId,
    include: 'customer,provider,listing',
  });
  const tx = shown?.data;
  if (!tx) {
    return null;
  }
  const lookup = includedLookup(shown?.included);
  const listingId = idOf(tx.relationships?.listing?.data?.id);
  return {
    tx,
    listing: listingId ? lookup.get(`listing/${listingId}`) || null : null,
    customerId: idOf(tx.relationships?.customer?.data?.id),
    providerId: idOf(tx.relationships?.provider?.data?.id),
  };
};

const roleOf = (order, who) =>
  order.customerId === who.userId
    ? claimsCore.CUSTOMER
    : order.providerId === who.userId
    ? claimsCore.PROVIDER
    : who.isAdmin
    ? 'admin'
    : null;

const isClaimsOrderTx = (tx, env = process.env) =>
  claimsCore.isClaimsOrder(tx?.attributes, fromVersion(env));

/**
 * Is this a sealed order? The buyer's checkout "yes" is saved on the order; an order without it
 * goes by the listing as it is now.
 */
const isSealedOrder = (tx, listing) =>
  tx?.attributes?.metadata?.[K.sealedAck]?.sealed === true ||
  sealedCore.isFactorySealed(listing?.attributes?.publicData);

const hasEditionOf = listing => Number.isFinite(listing?.attributes?.publicData?.editionNumber);

const isPickupOrder = tx => tx?.attributes?.protectedData?.deliveryMethod === 'pickup';

/**
 * How long a "day" is for this order's timers: 3 minutes on the staging test copy.
 */
const dayMsOf = (tx, env = process.env) => {
  const test = claimsCore.fromVersionOf(env[TEST_VERSION_SETTING]);
  return test && tx?.attributes?.processVersion === test ? TEST_DAY_MS : DAY_MS;
};

const metadataOf = tx => tx?.attributes?.metadata || {};

const writeMetadata = (client, transactionId, metadata) =>
  client.post('transactions/update_metadata', { id: transactionId, metadata });

const runOperatorStep = (client, transactionId, transition) =>
  client.post('transactions/transition', { id: transactionId, transition, params: {} });

const linkOf = key => (key ? storage.privatePhotoLink(key) : null);

/**
 * What one person may see of an order's claim evidence.
 *   buyer   the box photos, their own claim and video, the label, the return tracking, and
 *           whether the seller said it matches
 *   seller  the box photos, the claim's reason, the label, the return tracking and their check
 *   admin   everything
 */
const evidenceOf = ({ tx, listing }, role, env = process.env) => {
  const meta = metadataOf(tx);
  const sealed = isSealedOrder(tx, listing);
  const box = meta[K.boxPhotos] || {};
  const boxState = sealedCore.boxPhotosStateOf(box, { hasEdition: hasEditionOf(listing) });
  const isAdmin = role === 'admin';
  const isBuyer = role === claimsCore.CUSTOMER;
  const claim = meta[K.claim] || null;
  const label = meta[K.returnLabel] || null;
  const tracking = meta[K.returnTracking] || null;
  const check = meta[K.returnCheck] || null;
  const ack = meta[K.sealedAck] || null;
  const lastTransition = tx?.attributes?.lastTransition || null;
  return {
    isClaimsOrder: isClaimsOrderTx(tx, env),
    sealed,
    pickup: isPickupOrder(tx),
    dayMs: dayMsOf(tx, env),
    lastTransition,
    lastTransitionedAt: tx?.attributes?.lastTransitionedAt || null,
    claimState: claimsCore.claimStateAfter(lastTransition),
    sealedAck: ack ? { checkedAt: ack.checkedAt || null } : null,
    boxPhotos: {
      done: boxState.done,
      missing: boxState.missing,
      sticker: boxState.sticker,
      doneAt: box.doneAt || null,
      slots: boxState.slots.map(s => ({
        slot: s.slot,
        optional: s.optional,
        saved: s.saved,
        url: s.saved ? linkOf(box.photos?.[s.slot]?.photoKey) : null,
      })),
    },
    claim:
      claim && (isBuyer || isAdmin)
        ? {
            reason: claim.reason || null,
            videoUrl: claim.videoUrl || null,
            at: claim.at || null,
            outcome: claim.outcome || null,
            refused: Array.isArray(claim.refused) ? claim.refused : [],
          }
        : claim
        ? { reason: claim.reason || null, at: claim.at || null, outcome: claim.outcome || null }
        : null,
    returnLabel: label
      ? { url: linkOf(label.labelKey), type: label.contentType || null, at: label.at || null }
      : null,
    returnTracking: tracking
      ? {
          carrier: tracking.carrier,
          number: tracking.number,
          at: tracking.at || null,
          deliveredAt: tracking.deliveredAt || null,
        }
      : null,
    returnCheck: check
      ? isBuyer
        ? {
            matches: typeof check.matches === 'boolean' ? check.matches : null,
            at: check.at || null,
          }
        : {
            matches: typeof check.matches === 'boolean' ? check.matches : null,
            videoUrl: check.videoUrl || null,
            note: check.note || null,
            at: check.at || null,
            photos: (Array.isArray(check.photos) ? check.photos : []).map(p => ({
              url: linkOf(p.photoKey),
              at: p.at || null,
            })),
          }
      : null,
  };
};

/**
 * A lost claim counts as a failed deal (the buyer pause, NEW12_BUYER_PAUSE_ENABLED), and a
 * swapped return bans the buyer at once. Written on the order, like an admin's mark.
 */
// The claim with its result: why is a code the order page explains, adminNote CapeSwap's own words
const decidedClaim = (meta, { outcome, at, why, adminNote }) => ({
  ...(meta[K.claim] || {}),
  outcome,
  decidedAt: at,
  ...(why ? { why } : {}),
  ...(adminNote ? { adminNote } : {}),
});

const markLostClaim = async (
  client,
  tx,
  { ban = false, at = new Date().toISOString(), why, adminNote }
) => {
  const meta = metadataOf(tx);
  const note = meta[pauseCore.FAULT_KEY] || null;
  const next = pauseCore.nextNote(note, ban ? 'ban' : 'mark', at);
  const claim = decidedClaim(meta, { outcome: 'lost', at, why, adminNote });
  await writeMetadata(client, idOf(tx.id), { [pauseCore.FAULT_KEY]: next, [K.claim]: claim });
  log({ event: ban ? 'buyer-banned' : 'claim-lost' });
};

const markWonClaim = async (client, tx, { at = new Date().toISOString(), why, adminNote } = {}) => {
  const meta = metadataOf(tx);
  const claim = decidedClaim(meta, { outcome: 'won', at, why, adminNote });
  await writeMetadata(client, idOf(tx.id), { [K.claim]: claim });
};

module.exports = {
  log,
  loadOrder,
  roleOf,
  isClaimsOrderTx,
  isSealedOrder,
  hasEditionOf,
  isPickupOrder,
  dayMsOf,
  metadataOf,
  writeMetadata,
  runOperatorStep,
  evidenceOf,
  markLostClaim,
  markWonClaim,
  TEST_VERSION_SETTING,
};
