/**
 * CapeSwap labels, Build 5: the address the label company sends tracking updates to.
 *
 *   POST /api/capeswap/labels/tracking-update?token=<CAPESWAP_LABELS_WEBHOOK_TOKEN>
 *
 * Mounted in server/index.js before staging's password check (the label company can't type the
 * password), so the token is what keeps others out: CapeSwap's own secret (not the label
 * company's key), which Brandon makes and pastes in Render and in the label company's webhook
 * page. While the switch is off or the token isn't set, the address answers "not found".
 *
 * It answers right away (the label company wants an answer within 3 seconds), then:
 * - reads which order it is from the note CapeSwap put on the tracking number when the label
 *   was bought ("capeswap-order:<id>"), and checks the number is that order's label's;
 * - asks the label company for the status itself (the update's own words aren't trusted);
 * - saves the status, its date and the first delivered date on the order (metadata).
 *
 * Protection suite (PROTECT_WEIGHT_AUDIT): once the parcel moves, the carrier's own weight is
 * asked for too, for the label out and for a CapeSwap return label ("capeswap-return:<id>").
 *
 * A tracking update NEVER starts an order step, marks an order shipped or delivered, or starts
 * or changes a payout. Nothing about people or places is logged.
 */
const crypto = require('crypto');

const configLabels = require('../../src/config/configCapeSwapLabels');
const { labelOf, labelTrackingOf } = require('../../src/util/capeswapLabelsCore');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const { isSwitchOn } = require('../api-util/capeswapLabels/settings');
const { isLabelsOn, labelsShippo, log } = require('../api-util/capeswapLabels/setup');
const { loadOrder, ORDER_NOTE_PREFIX } = require('../api-util/capeswapLabels/orders');
const { refreshTracking, trackedNumberOf } = require('../api-util/capeswapLabels/tracking');
const { isProtectionOn } = require('../api-util/capeswapProtection/settings');
const { saveCarrierWeight } = require('../api-util/capeswapProtection/carrierWeights');
const antiScam = require('../../src/config/configAntiScam');
const sealed = require('../../src/config/configSealedProtection');

const PATH = '/api/capeswap/labels/tracking-update';
const NOTE_PATTERN = new RegExp(
  `^${ORDER_NOTE_PREFIX}([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$`,
  'i'
);

const RETURN_NOTE_PATTERN = new RegExp(
  `^${antiScam.labelReturns.labelNotePrefix}([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$`,
  'i'
);

const tokenOf = env => {
  const token = `${env[configLabels.webhookTokenSetting] || ''}`.trim();
  return token.length >= configLabels.webhookTokenMinLength ? token : null;
};

// Compares without giving away how much matched
const sameSecret = (given, expected) => {
  if (typeof given !== 'string' || !given) {
    return false;
  }
  const a = crypto
    .createHash('sha256')
    .update(given)
    .digest();
  const b = crypto
    .createHash('sha256')
    .update(expected)
    .digest();
  return crypto.timingSafeEqual(a, b);
};

/**
 * Protection suite 3.3: an update about a CapeSwap return label. Only the weight is saved (the
 * return watch moves the order on).
 */
const handleReturnUpdate = async (txId, data, { env, transport, now }) => {
  const client = getIntegrationClient();
  if (!client) {
    return 'setup-needed';
  }
  const { tx } = await loadOrder(client, txId, 'provider');
  const label = tx?.attributes?.metadata?.[sealed.keys.returnLabel]?.capeswap;
  if (!label || label.trackingNumber !== `${data.tracking_number || ''}`.trim()) {
    return 'ignored-other-number';
  }
  const next = await saveCarrierWeight({ client, tx, side: 'return', env, transport, now });
  return next === tx ? 'return-unchanged' : 'return-weight-saved';
};

/**
 * Works through one update (after the answer was sent).
 *
 * @returns {Promise<string>} what happened, for the log and the tests
 */
const handleUpdate = async (body, { env, transport, now }) => {
  if (body?.event !== 'track_updated') {
    return 'ignored-event';
  }
  const data = body.data || {};
  const note = typeof data.metadata === 'string' ? data.metadata.trim() : '';
  const back = note.match(RETURN_NOTE_PATTERN);
  if (back && isProtectionOn('weightAudit', env)) {
    return handleReturnUpdate(back[1].toLowerCase(), data, { env, transport, now });
  }
  const match = note.match(NOTE_PATTERN);
  if (!match || typeof data.carrier !== 'string' || typeof data.tracking_number !== 'string') {
    return 'ignored-no-order';
  }
  const txId = match[1].toLowerCase();
  const client = getIntegrationClient();
  if (!client) {
    return 'setup-needed';
  }
  const { tx } = await loadOrder(client, txId, 'provider');
  const metadata = tx?.attributes?.metadata;
  const label = labelOf(metadata);
  if (!label) {
    return 'ignored-no-label';
  }
  const saved = labelTrackingOf(metadata);
  const expected = trackedNumberOf(label, saved);
  if (
    expected.carrier !== data.carrier.trim().toLowerCase() ||
    expected.number !== data.tracking_number.trim()
  ) {
    return 'ignored-other-number';
  }
  const result = await refreshTracking({
    shippo: labelsShippo({ env, transport, accountId: label.account }),
    client,
    txId,
    label,
    saved,
    now: now || new Date(),
  });
  // Protection suite 3.3: the carrier's own weight, once the parcel moves (never throws)
  if (['TRANSIT', 'DELIVERED'].includes(result.tracking?.status)) {
    await saveCarrierWeight({ client, tx, side: 'outbound', env, transport, now });
  }
  return result.saved ? `saved-${result.tracking.status}` : 'unchanged';
};

/**
 * The tracking address. Answers 404 while off or not set up, 401 for a wrong token, 200 for
 * the rest (then works through the update).
 *
 * @returns {Promise<string|null>} what happened (tests)
 */
const webhook = async (req, res, { env = process.env, transport, now } = {}) => {
  const expected = tokenOf(env);
  if (!isSwitchOn(env) || !expected) {
    res.status(404).end();
    return null;
  }
  if (!sameSecret(req.query?.token, expected)) {
    log({ event: 'tracking-update', result: 'wrong-token' });
    res.status(401).end();
    return null;
  }
  res.status(200).json({ ok: true });
  if (!isLabelsOn(env)) {
    log({ event: 'tracking-update', result: 'labels-off' });
    return 'labels-off';
  }
  try {
    const result = await handleUpdate(req.body, { env, transport, now });
    log({ event: 'tracking-update', result });
    return result;
  } catch (e) {
    log({ event: 'tracking-update', result: 'failed', reason: e?.code || 'error' });
    return 'failed';
  }
};

module.exports = { PATH, webhook };
