/**
 * CapeSwap protection suite, Phase 2: what the order vault (vault.js) keeps, and in which words.
 * No Sharetribe calls here, so it can be tested.
 *
 *   listingSnapshotOf   the listing exactly as the buyer saw it when the order started
 *   paymentRecordOf     who paid what, where it ships, and the buyer's own "yes"es
 *   EVIDENCE_KEYS       the parts of an order's record that are evidence later
 *   changedEvidenceOf   which of them changed since the vault last looked
 *   storedFilesOf       the private photos named inside one of them
 */
const crypto = require('crypto');
const suite = require('../../../src/config/configProtectionSuite');
const sealed = require('../../../src/config/configSealedProtection');
const antiSwap = require('../../../src/config/configAntiSwap');
const antiScam = require('../../../src/config/configAntiScam');
const labelsCore = require('../../../src/util/capeswapLabelsCore');
const trackingCore = require('../../../src/util/capeswapPayoutAfterDeliveryCore');
const { SHIP_PHOTO_KEY } = require('../../../src/util/capeswapShipPhotoCore');
const { DISPUTE_PHOTOS_KEY } = require('../../../src/util/capeswapDisputePhotosCore');
const { questionsOf } = require('../../../src/util/capeswapQuestionsCore');
const { protectionPhotoId, PHOTO_SLOTS } = require('../../../src/util/capeswapProtectionCore');
const { imagesOf, includedLookup, idOf } = require('../capeswapReview/listingScan');
const { isStoredKey } = require('../capeswapFirsts/privateStorage');

const K = sealed.keys;
const PHOTO_VARIANT = 'scaled-xlarge';
const PRINTS_KEY = 'capeswapPhotoPrints';
// Evidence that isn't on the order but in private storage (stampChecks.js)
const STAMP_CHECK = 'stampCheck';

// Order metadata that is evidence. The vault writes a new entry each time one of them changes.
const EVIDENCE_KEYS = [
  K.sealedAck,
  K.boxPhotos,
  antiSwap.keys.packingPhotos,
  SHIP_PHOTO_KEY,
  labelsCore.LABEL_KEY,
  labelsCore.TRACKING_KEY,
  trackingCore.TRACKING_KEY,
  antiScam.lockedNumbers.snapshotKey,
  antiScam.weight.key,
  suite.delivery.key,
  suite.weight.key,
  K.claim,
  DISPUTE_PHOTOS_KEY,
  K.returnLabel,
  K.returnTracking,
  K.returnCheck,
  suite.lotCode.returnKey,
  suite.chargeback.key,
];

/**
 * The same text for the same value, whatever order its keys are in.
 */
const stableJson = value => {
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .filter(k => value[k] !== undefined)
      .map(k => `${JSON.stringify(k)}:${stableJson(value[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value === undefined ? null : value);
};

const sha256 = data =>
  crypto
    .createHash('sha256')
    .update(data)
    .digest('hex');
const markOf = value => sha256(stableJson(value)).slice(0, 12);

/**
 * The listing as it is now, for the vault.
 *
 * @param {Object} listing Integration API
 * @param {Array<Object>} included its images
 */
const listingSnapshotOf = (listing, included = []) => {
  const a = listing?.attributes || {};
  const pub = a.publicData || {};
  const lookup = includedLookup(included);
  const prints = a.metadata?.[PRINTS_KEY]?.images || {};
  const images = imagesOf(listing, lookup, PHOTO_VARIANT);
  const imageIds = images.map(i => i.id);
  return {
    listingId: idOf(listing?.id),
    title: a.title || '',
    description: a.description || '',
    price: a.price || null,
    state: a.state || null,
    createdAt: a.createdAt || null,
    condition: {
      condition: pub.condition || null,
      box: pub.box || null,
      contents: pub.contents || null,
      missingParts: pub[suite.parts.key] || null,
      flaws: pub.flaws || null,
      note: pub.conditionNote || null,
    },
    numbers: {
      editionNumber: Number.isInteger(pub.editionNumber) ? pub.editionNumber : null,
      editionSize: Number.isInteger(pub.editionSize) ? pub.editionSize : null,
      gradingCompany: pub.gradingCompany || null,
      certNumber: pub.certNumber || null,
      serialOrBarcode: pub[antiScam.lockedNumbers.serialKey] || null,
    },
    photos: images.map((image, i) => ({
      n: i + 1,
      id: image.id,
      url: image.url,
      // The visual fingerprint (pHash) of the reused-photo check
      pHash: prints[image.id] || null,
    })),
    closeUps: PHOTO_SLOTS.reduce(
      (all, slot) => ({ ...all, [slot]: protectionPhotoId(pub, imageIds, slot) }),
      {}
    ),
    codePhoto: a.metadata?.photoProof?.imageId || null,
    // Questions and answers anyone could read before buying
    questions: questionsOf(a.metadata),
    // Every public answer of the listing, as saved
    publicData: pub,
  };
};

const lineItemsOf = tx =>
  (tx?.attributes?.lineItems || []).map(l => ({
    code: l.code,
    quantity: l.quantity || null,
    unitPrice: l.unitPrice || null,
    lineTotal: l.lineTotal || null,
    reversal: l.reversal === true,
    includeFor: l.includeFor || null,
  }));

const paymentIntentIdOf = tx => {
  const id = tx?.attributes?.protectedData?.stripePaymentIntents?.default?.stripePaymentIntentId;
  return /^pi_[A-Za-z0-9]{8,64}$/.test(`${id}`) ? id : null;
};

/**
 * What was agreed when the payment went through.
 *
 * @param {Object} order from capeswapClaims/orders.loadOrder
 * @param {string} at ISO time of the payment step
 */
const paymentRecordOf = ({ tx, customer, customerId, providerId }, at) => {
  const a = tx?.attributes || {};
  const protectedData = a.protectedData || {};
  const buyer = customer?.attributes || {};
  const terms = buyer.profile?.protectedData?.terms;
  return {
    paidAt: at || null,
    paymentIntentId: paymentIntentIdOf(tx),
    payinTotal: a.payinTotal || null,
    payoutTotal: a.payoutTotal || null,
    lineItems: lineItemsOf(tx),
    process: { name: a.processName || null, version: a.processVersion || null },
    delivery: protectedData.deliveryMethod || null,
    shippingDetails: protectedData.shippingDetails || null,
    buyer: {
      id: customerId,
      name:
        [buyer.profile?.firstName, buyer.profile?.lastName].filter(Boolean).join(' ') ||
        buyer.profile?.displayName ||
        '',
      email: buyer.email || null,
    },
    sellerId: providerId,
    // The Terms are accepted when the account is made: that is the time CapeSwap has
    terms: { accepted: Array.isArray(terms) ? terms : [], at: buyer.createdAt || null },
  };
};

/**
 * The evidence keys of an order that changed since the vault last looked.
 *
 * @param {Object} metadata the order's metadata, with STAMP_CHECK added when there is one
 * @param {Object} seen { [key]: mark } from the vault's head
 * @returns {Array<{ key, value, mark }>}
 */
const changedEvidenceOf = (metadata, seen = {}) =>
  [...EVIDENCE_KEYS, STAMP_CHECK]
    .filter(key => metadata?.[key] != null)
    .map(key => ({ key, value: metadata[key], mark: markOf(metadata[key]) }))
    .filter(({ key, mark }) => seen[key] !== mark);

/**
 * Every private photo or label named anywhere inside a value.
 */
const storedFilesOf = value => {
  const found = new Set();
  const look = v => {
    if (typeof v === 'string') {
      if (isStoredKey(v)) {
        found.add(v);
      }
    } else if (v && typeof v === 'object') {
      Object.values(v).forEach(look);
    }
  };
  look(value);
  return [...found];
};

module.exports = {
  EVIDENCE_KEYS,
  STAMP_CHECK,
  PHOTO_VARIANT,
  stableJson,
  sha256,
  markOf,
  listingSnapshotOf,
  lineItemsOf,
  paymentIntentIdOf,
  paymentRecordOf,
  changedEvidenceOf,
  storedFilesOf,
};
