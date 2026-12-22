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
const antiSwapSettings = require('../../../src/config/configAntiSwap');
const antiSwapCore = require('../../../src/util/capeswapAntiSwapCore');
const { fromVersion, isAntiSwapOn } = require('./switches');
const { syncBuyer } = require('../capeswapAntiScam/identifiers');
const bans = require('../capeswapProtection/bans');
const { isLayerOn } = require('../capeswapAntiScam/switches');
const { weightsViewOf } = require('../capeswapAntiScam/weights');
const scamCore = require('../../../src/util/capeswapAntiScamCore');
const scamSettings = require('../../../src/config/configAntiScam');
const orderCore = require('../../../src/util/capeswapOrderProtectionCore');
const guards = require('../capeswapProtection/orderGuards');
const { readStampCheck } = require('../capeswapProtection/stampChecks');

const K = settings.keys;
const PACKING_KEY = antiSwapSettings.keys.packingPhotos;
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
 * @returns {Promise<{ tx, listing, customerId, providerId, customer, provider }|null>}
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
  const customerId = idOf(tx.relationships?.customer?.data?.id);
  const providerId = idOf(tx.relationships?.provider?.data?.id);
  return {
    tx,
    listing: listingId ? lookup.get(`listing/${listingId}`) || null : null,
    customerId,
    providerId,
    // (anti-swap round 2: the evidence bundle shows their names)
    customer: customerId ? lookup.get(`user/${customerId}`) || null : null,
    provider: providerId ? lookup.get(`user/${providerId}`) || null : null,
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
 * Anti-swap round 2: the order's item price in cents, without shipping.
 */
const itemCentsOfTx = tx => antiSwapCore.itemCentsOf(tx);

/**
 * Anti-swap round 2, gap 1: must the seller add packing photos before shipping this order? An
 * open or loose item of $150 or more, shipped, while ANTI_SWAP_PLUS is on.
 */
const needsPackingOf = ({ tx, listing }, env = process.env) =>
  antiSwapCore.needsPackingPhotos({
    on: isAntiSwapOn(env),
    sealed: isSealedOrder(tx, listing),
    pickup: isPickupOrder(tx),
    itemCents: itemCentsOfTx(tx),
  });

/**
 * Anti-swap round 2, gap 1: must a claim on this order carry the unboxing video ("never
 * arrived" aside)? A sealed item always; any order of $150 or more while ANTI_SWAP_PLUS is on.
 */
const videoRequiredOf = ({ tx, listing }, env = process.env) =>
  antiSwapCore.claimNeedsVideoFor({
    on: isAntiSwapOn(env),
    sealed: isSealedOrder(tx, listing),
    itemCents: itemCentsOfTx(tx),
  });

/**
 * Protection suite: must the seller photograph the factory stamp before shipping this order?
 */
const needsLotCodeOf = ({ tx, listing }, env = process.env) =>
  guards.lotCodeNeededFor(
    { sealed: isSealedOrder(tx, listing), pickup: isPickupOrder(tx), itemCents: itemCentsOfTx(tx) },
    env
  );

/**
 * The box photos of an order: which are saved and which are missing.
 */
const boxStateOf = ({ tx, listing }, env = process.env, saved = metadataOf(tx)[K.boxPhotos]) =>
  sealedCore.boxPhotosStateOf(saved, {
    hasEdition: hasEditionOf(listing),
    lotCode: needsLotCodeOf({ tx, listing }, env),
  });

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

// Anti-swap round 2, gap 3: a photo's fingerprints and original-file details, for admins only
const recordOf = photo =>
  photo && (photo.received || photo.original)
    ? {
        received: photo.received || null,
        storedSha256: photo.storedSha256 || null,
        original: photo.original || null,
        looksEdited: antiSwapCore.looksEdited(photo.original),
      }
    : null;

/**
 * What one person may see of an order's claim evidence.
 *   buyer   the box photos, their own claim and video, the label, the return tracking, and
 *           whether the seller said it matches
 *   seller  the box photos, the claim's reason, the label, the return tracking and their check
 *   admin   everything
 *
 * Two things are in private storage, not on the order: stampCheck (fullEvidenceOf reads it) and
 * dispute (chargebacks.disputeOfOrder, for the admin's evidence pack).
 */
const evidenceOf = (
  { tx, listing, stampCheck = null, dispute = null },
  role,
  env = process.env
) => {
  const meta = metadataOf(tx);
  const sealed = isSealedOrder(tx, listing);
  const box = meta[K.boxPhotos] || {};
  const boxState = boxStateOf({ tx, listing }, env);
  const isAdmin = role === 'admin';
  const isBuyer = role === claimsCore.CUSTOMER;
  const claim = meta[K.claim] || null;
  const label = meta[K.returnLabel] || null;
  const tracking = meta[K.returnTracking] || null;
  const check = meta[K.returnCheck] || null;
  const ack = meta[K.sealedAck] || null;
  const lastTransition = tx?.attributes?.lastTransition || null;
  // Anti-swap round 2: packing photos of an open or loose item of $150 or more
  const packing = meta[PACKING_KEY] || {};
  const packingState = antiSwapCore.packingPhotosStateOf(packing);
  const packingNeeded = needsPackingOf({ tx, listing }, env);
  const packingSaved = packingState.slots.some(s => s.saved);
  return {
    isClaimsOrder: isClaimsOrderTx(tx, env),
    antiSwap: isAntiSwapOn(env),
    itemCents: itemCentsOfTx(tx),
    videoRequired: videoRequiredOf({ tx, listing }, env),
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
        // The buyer is told that the factory stamp was photographed, and doesn't get the photo:
        // it is what their own photo is compared with if they send the item back
        url:
          s.saved && !(isBuyer && s.slot === orderCore.LOT_SLOT)
            ? linkOf(box.photos?.[s.slot]?.photoKey)
            : null,
        ...(isAdmin ? { record: recordOf(box.photos?.[s.slot]) } : {}),
      })),
    },
    // Protection suite 2.3: a bank dispute on this order's payment
    chargeback: guards.chargebackViewOf(tx, role, dayMsOf(tx, env), dispute),
    // Protection suite 2.2: the buyer's photo of the factory stamp, asked for before a return
    returnStamp: guards.returnStampViewOf(
      meta,
      claimsCore.claimStateAfter(lastTransition),
      role,
      env,
      stampCheck
    ),
    packingPhotos:
      packingNeeded || packingSaved
        ? {
            needed: packingNeeded,
            done: packingState.done,
            missing: packingState.missing,
            tag: packingState.tag,
            doneAt: packing.doneAt || null,
            slots: packingState.slots.map(s => ({
              slot: s.slot,
              saved: s.saved,
              at: s.saved ? packing.photos?.[s.slot]?.at || null : null,
              url: s.saved ? linkOf(packing.photos?.[s.slot]?.photoKey) : null,
              ...(isAdmin ? { record: recordOf(packing.photos?.[s.slot]) } : {}),
            })),
          }
        : null,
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
      ? {
          url: linkOf(label.labelKey),
          type: label.contentType || null,
          at: label.at || null,
          // Anti-scam layer 4: a CapeSwap label (its carrier and tracking number)
          capeswap: label.capeswap
            ? {
                carrier: label.capeswap.carrier || null,
                trackingNumber: label.capeswap.trackingNumber || null,
                service: label.capeswap.service || '',
                test: label.capeswap.test === true,
                ...(isAdmin ? { costCents: label.capeswap.costCents ?? null } : {}),
              }
            : null,
        }
      : null,
    // Anti-scam layers: which run (the order page shows their parts), the package weights
    // (layer 1) and the numbers frozen at checkout (layer 2)
    antiScam: {
      weightMatch: isLayerOn('weightMatch', env),
      labelReturns: isLayerOn('labelReturns', env),
      lockedNumbers: isLayerOn('lockedNumbers', env),
    },
    weights: weightsViewOf(meta, role),
    // Protection suite 3.3: WEIGHT_MISMATCH (seller and admin)
    weightAudit: guards.weightAuditViewOf(tx, role, env),
    lockedNumbers: scamCore.lockedNumbersStateOf(meta[scamSettings.lockedNumbers.snapshotKey]),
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
              ...(isAdmin ? { record: recordOf(p) } : {}),
            })),
          }
      : null,
  };
};

/**
 * evidenceOf, with how the two factory stamps compared (protection suite 2.2). Nothing is read
 * for the buyer, or for an order without the buyer's photo of the stamp.
 */
const fullEvidenceOf = async (order, role, env = process.env, { transport } = {}) => {
  const stampCheck =
    role === claimsCore.CUSTOMER
      ? null
      : await readStampCheck({
          transactionId: idOf(order.tx?.id),
          metadata: metadataOf(order.tx),
          env,
          transport,
        });
  return evidenceOf({ ...order, stampCheck }, role, env);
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
  // Anti-scam layer 3: a banned buyer's (or one at the failed-deal limit) card, address and
  // phone are remembered as hashes, so a new account can't buy with them (never throws; does
  // nothing while ANTI_SCAM_BURNER_BLOCK is off)
  const buyerId = idOf(tx?.relationships?.customer?.data?.id);
  if (buyerId) {
    // Not awaited: the claim's answer never waits for it
    syncBuyer({ client, buyerId, written: { [idOf(tx.id)]: next } });
    // Protection suite 4.1: a swapped return is a ban with everything it remembers (does
    // nothing while PROTECT_BAN_GRAPH is off, and never throws)
    if (ban) {
      bans.banAfterClaim({ client, userId: buyerId });
    }
  }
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
  itemCentsOfTx,
  needsPackingOf,
  needsLotCodeOf,
  boxStateOf,
  videoRequiredOf,
  recordOf,
  PACKING_KEY,
  dayMsOf,
  metadataOf,
  writeMetadata,
  runOperatorStep,
  evidenceOf,
  fullEvidenceOf,
  markLostClaim,
  markWonClaim,
  TEST_VERSION_SETTING,
};
