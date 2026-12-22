/**
 * CapeSwap sealed item protection: the claims and returns routes.
 *
 *   POST /api/capeswap/claims/step        (transit) { transactionId, transition, params,
 *                                          videoUrl?, carrier?, number?, note? }
 *        A buyer's or seller's step on an order on the claims process version. Those steps are
 *        server-only there, so this is the only way to take them. The checks:
 *          mark-delivered            a sealed order needs every box photo first (Fix 2); an
 *                                    open item of $150 or more needs its packing photos
 *                                    (anti-swap round 2, ANTI_SWAP_PLUS); from $150 a CapeSwap
 *                                    label (protection suite, PROTECT_LABELS_ONLY)
 *          dispute*                  a sealed item needs the unboxing video, except "never
 *                                    arrived"; so does any order of $150 or more while
 *                                    ANTI_SWAP_PLUS is on; "never arrived" is refused when
 *                                    tracking shows delivered (Fix 1)
 *          add-return-label          the label is uploaded first (Fix 3); the buyer's photo of
 *                                    the factory stamp too (protection suite, PROTECT_LOT_CODE)
 *          mark-return-shipped       carrier and tracking number (saved first)
 *          refund-after-return-check "It matches what I sent"
 *          decline-return            "It doesn't match", with a video link or photos
 *          mark-return-received      the return arrived before tracking said so; not while the
 *                                    return is stopped for its weight (PROTECT_WEIGHT_AUDIT)
 *   GET  /api/capeswap/claims/order?transactionId=...   the evidence this person may see
 *   POST /api/capeswap/claims/file?transactionId=...&kind=...   (a JPEG/PNG photo, or a PDF
 *        label) kind: box-<slot>, pack-<slot> (anti-swap round 2), return-photo, return-label,
 *        box-lotCode and return-stamp (the factory stamp before shipping and before a return,
 *        PROTECT_LOT_CODE).
 *        While ANTI_SWAP_PLUS is on, photos keep their fingerprints (SHA-256 of what was sent and
 *        what was stored) and the browser's report on the original file (X-CapeSwap-Original).
 *   POST /api/capeswap/claims/sticker     { transactionId, sticker, target? } the tamper sticker
 *        number; target 'packing' is the tamper tag on a packed open item
 *   GET  /api/capeswap/claims/buyer-record?transactionId=...   the buyer's record, for the seller
 *   GET  /api/capeswap/claims/my-record   the signed-in member's own record as a buyer
 *   GET  /api/capeswap/admin/claims       every open claim with its evidence (admins)
 *   POST /api/capeswap/admin/claims/decide   { transactionId, action, note? } (admins)
 *   GET  /api/capeswap/admin/evidence-bundle?transactionId=...   one order's evidence for a
 *        chargeback answer (admins; anti-swap round 2, 404 while ANTI_SWAP_PLUS is off)
 *
 * Money only moves through the order's own steps (Sharetribe's refund and payout actions).
 * 404 while the switch is off, except the steps of orders already on the claims version.
 */
const sharetribeSdk = require('sharetribe-flex-sdk');
const settings = require('../../src/config/configSealedProtection');
const claimsCore = require('../../src/util/capeswapClaimsCore');
const sealedCore = require('../../src/util/capeswapSealedCore');
const antiSwapCore = require('../../src/util/capeswapAntiSwapCore');
const trackingCore = require('../../src/util/capeswapPayoutAfterDeliveryCore');
const { PAID_STEPS } = require('../../src/util/capeswapOffersCore');
const storage = require('../api-util/capeswapFirsts/privateStorage');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const { idOf } = require('../api-util/capeswapFirsts/integration');
const { getSdk, getTrustedSdk, serialize, handleError } = require('../api-util/sdk');
const { isShippoTestKey } = require('../api-util/capeswapLaunchBasics/shippo');
const { fetchBuyerOrders, fetchOwnOrders } = require('../api-util/capeswapNew12/buyerPause');
const {
  isSealedProtectionOn,
  isAntiSwapOn,
  fromVersion,
} = require('../api-util/capeswapClaims/switches');
const shipPhotoCore = require('../../src/util/capeswapShipPhotoCore');
const labelsCore = require('../../src/util/capeswapLabelsCore');
const afterDeliveryCore = require('../../src/util/capeswapPayoutAfterDeliveryCore');
const disputePhotosCore = require('../../src/util/capeswapDisputePhotosCore');
const orders = require('../api-util/capeswapClaims/orders');
const { lookNowIfRunning } = require('../api-util/capeswapClaims/returnWatch');
const { photoRecordFor } = require('../api-util/capeswapClaims/photoRecord');
const antiSwapSettings = require('../../src/config/configAntiSwap');
const scamCore = require('../../src/util/capeswapAntiScamCore');
const { isLayerOn } = require('../api-util/capeswapAntiScam/switches');
const identifiers = require('../api-util/capeswapAntiScam/identifiers');
const weights = require('../api-util/capeswapAntiScam/weights');
const { capeswapReturnLabelOf } = require('../api-util/capeswapAntiScam/returnLabels');
const suite = require('../../src/config/configProtectionSuite');
const orderCore = require('../../src/util/capeswapOrderProtectionCore');
const guards = require('../api-util/capeswapProtection/orderGuards');
const { compareStamps } = require('../api-util/capeswapProtection/stampCheck');
const { saveStampCheck } = require('../api-util/capeswapProtection/stampChecks');
const {
  createUserLimit,
  isUuid,
  requireUser,
  send,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');

const K = settings.keys;
const { UUID } = sharetribeSdk.types;
const stepLimit = createUserLimit({ perMinute: 10, perDay: 200 });
const readLimit = createUserLimit({ perMinute: 30, perDay: 1000 });
const uploadLimit = createUserLimit({ perMinute: 20, perDay: 200 });
const adminLimit = createUserLimit({ perMinute: 60, perDay: 2000 });
const NOTE_MAX = 500;
const REFUSED_KEEP = 5;

const nowIso = () => new Date().toISOString();
const cleanNote = v => (typeof v === 'string' ? v.trim().slice(0, NOTE_MAX) : '');

// Who takes each server-run step
const ROLE_OF_STEP = {
  'transition/mark-delivered': claimsCore.PROVIDER,
  'transition/dispute': claimsCore.CUSTOMER,
  'transition/dispute-after-carrier-delivered': claimsCore.CUSTOMER,
  ...claimsCore.STEP_NAMES.filter(n => claimsCore.STEPS[n].privileged).reduce(
    (all, n) => ({ ...all, [n]: claimsCore.STEPS[n].by }),
    {}
  ),
};
const DISPUTE_STEPS = ['transition/dispute', 'transition/dispute-after-carrier-delivered'];
const CARRIER_DELIVERED = 'transition/operator-mark-carrier-delivered';

/**
 * The order and the signed-in person's part in it, or null after an answer was sent.
 */
const start = async (req, res, { transactionId, limit, admin = false, needOn = true }) => {
  if (needOn && !isSealedProtectionOn()) {
    sendError(res, 'not-found');
    return null;
  }
  if (!isUuid(transactionId)) {
    sendError(res, 'bad-request');
    return null;
  }
  const client = getIntegrationClient();
  if (!client) {
    sendError(res, 'setup-needed');
    return null;
  }
  const who = await requireUser(req, res, { admin });
  if (!who) {
    return null;
  }
  if (!limit(res, who.userId)) {
    return null;
  }
  const order = await orders.loadOrder(client, transactionId);
  const role = order ? orders.roleOf(order, who) : null;
  if (!order || !role) {
    sendError(res, 'not-found');
    return null;
  }
  return { client, who, order, role, transactionId };
};

// (statusText carries the reason through the order page's stored error)
const conflict = (res, reason, extra = {}) =>
  send(res, 409, {
    ok: false,
    error: 'conflict',
    reason,
    statusText: `capeswapClaims/${reason}`,
    ...extra,
  });

// ------------------------------------------------------------------ steps

/**
 * Checks and saves what a step needs before it runs. Answers { ok: true, params } or sends the
 * refusal and answers null.
 */
const prepareStep = async ({ req, res, client, order, transition, env }) => {
  const { tx, listing } = order;
  const meta = orders.metadataOf(tx);
  const body = req.body || {};
  const transactionId = idOf(tx.id);
  const at = nowIso();

  if (transition === 'transition/mark-delivered') {
    if (orders.isSealedOrder(tx, listing) && !orders.isPickupOrder(tx)) {
      const box = orders.boxStateOf(order, env);
      if (!box.done) {
        conflict(res, 'box-photos-needed', { missing: box.missing });
        return null;
      }
    }
    // Anti-swap round 2, gap 1: an open or loose item of $150 or more needs packing photos
    if (orders.needsPackingOf(order, env)) {
      const packing = antiSwapCore.packingPhotosStateOf(meta[orders.PACKING_KEY]);
      if (!packing.done) {
        conflict(res, 'packing-photos-needed', { missing: packing.missing });
        return null;
      }
    }
    // Protection suite 3.1: only on a CapeSwap label, and with that label's own tracking number
    if (guards.shipsOnCapeswapLabel(tx, env)) {
      const label = labelsCore.usableLabelOf(meta);
      if (!label) {
        conflict(res, 'capeswap-ship-label-needed');
        return null;
      }
      if (meta[trackingCore.TRACKING_KEY]?.number !== label.trackingNumber) {
        await orders.writeMetadata(client, transactionId, {
          [trackingCore.TRACKING_KEY]: {
            carrier: label.carrier,
            number: label.trackingNumber,
            savedAt: at,
          },
        });
      }
    }
    // Anti-scam layer 3: an order whose card, address or phone belongs to a banned buyer is
    // stopped before it ships (in case it got past the checkout), and kept for review
    if (identifiers.isMatchingOn(env)) {
      const kinds = await identifiers.orderMatches(tx, { env });
      if (kinds.length) {
        await identifiers.flagForReview(
          {
            buyerId: order.customerId,
            transactionId,
            listingId: idOf(listing?.id),
            kinds,
            stage: 'ship',
          },
          { env }
        );
        conflict(res, 'account-review');
        return null;
      }
    }
    return { params: {} };
  }

  if (DISPUTE_STEPS.includes(transition)) {
    const protectedData = body.params?.protectedData || {};
    const reasonType =
      typeof protectedData.disputeReasonType === 'string' ? protectedData.disputeReasonType : null;
    const sealed = orders.isSealedOrder(tx, listing);
    // Anti-swap round 2, gap 1: any order of $150 or more needs the video too
    const videoRequired = orders.videoRequiredOf(order, env);
    const videoUrl = sealedCore.videoLinkOf(body.videoUrl);
    const refusal = sealedCore.claimRefusalOf({
      sealed,
      videoRequired,
      reasonType,
      videoUrl,
      trackingDelivered: tx.attributes?.lastTransition === CARRIER_DELIVERED,
    });
    if (refusal) {
      // Kept on the order, so the buyer and CapeSwap see that it was refused and why
      const claim = meta[K.claim] || {};
      const refused = [
        ...(Array.isArray(claim.refused) ? claim.refused : []),
        { why: refusal, reason: reasonType, at },
      ];
      await orders.writeMetadata(client, transactionId, {
        [K.claim]: { ...claim, refused: refused.slice(-REFUSED_KEEP) },
      });
      orders.log({ event: 'claim-refused', why: refusal });
      conflict(res, refusal);
      return null;
    }
    const disputeReason =
      typeof protectedData.disputeReason === 'string'
        ? protectedData.disputeReason.slice(0, 2000)
        : '';
    return {
      params: {
        protectedData: {
          ...(disputeReason ? { disputeReason } : {}),
          ...(reasonType ? { disputeReasonType: reasonType } : {}),
          ...(videoUrl ? { capeswapClaimVideo: videoUrl } : {}),
        },
      },
      after: async () => {
        const claim = meta[K.claim] || {};
        await orders.writeMetadata(client, transactionId, {
          [K.claim]: {
            ...claim,
            reason: reasonType,
            sealed,
            ...(videoRequired && !sealed ? { videoRule: 'value' } : {}),
            ...(videoUrl ? { videoUrl } : {}),
            at,
          },
        });
      },
    };
  }

  if (transition === 'transition/add-return-label') {
    // Protection suite 2.2: first the buyer's photo of the factory stamp
    if (guards.returnStampMissing(tx, env)) {
      conflict(res, 'stamp-needed');
      return null;
    }
    if (!meta[K.returnLabel]?.labelKey) {
      conflict(res, 'label-needed');
      return null;
    }
    // Anti-scam layer 4: only a CapeSwap return label
    if (isLayerOn('labelReturns', env) && !capeswapReturnLabelOf(meta)) {
      conflict(res, 'capeswap-label-needed');
      return null;
    }
    return { params: {} };
  }

  // Anti-scam layer 4: the buyer only says they dropped it off. The tracking is the CapeSwap
  // label's, never a number the buyer types. Layer 1: the weight on their drop-off receipt,
  // when they type it.
  const capeswapLabel = capeswapReturnLabelOf(meta);
  if (
    transition === 'transition/mark-return-shipped' &&
    isLayerOn('labelReturns', env) &&
    capeswapLabel
  ) {
    const receiptOz = scamCore.parseWeightOz(body.weight);
    if (body.weight != null && `${body.weight}`.trim() !== '' && receiptOz == null) {
      sendError(res, 'bad-request', { reason: 'weight', statusText: 'capeswapClaims/weight' });
      return null;
    }
    await orders.writeMetadata(client, transactionId, {
      [K.returnTracking]: {
        carrier: capeswapLabel.carrier,
        number: capeswapLabel.trackingNumber,
        at,
        capeswapLabel: true,
      },
    });
    return {
      params: {},
      after:
        receiptOz != null && isLayerOn('weightMatch', env)
          ? () =>
              weights.saveWeightReading({
                client,
                tx,
                reading: { side: 'return', source: 'buyer-receipt', oz: receiptOz, by: 'customer' },
                env,
              })
          : null,
    };
  }

  if (transition === 'transition/mark-return-shipped') {
    const checked = trackingCore.checkTracking({
      carrier: body.carrier,
      number: body.number,
      allowTest: isShippoTestKey(env),
    });
    if (!checked.ok) {
      sendError(res, 'bad-request', {
        reason: checked.reason,
        statusText: `capeswapClaims/tracking-${checked.reason}`,
      });
      return null;
    }
    await orders.writeMetadata(client, transactionId, {
      [K.returnTracking]: { carrier: checked.carrier, number: checked.number, at },
    });
    return { params: {} };
  }

  if (transition === 'transition/refund-after-return-check') {
    const check = meta[K.returnCheck] || {};
    const videoUrl = sealedCore.videoLinkOf(body.videoUrl);
    await orders.writeMetadata(client, transactionId, {
      [K.returnCheck]: { ...check, matches: true, ...(videoUrl ? { videoUrl } : {}), at },
    });
    return { params: {}, after: () => orders.markWonClaim(client, tx, { why: 'return-matches' }) };
  }

  if (transition === 'transition/decline-return') {
    const check = meta[K.returnCheck] || {};
    const videoUrl = sealedCore.videoLinkOf(body.videoUrl);
    const photos = Array.isArray(check.photos) ? check.photos : [];
    if (!videoUrl && photos.length === 0) {
      conflict(res, 'return-proof-needed');
      return null;
    }
    await orders.writeMetadata(client, transactionId, {
      [K.returnCheck]: {
        ...check,
        matches: false,
        ...(videoUrl ? { videoUrl } : {}),
        note: cleanNote(body.note),
        at,
      },
    });
    return { params: {} };
  }

  if (transition === 'transition/mark-return-received') {
    // Protection suite 3.3: "it arrived" starts the timer that refunds the buyer by itself. A
    // return that weighs something else waits for an admin first.
    if (guards.isWeightHeld(tx, env)) {
      conflict(res, 'weight-mismatch');
      return null;
    }
    const tracking = meta[K.returnTracking] || {};
    await orders.writeMetadata(client, transactionId, {
      [K.returnTracking]: { ...tracking, receivedBySellerAt: at },
    });
    return { params: {} };
  }

  sendError(res, 'bad-request');
  return null;
};

const step = async (req, res, { env = process.env } = {}) => {
  const { transactionId, transition } = req.body || {};
  try {
    // Orders already on the claims version keep working while the switch is off
    if (!fromVersion(env)) {
      return sendError(res, 'not-found');
    }
    if (!claimsCore.isServerRunStep(transition)) {
      return sendError(res, 'bad-request');
    }
    const ready = await start(req, res, {
      transactionId: `${transactionId || ''}`,
      limit: stepLimit,
      needOn: false,
    });
    if (!ready) {
      return null;
    }
    const { client, order, role } = ready;
    if (!orders.isClaimsOrderTx(order.tx, env)) {
      return conflict(res, 'not-claims-order');
    }
    if (ROLE_OF_STEP[transition] !== role) {
      return sendError(res, 'not-allowed');
    }
    // Protection suite 2.3: nothing moves while the buyer's bank decides, and nothing is
    // refunded after the bank gave the money back
    if (guards.isFrozen(order.tx)) {
      return conflict(res, 'bank-dispute');
    }
    const prepared = await prepareStep({ req, res, client, order, transition, env });
    if (!prepared) {
      return null;
    }
    const trustedSdk = await getTrustedSdk(req, res);
    const response = await trustedSdk.transactions.transition(
      { id: new UUID(ready.transactionId), transition, params: prepared.params },
      { expand: true }
    );
    if (prepared.after) {
      try {
        await prepared.after();
      } catch (e) {
        orders.log({ event: 'after-step-failed', status: e?.status || null });
      }
    }
    orders.log({ event: 'step', transition });
    const { status, statusText, data } = response;
    return res
      .status(status)
      .set('Content-Type', 'application/transit+json')
      .send(serialize({ status, statusText, data }))
      .end();
  } catch (e) {
    orders.log({ event: 'step-failed', transition, status: e?.status || null });
    return handleError(res, e, { skipErrorLogging: e?.status === 409 });
  }
};

// ------------------------------------------------------------------ evidence

const evidence = async (req, res, { env = process.env } = {}) => {
  try {
    const ready = await start(req, res, {
      transactionId: req.query?.transactionId,
      limit: readLimit,
      needOn: false,
    });
    if (!ready) {
      return null;
    }
    if (!fromVersion(env) && !isSealedProtectionOn(env)) {
      return sendError(res, 'not-found');
    }
    return sendOk(res, {
      evidence: await orders.fullEvidenceOf(ready.order, ready.role, env),
      role: ready.role,
    });
  } catch (e) {
    orders.log({ event: 'evidence-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

// ------------------------------------------------------------------ files

const LOT_KIND = `box-${orderCore.LOT_SLOT}`;
const BOX_KINDS = [...settings.boxPhotoSlots.map(slot => `box-${slot}`), LOT_KIND];
// Protection suite 2.2: the buyer's photo of the factory stamp. A photo that doesn't show it is
// taken again; after this many tries it is kept for a person to look at.
const STAMP_KIND = 'return-stamp';
const STAMP_TRIES = 2;
// Anti-swap round 2, gap 1: packing photos of an open or loose item of $150 or more
const PACK_KINDS = antiSwapSettings.packingPhotoSlots.map(slot => `pack-${slot}`);

// The seller's stamp photo from storage, and the AI's comparison. Never throws: without an answer
// it is "unsure", and a person looks.
const checkStamp = async ({ meta, cleaned, env }) => {
  const key = orderCore.outboundStampOf(meta)?.photoKey;
  try {
    const bytes = key ? await storage.readStoredBytes(key, { env }) : null;
    const contentType = `${key}`.endsWith('.png') ? 'image/png' : 'image/jpeg';
    return await compareStamps({
      before: bytes ? { bytes, contentType } : null,
      after: { bytes: cleaned.bytes, contentType: cleaned.contentType },
      env,
    });
  } catch (e) {
    return { result: 'unsure', why: 'failed', reason: '' };
  }
};

const upload = async (req, res, { env = process.env } = {}) => {
  const kind = `${req.query?.kind || ''}`;
  if (
    !BOX_KINDS.includes(kind) &&
    !PACK_KINDS.includes(kind) &&
    kind !== STAMP_KIND &&
    kind !== 'return-photo' &&
    kind !== 'return-label'
  ) {
    return sendError(res, 'bad-request');
  }
  try {
    const ready = await start(req, res, {
      transactionId: req.query?.transactionId,
      limit: uploadLimit,
      needOn: false,
    });
    if (!ready) {
      return null;
    }
    const { client, order, role, transactionId } = ready;
    const { tx, listing } = order;
    const meta = orders.metadataOf(tx);
    const last = tx.attributes?.lastTransition;
    const state = claimsCore.claimStateAfter(last);
    const isSeller = role === claimsCore.PROVIDER;
    const isAdmin = role === 'admin';
    if (!orders.isClaimsOrderTx(tx, env)) {
      return conflict(res, 'not-claims-order');
    }

    // Who can add what, and when
    if (BOX_KINDS.includes(kind)) {
      if (!isSeller) {
        return sendError(res, 'not-allowed');
      }
      if (!orders.isSealedOrder(tx, listing) || !PAID_STEPS.includes(last)) {
        return conflict(res, 'not-open');
      }
      if (kind === LOT_KIND && !orders.needsLotCodeOf(order, env)) {
        return conflict(res, 'not-open');
      }
    } else if (kind === STAMP_KIND) {
      if (role !== claimsCore.CUSTOMER) {
        return sendError(res, 'not-allowed');
      }
      // One photo, once it was kept: it can't be tried again until it "matches"
      if (!guards.returnStampViewOf(meta, state, role, env)?.open) {
        return conflict(res, 'not-open');
      }
    } else if (PACK_KINDS.includes(kind)) {
      if (!isSeller) {
        return sendError(res, 'not-allowed');
      }
      if (!orders.needsPackingOf(order, env) || !PAID_STEPS.includes(last)) {
        return conflict(res, 'not-open');
      }
    } else if (kind === 'return-photo') {
      if (!isSeller) {
        return sendError(res, 'not-allowed');
      }
      if (state !== claimsCore.STATES.RETURN_DELIVERED) {
        return conflict(res, 'not-open');
      }
      const photos = meta[K.returnCheck]?.photos || [];
      if (photos.length >= settings.returnPhotosMax) {
        return conflict(res, 'full');
      }
    } else if (kind === 'return-label') {
      if (!isSeller && !isAdmin) {
        return sendError(res, 'not-allowed');
      }
      if (state !== claimsCore.STATES.RETURN_LABEL_DUE) {
        return conflict(res, 'not-open');
      }
      // Anti-scam layer 4: returns ship only on a CapeSwap label, never an uploaded one
      if (isLayerOn('labelReturns', env)) {
        return conflict(res, 'capeswap-label-only');
      }
    }

    const body = req.body;
    if (!Buffer.isBuffer(body) || body.length === 0) {
      return sendError(res, 'photo-type');
    }
    const isPdf = body.slice(0, 5).toString('latin1') === '%PDF-';
    const cleaned =
      kind === 'return-label' && isPdf
        ? storage.checkLabelPdf(body)
        : storage.cleanPrivatePhoto(body);
    if (!cleaned.ok) {
      return sendError(res, cleaned.error === 'too-large' ? 'too-large' : 'photo-type', {
        reason: cleaned.error,
      });
    }
    // Protection suite 2.2: the AI compares the buyer's stamp photo with the seller's
    let stampCheck = null;
    if (kind === STAMP_KIND) {
      const saved = meta[suite.lotCode.returnKey] || {};
      const tries = (Number.isInteger(saved.tries) ? saved.tries : 0) + 1;
      stampCheck = { ...(await checkStamp({ meta, cleaned, env })), tries };
      if (stampCheck.result === 'unclear') {
        if (tries <= STAMP_TRIES) {
          await orders.writeMetadata(client, transactionId, {
            [suite.lotCode.returnKey]: { ...saved, tries },
          });
          return send(res, 422, { ok: false, error: 'stamp-unclear' });
        }
        stampCheck = { ...stampCheck, result: 'unsure', why: 'unclear' };
      }
    }
    const purpose = BOX_KINDS.includes(kind)
      ? 'box-photo'
      : kind === STAMP_KIND
      ? 'return-lot'
      : PACK_KINDS.includes(kind)
      ? 'packing-photo'
      : kind === 'return-photo'
      ? 'return-check'
      : 'return-label';
    const key = await storage.putPrivatePhoto({
      bytes: cleaned.bytes,
      contentType: cleaned.contentType,
      purpose,
      env,
    });
    const at = nowIso();
    // Anti-swap round 2, gap 3: the photo's fingerprints and original-file details (labels are
    // not photos and keep none)
    const record =
      kind === 'return-label' ? null : photoRecordFor(req, body, cleaned.bytes, at, env);
    const extra = record ? { received: record.received, storedSha256: record.storedSha256 } : {};
    const original = record?.original ? { original: record.original } : {};
    let metadata;
    if (PACK_KINDS.includes(kind)) {
      const slot = kind.replace(/^pack-/, '');
      const packing = meta[orders.PACKING_KEY] || {};
      const before = packing.photos?.[slot]?.photoKey;
      const photos = {
        ...(packing.photos || {}),
        [slot]: { photoKey: key, at, ...extra, ...original },
      };
      const done = antiSwapCore.packingPhotosStateOf({ ...packing, photos }).done;
      metadata = {
        [orders.PACKING_KEY]: {
          ...packing,
          photos,
          ...(done ? { doneAt: packing.doneAt || at } : {}),
        },
      };
      if (before) {
        storage.deletePrivatePhoto(before, { env }).catch(() => null);
      }
    } else if (BOX_KINDS.includes(kind)) {
      const slot = kind.replace(/^box-/, '');
      const box = meta[K.boxPhotos] || {};
      const before = box.photos?.[slot]?.photoKey;
      const photos = {
        ...(box.photos || {}),
        [slot]: { photoKey: key, at, ...extra, ...original },
      };
      const state2 = orders.boxStateOf(order, env, { ...box, photos });
      metadata = {
        [K.boxPhotos]: { ...box, photos, ...(state2.done ? { doneAt: box.doneAt || at } : {}) },
      };
      if (before) {
        storage.deletePrivatePhoto(before, { env }).catch(() => null);
      }
    } else if (kind === STAMP_KIND) {
      // The buyer can read the order, so what the comparison said is kept in private storage
      const { tries, ...check } = stampCheck;
      await saveStampCheck({ transactionId, photoKey: key, check: { ...check, at }, env });
      metadata = {
        [suite.lotCode.returnKey]: {
          photo: { photoKey: key, at, ...extra, ...original },
          tries,
        },
      };
    } else if (kind === 'return-photo') {
      const check = meta[K.returnCheck] || {};
      metadata = {
        [K.returnCheck]: {
          ...check,
          photos: [...(check.photos || []), { photoKey: key, at, ...extra, ...original }],
        },
      };
    } else {
      const before = meta[K.returnLabel]?.labelKey;
      metadata = {
        [K.returnLabel]: {
          labelKey: key,
          contentType: cleaned.contentType,
          at,
          by: isAdmin ? 'admin' : 'seller',
        },
      };
      if (before) {
        storage.deletePrivatePhoto(before, { env }).catch(() => null);
      }
    }
    await orders.writeMetadata(client, transactionId, metadata);
    orders.log({
      event: 'file-stored',
      kind: BOX_KINDS.includes(kind) ? 'box' : PACK_KINDS.includes(kind) ? 'packing' : kind,
    });
    const updated = {
      ...order,
      tx: { ...tx, attributes: { ...tx.attributes, metadata: { ...meta, ...metadata } } },
    };
    return sendOk(res, { evidence: await orders.fullEvidenceOf(updated, role, env) });
  } catch (e) {
    orders.log({
      event: 'file-failed',
      status: e?.status || null,
      message: `${e?.message || ''}`.slice(0, 40),
    });
    return sendError(res, e?.message === 'setup-needed' ? 'setup-needed' : 'failed');
  }
};

const sticker = async (req, res, { env = process.env } = {}) => {
  try {
    const ready = await start(req, res, {
      transactionId: req.body?.transactionId,
      limit: uploadLimit,
      needOn: false,
    });
    if (!ready) {
      return null;
    }
    const { client, order, role, transactionId } = ready;
    const { tx, listing } = order;
    // Anti-swap round 2, gap 1: the same field for the numbered tamper tag on packed items
    const forPacking = req.body?.target === 'packing';
    if (role !== claimsCore.PROVIDER) {
      return sendError(res, 'not-allowed');
    }
    if (
      !orders.isClaimsOrderTx(tx, env) ||
      !(forPacking ? orders.needsPackingOf(order, env) : orders.isSealedOrder(tx, listing)) ||
      !PAID_STEPS.includes(tx.attributes?.lastTransition)
    ) {
      return conflict(res, 'not-open');
    }
    const value = sealedCore.stickerOf(req.body?.sticker);
    if (value == null) {
      return sendError(res, 'bad-request', { reason: 'sticker' });
    }
    const metaKey = forPacking ? orders.PACKING_KEY : K.boxPhotos;
    const field = forPacking ? 'tag' : 'sticker';
    const saved = orders.metadataOf(tx)[metaKey] || {};
    const next = { ...saved, [field]: value || null };
    await orders.writeMetadata(client, transactionId, { [metaKey]: next });
    const meta = { ...orders.metadataOf(tx), [metaKey]: next };
    const updated = { ...order, tx: { ...tx, attributes: { ...tx.attributes, metadata: meta } } };
    return sendOk(res, { evidence: await orders.fullEvidenceOf(updated, role, env) });
  } catch (e) {
    orders.log({ event: 'sticker-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

// ------------------------------------------------------------------ buyer record

const ratingsOf = async (sdk, buyerId) => {
  try {
    const res = await sdk.reviews.query({
      subjectId: new UUID(buyerId),
      type: 'ofCustomer',
      state: 'public',
      perPage: 100,
    });
    return (res?.data?.data || []).map(r => r?.attributes?.rating).filter(Number.isInteger);
  } catch (e) {
    return [];
  }
};

const buyerRecord = async (req, res) => {
  try {
    const ready = await start(req, res, {
      transactionId: req.query?.transactionId,
      limit: readLimit,
    });
    if (!ready) {
      return null;
    }
    const { client, order, role } = ready;
    if (role !== claimsCore.PROVIDER && role !== 'admin') {
      return sendError(res, 'not-found');
    }
    const { txs } = await fetchBuyerOrders(client, order.customerId);
    const ratings = await ratingsOf(ready.who.sdk, order.customerId);
    const record = sealedCore.buyerRecordOf(txs, ratings);
    return sendOk(res, { record, trusted: sealedCore.isTrustedRecord(record) });
  } catch (e) {
    orders.log({ event: 'record-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

const myRecord = async (req, res) => {
  if (!isSealedProtectionOn()) {
    return sendError(res, 'not-found');
  }
  try {
    const who = await requireUser(req, res);
    if (!who || !readLimit(res, who.userId)) {
      return null;
    }
    const txs = await fetchOwnOrders(who.sdk);
    const ratings = await ratingsOf(who.sdk, who.userId);
    const record = sealedCore.buyerRecordOf(txs, ratings);
    return sendOk(res, {
      record,
      trusted: sealedCore.isTrustedRecord(record),
      gap: sealedCore.trustedGapOf(record),
    });
  } catch (e) {
    orders.log({ event: 'my-record-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

// ------------------------------------------------------------------ admin

const OPEN_LAST_STEPS = [
  ...claimsCore.CLAIM_OPEN_STEPS,
  ...claimsCore.STEP_NAMES.filter(n => claimsCore.RETURN_STATES.includes(claimsCore.STEPS[n].to)),
];
const ADMIN_PAGES = 10;

const adminList = async (req, res, { env = process.env } = {}) => {
  if (!isSealedProtectionOn(env) && !fromVersion(env)) {
    return sendError(res, 'not-found');
  }
  try {
    const client = getIntegrationClient();
    if (!client) {
      return sendError(res, 'setup-needed');
    }
    const who = await requireUser(req, res, { admin: true });
    if (!who || !adminLimit(res, who.userId)) {
      return null;
    }
    const found = [];
    for (let page = 1; page <= ADMIN_PAGES; page += 1) {
      const result = await client.get('transactions/query', {
        lastTransitions: OPEN_LAST_STEPS.join(','),
        include: 'customer,provider,listing',
        perPage: 100,
        page,
      });
      const lookup = new Map();
      (result?.included || []).forEach(r => lookup.set(`${r.type}/${idOf(r.id)}`, r));
      for (const tx of result?.data || []) {
        const listingId = idOf(tx.relationships?.listing?.data?.id);
        const customerId = idOf(tx.relationships?.customer?.data?.id);
        const providerId = idOf(tx.relationships?.provider?.data?.id);
        const listing = listingId ? lookup.get(`listing/${listingId}`) : null;
        const nameOf = id => lookup.get(`user/${id}`)?.attributes?.profile?.displayName || '';
        const protectedData = tx.attributes?.protectedData || {};
        found.push({
          id: idOf(tx.id),
          title: listing?.attributes?.title || '',
          listingId,
          buyer: { id: customerId, name: nameOf(customerId) },
          seller: { id: providerId, name: nameOf(providerId) },
          payin: tx.attributes?.payinTotal || null,
          disputeReason: `${protectedData.disputeReason || ''}`.slice(0, 2000),
          disputeReasonType: protectedData.disputeReasonType || null,
          evidence: await orders.fullEvidenceOf({ tx, listing }, 'admin', env),
        });
      }
      if (page >= (result?.meta?.totalPages || 1)) {
        break;
      }
    }
    found.sort((a, b) =>
      (a.evidence.lastTransitionedAt || '') < (b.evidence.lastTransitionedAt || '') ? -1 : 1
    );
    // Anti-swap round 2: the page then offers the evidence page for any order
    return sendOk(res, { claims: found, antiSwap: isAntiSwapOn(env) });
  } catch (e) {
    orders.log({ event: 'admin-list-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

// What an admin can do in each state: action -> { step, then }
// Protection suite 3.3: "I looked at the weights, go on" (no order step)
const CLEAR_WEIGHT = 'clear-weight';

const ADMIN_ACTIONS = {
  disputed: {
    // Approve for a return (claims orders only): the seller adds the label
    'approve-return': { step: 'transition/operator-approve-return', claimsOnly: true },
    // Deny: the seller is paid; a lost claim
    deny: { step: 'transition/mark-received-from-disputed', lost: true },
    // Refund without a return (an item that never arrived)
    'refund-no-return': { step: 'transition/cancel-from-disputed', won: true },
  },
  'return-label-due': {
    // The label an admin uploaded for the seller is ready
    'label-ready': { step: 'transition/operator-add-return-label', needsLabel: true },
  },
  'return-shipped': {
    // The return arrived (tracking didn't say so)
    'return-delivered': { step: 'transition/operator-mark-return-delivered', weighs: true },
  },
  'return-review': {
    // A swap or damage the buyer caused: the seller is paid and the buyer is banned
    'deny-swap': { step: 'transition/operator-deny-after-return', lost: true, ban: true },
    // The buyer is refunded
    'refund-after-return': {
      step: 'transition/operator-refund-after-return',
      won: true,
      weighs: true,
    },
  },
};

const adminDecide = async (req, res, { env = process.env } = {}) => {
  const { transactionId, action } = req.body || {};
  try {
    const ready = await start(req, res, {
      transactionId,
      limit: adminLimit,
      admin: true,
      needOn: false,
    });
    if (!ready) {
      return null;
    }
    const { client, order } = ready;
    const { tx } = order;
    const state = claimsCore.claimStateAfter(tx.attributes?.lastTransition);
    // Protection suite 3.3: the admin looked at both weights, and the return goes on
    if (action === CLEAR_WEIGHT) {
      if (!guards.isWeightHeld(tx, env)) {
        return conflict(res, 'not-open');
      }
      const audit = orders.metadataOf(tx)[suite.weight.key];
      await orders.writeMetadata(client, transactionId, {
        [suite.weight.key]: { ...audit, clearedAt: nowIso(), clearedBy: 'admin' },
      });
      orders.log({ event: 'weight-cleared' });
      return sendOk(res, { state });
    }
    const rule = ADMIN_ACTIONS[state]?.[action];
    if (!rule) {
      return conflict(res, 'not-open');
    }
    // Protection suite 2.3: a second refund, or a payout, while the bank decides
    if (guards.isFrozen(tx)) {
      return conflict(res, 'bank-dispute');
    }
    const isClaims = orders.isClaimsOrderTx(tx, env);
    if (rule.claimsOnly && !isClaims) {
      return conflict(res, 'old-order');
    }
    // Protection suite 2.2: a return label waits for the buyer's photo of the factory stamp
    if ((action === 'approve-return' || rule.needsLabel) && guards.returnStampMissing(tx, env)) {
      return conflict(res, 'stamp-needed');
    }
    // Protection suite 3.3: no refund, and no refund timer, before someone looked at the weights
    if (rule.weighs && guards.isWeightHeld(tx, env)) {
      return conflict(res, 'weight-mismatch');
    }
    if (rule.needsLabel && !orders.metadataOf(tx)[K.returnLabel]?.labelKey) {
      return conflict(res, 'label-needed');
    }
    // Anti-scam layer 4: only a CapeSwap return label
    if (
      rule.needsLabel &&
      isLayerOn('labelReturns', env) &&
      !capeswapReturnLabelOf(orders.metadataOf(tx))
    ) {
      return conflict(res, 'capeswap-label-needed');
    }
    const note = cleanNote(req.body?.note);
    await orders.runOperatorStep(client, transactionId, rule.step);
    const fresh = (await orders.loadOrder(client, transactionId))?.tx || tx;
    // why: the action, which the order page explains to the buyer and the seller
    if (rule.lost) {
      await orders.markLostClaim(client, fresh, { ban: !!rule.ban, why: action, adminNote: note });
    } else if (rule.won) {
      await orders.markWonClaim(client, fresh, { why: action, adminNote: note });
    }
    orders.log({ event: 'admin-decided', action });
    return sendOk(res, { state: claimsCore.STEPS[rule.step]?.to || null });
  } catch (e) {
    orders.log({ event: 'admin-decide-failed', action, status: e?.status || null });
    return sendError(res, 'failed');
  }
};

// ------------------------------------------------------------------ evidence bundle

/**
 * Anti-swap round 2, gap 4: one order's evidence in one answer, for an admin who answers a
 * bank chargeback (a Stripe dispute) or reviews a claim. Any order, with or without a claim.
 * Read-only: nothing on the order changes. 404 while ANTI_SWAP_PLUS is off.
 *
 *   order        who, what, how much, when, the process version
 *   timeline     every step of the order with its time
 *   shipping     the address it went to, the seller's tracking or CapeSwap label, where the
 *                carrier's tracking stands, the photo taken before shipping (over $300)
 *   evidence     what the claims page shows admins: box and packing photos (with the tamper
 *                number), the buyer's checkout "yes", the claim and its video link, the return
 *                label, the return's tracking and the seller's check (photos, video, note)
 *   claimText    the buyer's own words and reason
 *   claimPhotos  the buyer's claim photos, with their fingerprints and original-file details
 */
const adminEvidenceBundle = async (req, res, { env = process.env } = {}) => {
  if (!isAntiSwapOn(env)) {
    return sendError(res, 'not-found');
  }
  try {
    const ready = await start(req, res, {
      transactionId: req.query?.transactionId,
      limit: adminLimit,
      admin: true,
      needOn: false,
    });
    if (!ready) {
      return null;
    }
    const { order, transactionId } = ready;
    const { tx, listing } = order;
    const a = tx.attributes || {};
    const meta = orders.metadataOf(tx);
    const protectedData = a.protectedData || {};
    const nameOf = user => user?.attributes?.profile?.displayName || '';
    const itemCents = orders.itemCentsOfTx(tx);
    const details = protectedData.shippingDetails || {};
    const address = details.address || {};
    const shipPhoto = shipPhotoCore.shipPhotoOf(meta);
    const label = labelsCore.labelOf(meta);
    const labelTracking = labelsCore.labelTrackingOf(meta);
    const sellerTracking = afterDeliveryCore.trackingOf(meta);
    const claimPhotos = disputePhotosCore.disputePhotosOf(meta).map(p => ({
      addedAt: p.addedAt,
      url: storage.privatePhotoLink(p.photoKey),
      record: orders.recordOf(p),
    }));
    orders.log({ event: 'evidence-bundle' });
    return sendOk(res, {
      order: {
        id: transactionId,
        title: listing?.attributes?.title || '',
        listingId: idOf(listing?.id),
        buyer: { id: order.customerId, name: nameOf(order.customer) },
        seller: { id: order.providerId, name: nameOf(order.provider) },
        payinTotal: a.payinTotal || null,
        payoutTotal: a.payoutTotal || null,
        itemCents,
        signatureRule: labelsCore.needsSignatureAndInsurance(itemCents),
        createdAt: a.createdAt || null,
        processName: a.processName || null,
        processVersion: a.processVersion || null,
        lastTransition: a.lastTransition || null,
        lastTransitionedAt: a.lastTransitionedAt || null,
        delivery: protectedData.deliveryMethod || null,
      },
      timeline: (Array.isArray(a.transitions) ? a.transitions : []).map(t => ({
        transition: t.transition,
        at: t.createdAt || null,
        by: t.by || null,
      })),
      shipping: {
        address: address.line1
          ? {
              name: `${details.name || ''}`.slice(0, 120),
              line1: `${address.line1 || ''}`.slice(0, 120),
              line2: `${address.line2 || ''}`.slice(0, 120),
              city: `${address.city || ''}`.slice(0, 80),
              state: `${address.state || ''}`.slice(0, 40),
              postalCode: `${address.postalCode || ''}`.slice(0, 20),
            }
          : null,
        sellerTracking,
        label: label ? { carrier: label.carrier, trackingNumber: label.trackingNumber } : null,
        labelTracking,
        shipPhoto: shipPhoto
          ? {
              url: storage.privatePhotoLink(shipPhoto.photoKey),
              code: shipPhoto.code,
              takenAt: shipPhoto.takenAt,
            }
          : null,
      },
      evidence: await orders.fullEvidenceOf(order, 'admin', env),
      claimText: {
        reason: `${protectedData.disputeReason || ''}`.slice(0, 2000),
        reasonType: protectedData.disputeReasonType || null,
        videoUrl: protectedData.capeswapClaimVideo || null,
      },
      claimPhotos,
    });
  } catch (e) {
    orders.log({ event: 'evidence-bundle-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

// Admins: run the hourly return look now (for tests; it does nothing new otherwise)
const adminLookNow = async (req, res) => {
  try {
    const who = await requireUser(req, res, { admin: true });
    if (!who || !adminLimit(res, who.userId)) {
      return null;
    }
    const counts = await lookNowIfRunning();
    return sendOk(res, { counts });
  } catch (e) {
    return sendError(res, 'failed');
  }
};

module.exports = {
  adminEvidenceBundle,
  adminLookNow,
  step,
  evidence,
  upload,
  sticker,
  buyerRecord,
  myRecord,
  adminList,
  adminDecide,
  ADMIN_ACTIONS,
  ROLE_OF_STEP,
};
