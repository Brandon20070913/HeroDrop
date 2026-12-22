/**
 * CapeSwap 20 Firsts: the four queues on /admin/review (0.5).
 *
 *   mature    Mature flags (10): the AI thought a listing is likely mature, the seller said no.
 *             Approve = treat it as mature. Reject = clear the flag.
 *   edition   Edition duplicates (6, 17): another listing has the same edition number.
 *             Approve = open the newer listing again. Reject = keep it closed, with a reason.
 *             Also (17) a listing whose edition number changed since its last sale here
 *             (kind 'history', still open). Approve = fine as it is. Reject = close it, with a
 *             reason. Shown next to the earlier listing (its privateData.historyFrom).
 *   receipts  Receipts (7): a seller added a receipt.
 *             Approve = "First owner · receipt on file" shows. Reject = nothing shows.
 *   certs     Certificate duplicates (launch basics, Build 2): another open or held listing has
 *             the same grading company and certificate number. Both were closed. One row per
 *             listing. Approve = open it again. Reject = keep it closed, with a reason.
 *   returns   Returns (16), two kinds of rows:
 *             - a claim (an order in "disputed") waiting for the team's return decision.
 *               Approve = approve the return: the buyer photographs the seller's named spots
 *               first (or, without a fingerprint, the seller sends the label). Reject = not a
 *               return; the claim goes on in Console as before.
 *             - a mismatch: the seller said a returned item is not the same item.
 *               Approve = the seller is right, the refund stays paused. Reject = the refund goes on.
 *
 * Everything is read and written with the Integration API. What each listing or order carries
 * (all in metadata, which only this server writes):
 *   listing  matureFlag: 'pending' | 'confirmed' | 'cleared', matureReview { at, reason }
 *            editionReview { status: 'pending'|'approved'|'rejected', otherListingId, at, reason }
 *            certReview { status: 'pending'|'approved'|'rejected', otherListingId, key, at,
 *            closedByReview, reason } (capeswapLaunchBasics/certGuard.js)
 *            receipt { status: 'pending'|'approved'|'rejected', at, decidedAt, and once approved
 *            store, month } (the seller's privateData.receipt holds the photo, store and month)
 *   order    returnFingerprint { status, spots: [names], buyerPhotos: [{ photoKey }],
 *            labelDueBy, approvedAt, comparedAt, reason } (capeswapProofCore.js returnStateOf).
 *            The seller's close-ups stay in the listing's privateData.fingerprint.
 *
 * Private photos (receipts, fingerprints) are shown to the admin through 5-minute links.
 */
const { scanListings, includedLookup, imagesOf, idOf } = require('../capeswapReview/listingScan');
const storage = require('./privateStorage');
const configFirsts = require('../../../src/config/configFirsts');
const proofCore = require('../../../src/util/capeswapProofCore');
const { isFirstOn } = require('./switches');
const { isLaunchBasicOn } = require('../capeswapLaunchBasics/switches');
const { isProtectionOn } = require('../capeswapProtection/settings');
const { gradedFactsOf } = require('../../../src/util/capeswapGradesCore');
// Sealed item protection: a claim on the claims process is decided on /admin/claims
const { isClaimsOrder } = require('../../../src/util/capeswapClaimsCore');
const claimsSwitches = require('../capeswapClaims/switches');

const PHOTO_VARIANT = 'scaled-small';
const LIST_CACHE_MS = 30 * 1000;
const RETURN_SCAN_PAGES = 10;
// A claim: the buyer (or the team) opened a dispute on a delivered order
const CLAIM_TRANSITIONS = [
  'transition/dispute',
  'transition/operator-dispute',
  // Launch basics Build 5: the same, after the carrier's tracking showed it delivered
  'transition/dispute-after-carrier-delivered',
  'transition/operator-dispute-after-carrier-delivered',
];

const QUEUES = ['mature', 'edition', 'certs', 'receipts', 'returns'];
// The feature (or features) a queue follows; it shows while any of them is on
const QUEUE_FEATURE = {
  mature: 'familyMode',
  edition: ['editionGuard', 'capeswapHistory'],
  receipts: 'receiptOnFile',
  returns: 'returnFingerprint',
};
// Queues that follow a launch basics build instead (configLaunchBasics.js)
const QUEUE_LAUNCH_BASIC = {
  certs: 'certCheck',
};

// Queues a part of the protection suite fills too (src/config/configProtectionSuite.js)
const QUEUE_PROTECTION = { edition: 'editionLock' };

/**
 * Is this queue on? (Any of its features, its launch basics build, or its protection.)
 */
const queueOn = queue =>
  QUEUE_LAUNCH_BASIC[queue]
    ? isLaunchBasicOn(QUEUE_LAUNCH_BASIC[queue])
    : [].concat(QUEUE_FEATURE[queue] || []).some(id => isFirstOn(id)) ||
      (!!QUEUE_PROTECTION[queue] && isProtectionOn(QUEUE_PROTECTION[queue]));
const REASON_MAX = 200;

let cache = null; // { at, value }

const log = entry => {
  // Queue, action and IDs only. Never a person's details.
  console.log(`[capeswap-firsts-review] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const summaryOf = (listing, lookup) => {
  const attributes = listing.attributes || {};
  const authorId = idOf(listing.relationships?.author?.data?.id);
  const author = authorId ? lookup.get(`user/${authorId}`) : null;
  const pub = attributes.publicData || {};
  return {
    id: idOf(listing.id),
    title: attributes.title || '',
    state: attributes.state,
    createdAt: attributes.createdAt,
    authorName: author?.attributes?.profile?.displayName || '',
    photos: imagesOf(listing, lookup, PHOTO_VARIANT),
    brand: typeof pub.brand === 'string' ? pub.brand : null,
    editionNumber: Number.isFinite(pub.editionNumber) ? pub.editionNumber : null,
    editionSize: Number.isFinite(pub.editionSize) ? pub.editionSize : null,
    mature: typeof pub.mature === 'boolean' ? pub.mature : null,
    // Launch basics, Build 2: the grading company ID and the certificate number
    gradingCompany: gradedFactsOf(pub)?.company || null,
    certNumber: gradedFactsOf(pub)?.certNumber || null,
  };
};

const linkOf = key => (storage.isStoredKey(key) ? storage.privatePhotoLink(key) : null);

/**
 * Which listings and orders are waiting, by queue. Only the queues whose feature is on.
 *
 * @param {Object} client the Integration API client
 * @param {Object?} options { fresh: true to skip the 30-second saved copy }
 */
const listQueues = async (client, { fresh = false } = {}) => {
  if (!fresh && cache && Date.now() - cache.at < LIST_CACHE_MS) {
    return cache.value;
  }
  const on = QUEUES.filter(queueOn);
  const value = { mature: [], edition: [], certs: [], receipts: [], returns: [], on };

  const needsListings = on.some(q => q !== 'returns');
  if (needsListings) {
    const { data, included } = await scanListings(client, {
      states: 'published,closed,pendingApproval',
      include: 'images,author',
      'fields.image': `variants.${PHOTO_VARIANT}`,
    });
    const lookup = includedLookup(included);
    const byId = new Map(data.map(l => [idOf(l.id), l]));

    data.forEach(listing => {
      const meta = listing.attributes?.metadata || {};
      if (on.includes('mature') && meta.matureFlag === 'pending') {
        value.mature.push({
          id: idOf(listing.id),
          listing: summaryOf(listing, lookup),
          reason: meta.matureReview?.reason || '',
          at: meta.matureReview?.at || null,
        });
      }
      if (on.includes('edition') && meta.editionReview?.status === 'pending') {
        const otherId =
          meta.editionReview.kind === 'history'
            ? listing.attributes?.privateData?.historyFrom?.listingId
            : meta.editionReview.otherListingId;
        const other = byId.get(otherId);
        value.edition.push({
          id: idOf(listing.id),
          listing: summaryOf(listing, lookup),
          other: other ? summaryOf(other, lookup) : null,
          kind: meta.editionReview.kind || 'duplicate',
          // The other listing was kept closed, or its seller is banned
          banned: meta.editionReview.banned === true,
          at: meta.editionReview.at || null,
        });
      }
      if (on.includes('certs') && meta.certReview?.status === 'pending') {
        const other = byId.get(meta.certReview.otherListingId);
        value.certs.push({
          id: idOf(listing.id),
          listing: summaryOf(listing, lookup),
          other: other ? summaryOf(other, lookup) : null,
          at: meta.certReview.at || null,
        });
      }
      if (on.includes('receipts') && meta.receipt?.status === 'pending') {
        const priv = listing.attributes?.privateData || {};
        // The store and the month stay private until the team approves
        value.receipts.push({
          id: idOf(listing.id),
          listing: summaryOf(listing, lookup),
          store: typeof priv.receipt?.store === 'string' ? priv.receipt.store : '',
          month: typeof priv.receipt?.month === 'string' ? priv.receipt.month : '',
          at: meta.receipt.at || null,
          receiptUrl: linkOf(priv.receipt?.photoKey),
        });
      }
    });
  }

  if (on.includes('returns')) {
    for (let page = 1; page <= RETURN_SCAN_PAGES; page += 1) {
      const res = await client.get('transactions/query', {
        include: 'listing,listing.images',
        'fields.image': `variants.${PHOTO_VARIANT}`,
        perPage: 100,
        page,
      });
      const lookup = includedLookup(res?.included || []);
      (res?.data || []).forEach(tx => {
        const meta = tx.attributes?.metadata || {};
        const state = proofCore.returnStateOf(meta);
        const isClaim = !state && CLAIM_TRANSITIONS.includes(tx.attributes?.lastTransition || '');
        if (!isClaim && state?.status !== 'mismatch') {
          return;
        }
        // (an order on the sealed item protection process: its claim and return are on the
        // Claims page, with the return check)
        if (isClaim && isClaimsOrder(tx.attributes, claimsSwitches.fromVersion())) {
          return;
        }
        const listingId = idOf(tx.relationships?.listing?.data?.id);
        const listing = listingId ? lookup.get(`listing/${listingId}`) : null;
        // The seller's close-ups are on the listing (private data, the seller's only); the
        // buyer's photos of the same spots are named in the order's metadata
        const sellerSpots = proofCore.fingerprintSpotsOf(listing?.attributes?.privateData);
        if (isClaim) {
          value.returns.push({
            id: idOf(tx.id),
            kind: 'approve',
            listing: listing ? summaryOf(listing, lookup) : null,
            at: tx.attributes?.lastTransitionedAt || null,
            spots: sellerSpots.map(spot => ({ name: spot.name })),
          });
          return;
        }
        value.returns.push({
          id: idOf(tx.id),
          kind: 'mismatch',
          listing: listing ? summaryOf(listing, lookup) : null,
          at: state.comparedAt || null,
          reason: typeof state.reason === 'string' ? state.reason : '',
          spots: sellerSpots.map((spot, i) => ({
            name: spot.name,
            sellerUrl: linkOf(spot.photoKey),
            buyerUrl: linkOf(state.buyerPhotos[i]?.photoKey),
          })),
        });
      });
      const totalPages = res?.meta?.totalPages || 1;
      if (page >= totalPages) {
        break;
      }
    }
  }

  const newestFirst = (a, b) => ((a.at || '') < (b.at || '') ? 1 : -1);
  QUEUES.forEach(q => value[q].sort(newestFirst));
  cache = { at: Date.now(), value };
  return value;
};

const cleanReason = reason =>
  typeof reason === 'string' ? reason.trim().slice(0, REASON_MAX) : '';

/**
 * The admin's decision on one row.
 *
 * @param {Object} params
 * @param {Object} params.client
 * @param {string} params.queue one of QUEUES
 * @param {string} params.id the listing ID (the order ID for returns)
 * @param {'approve'|'reject'} params.action
 * @param {string?} params.reason
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
const decide = async ({ client, queue, id, action, reason, now = new Date() }) => {
  if (!QUEUES.includes(queue) || !['approve', 'reject'].includes(action)) {
    return { ok: false, error: 'bad-request' };
  }
  const at = now.toISOString();
  const why = cleanReason(reason);

  if (queue === 'returns') {
    const shown = await client.get('transactions/show', { id, include: 'listing' });
    const tx = shown?.data;
    if (!tx) {
      return { ok: false, error: 'not-found' };
    }
    const meta = tx.attributes?.metadata || {};
    const state = proofCore.returnStateOf(meta);
    let returnFingerprint = null;
    if (!state && CLAIM_TRANSITIONS.includes(tx.attributes?.lastTransition || '')) {
      // The team's return decision on a claim
      const listing = (shown.included || []).find(r => r.type === 'listing');
      const spots = proofCore.fingerprintSpotsOf(listing?.attributes?.privateData);
      returnFingerprint =
        action === 'reject'
          ? { status: 'declined', decidedAt: at }
          : spots.length > 0
          ? { status: 'photos-needed', spots: spots.map(spot => spot.name), approvedAt: at }
          : {
              status: 'label-due',
              spots: [],
              approvedAt: at,
              labelDueBy: proofCore.returnLabelDueBy(now.getTime(), configFirsts.returnLabelDays),
            };
    } else if (state?.status === 'mismatch') {
      returnFingerprint = {
        ...meta.returnFingerprint,
        status: action === 'approve' ? 'confirmed' : 'cleared',
        decidedAt: at,
        ...(why ? { decision: why } : {}),
      };
    } else {
      return { ok: false, error: 'nothing-to-review' };
    }
    await client.post('transactions/update_metadata', { id, metadata: { returnFingerprint } });
    cache = null;
    log({ queue, action, transactionId: id, status: returnFingerprint.status });
    return { ok: true };
  }

  const shown = await client.get('listings/show', { id });
  const listing = shown?.data;
  if (!listing) {
    return { ok: false, error: 'not-found' };
  }
  const meta = listing.attributes?.metadata || {};
  const state = listing.attributes?.state;

  if (queue === 'mature') {
    if (meta.matureFlag !== 'pending') {
      return { ok: false, error: 'nothing-to-review' };
    }
    await client.post('listings/update', {
      id,
      metadata: {
        matureFlag: action === 'approve' ? 'confirmed' : 'cleared',
        matureReview: { ...(meta.matureReview || {}), decidedAt: at },
      },
    });
  } else if (queue === 'edition') {
    if (meta.editionReview?.status !== 'pending') {
      return { ok: false, error: 'nothing-to-review' };
    }
    // CapeSwap History (17): rejecting a changed edition number closes the open listing
    const closeNow =
      action === 'reject' && meta.editionReview.kind === 'history' && state === 'published';
    await client.post('listings/update', {
      id,
      metadata: {
        editionReview: {
          ...meta.editionReview,
          status: action === 'approve' ? 'approved' : 'rejected',
          decidedAt: at,
          ...(action === 'reject' ? { reason: why } : {}),
          ...(closeNow ? { closedByReview: true } : {}),
        },
      },
    });
    if (closeNow) {
      await client.post('listings/close', { id });
    }
    if (action === 'approve' && state === 'closed' && meta.editionReview.closedByReview) {
      await client.post('listings/open', { id });
    }
  } else if (queue === 'certs') {
    if (meta.certReview?.status !== 'pending') {
      return { ok: false, error: 'nothing-to-review' };
    }
    await client.post('listings/update', {
      id,
      metadata: {
        certReview: {
          ...meta.certReview,
          status: action === 'approve' ? 'approved' : 'rejected',
          decidedAt: at,
          ...(action === 'reject' ? { reason: why } : {}),
        },
      },
    });
    if (action === 'approve' && state === 'closed' && meta.certReview.closedByReview) {
      await client.post('listings/open', { id });
    }
  } else if (queue === 'receipts') {
    const receipt = listing.attributes?.privateData?.receipt;
    if (meta.receipt?.status !== 'pending' || !receipt) {
      return { ok: false, error: 'nothing-to-review' };
    }
    // Approve: the listing shows "Bought at [store], [Mon YYYY]", so they become public now.
    // Reject: nothing shows on the listing.
    const shown =
      action === 'approve'
        ? {
            store: typeof receipt.store === 'string' ? receipt.store : '',
            month: typeof receipt.month === 'string' ? receipt.month : '',
          }
        : {};
    await client.post('listings/update', {
      id,
      metadata: {
        receipt: {
          status: action === 'approve' ? 'approved' : 'rejected',
          at: meta.receipt.at || null,
          decidedAt: at,
          ...shown,
        },
      },
    });
  }
  cache = null;
  log({ queue, action, listingId: id });
  return { ok: true };
};

const clearCacheForTests = () => {
  cache = null;
};

module.exports = {
  listQueues,
  decide,
  queueOn,
  QUEUES,
  QUEUE_FEATURE,
  QUEUE_LAUNCH_BASIC,
  clearCacheForTests,
};
