/**
 * CapeSwap sealed item protection (SEALED_PROTECTION): small helpers for the website. The rules
 * are in capeswapClaimsCore.js and capeswapSealedCore.js; the settings come from
 * src/ducks/capeswapSealed.duck.js.
 */
import * as claimsCore from './capeswapClaimsCore';
import configSealedProtection from '../config/configSealedProtection';
import { apiBaseUrl } from './api';
import { firstsFetch } from './capeswapFirsts';
import { antiScamRefusalOf } from './capeswapAntiScam';
import { originalHeaders } from './capeswapOriginalPhoto';

/**
 * The alias a new order starts on: the claims alias while the protection is on.
 *
 * @param {string?} alias the listing's process alias
 * @param {Object?} settings { on, alias } from sealedSettingsOf
 * @returns {string?}
 */
export const claimsStartAlias = (alias, settings) =>
  claimsCore.startAliasFor(alias, { on: !!settings?.on, claimsAlias: settings?.alias || null });

/**
 * Is this order on the claims process? Its ship, claim and return steps then run through
 * CapeSwap's server (/api/capeswap/claims/step).
 *
 * @param {Object?} tx the transaction
 * @param {Object?} settings { fromVersion } from sealedSettingsOf
 * @returns {boolean}
 */
export const isClaimsTx = (tx, settings) =>
  claimsCore.isClaimsOrder(tx?.attributes, settings?.fromVersion);

/**
 * Does this step of this order go through CapeSwap's server?
 *
 * @param {Object?} tx
 * @param {string} transition
 * @param {Object?} settings
 * @returns {boolean}
 */
export const runsThroughClaimsServer = (tx, transition, settings) =>
  isClaimsTx(tx, settings) && claimsCore.isServerRunStep(transition);

// ================ Calls to this site's server ================ //

const enc = encodeURIComponent;
const CLAIMS_PREFIX = 'capeswapClaims/';
const TRUSTED_PREFIX = 'capeswapTrustedOnly/';
const SEALED_PREFIX = 'capeswapSealedAck/';

/**
 * What the order page shows about the box photos, the claim and the return, for the signed-in
 * buyer, seller or admin. { ok, evidence, role } or { ok: false, error }.
 */
export const fetchClaimsEvidence = transactionId =>
  firstsFetch(`/api/capeswap/claims/order?transactionId=${enc(transactionId)}`);

/**
 * Sends a box photo, a photo of the returned item, or the return label.
 *
 * @param {Object} params
 * @param {string} params.transactionId
 * @param {string} params.kind 'box-front' ... 'box-edition', 'return-photo', 'return-label'
 * @param {File|Blob} params.file a cleaned JPEG or PNG, or a PDF for the label
 * @returns {Promise<Object>} { ok, evidence } or { ok: false, error }
 */
export const uploadClaimsFile = ({ transactionId, kind, file, original = null }) => {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function' || !file) {
    return Promise.resolve({ ok: false, error: 'failed' });
  }
  return window
    .fetch(
      `${apiBaseUrl()}/api/capeswap/claims/file?transactionId=${enc(transactionId)}&kind=${enc(
        kind
      )}`,
      {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': file.type || 'image/jpeg',
          Accept: 'application/json',
          // Anti-swap round 2: the original photo's fingerprint and details (capeswapOriginalPhoto)
          ...originalHeaders(original),
        },
        body: file,
      }
    )
    .then(res =>
      res
        .json()
        .catch(() => ({}))
        .then(json => ({ status: res.status, ...json, ok: res.ok && json?.ok !== false }))
    )
    .catch(() => ({ ok: false, error: 'failed' }));
};

export const saveBoxSticker = ({ transactionId, sticker, target }) =>
  firstsFetch('/api/capeswap/claims/sticker', {
    transactionId,
    sticker,
    // Anti-swap round 2: 'packing' saves the tamper tag of a packed open item
    ...(target ? { target } : {}),
  });

// Anti-swap round 2, gap 4: one order's evidence for a chargeback answer (admins)
export const fetchEvidenceBundle = transactionId =>
  firstsFetch(`/api/capeswap/admin/evidence-bundle?transactionId=${enc(transactionId)}`);

export const fetchBuyerRecord = transactionId =>
  firstsFetch(`/api/capeswap/claims/buyer-record?transactionId=${enc(transactionId)}`);

export const fetchMyRecord = () => firstsFetch('/api/capeswap/claims/my-record');

export const fetchAdminClaims = () => firstsFetch('/api/capeswap/admin/claims');

export const adminDecideClaim = ({ transactionId, action, note }) =>
  firstsFetch('/api/capeswap/admin/claims/decide', { transactionId, action, note });

export const adminLookNow = () => firstsFetch('/api/capeswap/admin/claims/look-now', {});

/**
 * The reason of a refused step, from the server's answer: 'box-photos-needed', 'video-needed',
 * 'tracking-delivered', 'label-needed', 'return-proof-needed', or null.
 *
 * @param {Object?} error the error the order page got
 * @returns {string|null}
 */
export const claimsRefusalOf = error => {
  const text = `${error?.statusText || ''}`;
  if (text.indexOf(CLAIMS_PREFIX) === 0) {
    return text.slice(CLAIMS_PREFIX.length) || null;
  }
  return typeof error?.reason === 'string' ? error.reason : null;
};

// The claims the server refuses to file: shown in the claim form, never under the order buttons
export const CLAIM_FORM_REFUSALS = ['video-needed', 'tracking-delivered'];

/**
 * Was this error a refused claim (no unboxing video, or "never arrived" with tracking delivered)?
 *
 * @param {Object?} error the error the order page got
 * @returns {boolean}
 */
export const isClaimFormRefusal = error => CLAIM_FORM_REFUSALS.includes(claimsRefusalOf(error));

/**
 * A refusal at checkout: { kind: 'trusted', purchasesNeeded, hasLostClaim } or
 * { kind: 'sealed' }, from the error's statusText (server/api-util/capeswapClaims/checkout.js),
 * or the anti-scam layers' { kind: 'review' } or { kind: 'idCheck', state, minCents }
 * (server/api-util/capeswapAntiScam/checkout.js), or the new sellers' limit { kind: 'sellerCap' }
 * (server/api-util/capeswapProtection/sellerCaps.js), or null.
 *
 * @param {Object?} error
 * @returns {Object|null}
 */
export const checkoutRefusalOf = error => {
  const text = `${error?.statusText || ''}`;
  if (text.indexOf(TRUSTED_PREFIX) === 0) {
    const [needed, lost] = text.slice(TRUSTED_PREFIX.length).split('/');
    return {
      kind: 'trusted',
      purchasesNeeded: parseInt(needed, 10) || 0,
      hasLostClaim: lost === '1',
    };
  }
  if (text.indexOf(SEALED_PREFIX) === 0) {
    return { kind: 'sealed' };
  }
  if (text === 'capeswapSellerCap') {
    return { kind: 'sellerCap' };
  }
  // CapeSwap anti-scam layers 3 and 5: { kind: 'review' } or { kind: 'idCheck', state, minCents }
  return antiScamRefusalOf(error);
};

// The results the order page explains by name; any other decision is CapeSwap's own
const NAMED_RESULTS = {
  won: ['return-matches', 'timer'],
  lost: ['return-not-shipped', 'deny-swap'],
};

/**
 * How a claim ended, for the order page: 'return-matches' or 'timer' (the buyer was refunded
 * after the return), 'refunded' (CapeSwap refunded the buyer), 'return-not-shipped' (the buyer
 * didn't ship the return), 'deny-swap' (the return didn't match), 'denied' (CapeSwap decided
 * for the seller), or null while there is no result.
 *
 * @param {Object?} metadata the order's metadata
 * @returns {string|null}
 */
export const claimResultOf = metadata => {
  const claim = metadata?.[configSealedProtection.keys.claim];
  const named = NAMED_RESULTS[(claim?.outcome)];
  if (!named) {
    return null;
  }
  if (named.includes(claim.why)) {
    return claim.why;
  }
  return claim.outcome === 'won' ? 'refunded' : 'denied';
};
