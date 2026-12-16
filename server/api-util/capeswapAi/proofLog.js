/**
 * CapeSwap Photo proof: one log line for every attempt, on the listing (start, check,
 * confirm) and for the photo before shipping an order.
 *
 *   [capeswap-photo-proof] {"at":"2026-12-15T02:00:00.000Z","step":"check",
 *     "listingId":"6b20a88a-...","result":"failed","reason":"mismatch","ms":2913}
 *
 * Only the time, the listing or order ID, the step, the result, the reason and how long it
 * took. Never the photo, the code, the person or anything they typed. Search Render's logs
 * for "capeswap-photo-proof".
 */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const asId = value => (typeof value === 'string' && UUID_PATTERN.test(value) ? value : null);

const logProof = entry => {
  // eslint-disable-next-line no-console
  console.log(
    `[capeswap-photo-proof] ${JSON.stringify({ at: new Date().toISOString(), ...entry })}`
  );
};

// What the answer says happened: the outcome for a check, the state for a confirm
const resultOf = (step, body) => {
  if (!body) {
    return { result: 'error', reason: null };
  }
  if (body.ok === false) {
    return { result: 'refused', reason: body.error || null };
  }
  if (step === 'check') {
    return { result: body.outcome || 'ok', reason: body.why || null };
  }
  if (step === 'confirm') {
    return { result: body.state || 'ok', reason: null };
  }
  if (step === 'ship-photo') {
    // The handler says what the AI check said (req.capeswapProofResult); this is the fallback
    return { result: 'stored', reason: null };
  }
  return { result: 'code', reason: null };
};

/**
 * Wraps a route so every request to it is logged once, after it answered.
 *
 * @param {string} step 'start' | 'check' | 'confirm' | 'ship-photo'
 * @param {Function} handler (req, res, ...more) => Promise
 * @param {Function} idsOf (req) => { listingId?, transactionId? } read from the request; only
 *   real IDs are logged. A handler can also set req.capeswapProofIds when it learns the ID,
 *   and req.capeswapProofResult ({ result, reason }) to say what its check said.
 */
const withProofLog = (step, handler, idsOf) => async (req, res, ...more) => {
  const startedAt = Date.now();
  const json = res.json;
  let body = null;
  res.json = function captured(value) {
    body = value;
    return json.call(this, value);
  };
  try {
    return await handler(req, res, ...more);
  } finally {
    res.json = json;
    const ids = { ...(idsOf ? idsOf(req) : {}), ...(req.capeswapProofIds || {}) };
    logProof({
      step,
      ...(asId(ids.listingId) ? { listingId: ids.listingId } : {}),
      ...(asId(ids.transactionId) ? { transactionId: ids.transactionId } : {}),
      ...(req.capeswapProofResult || resultOf(step, body)),
      ms: Date.now() - startedAt,
    });
  }
};

module.exports = { withProofLog, logProof };
