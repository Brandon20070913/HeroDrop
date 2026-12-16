/**
 * CapeSwap labels, Build 6: one hidden label account per seller.
 *
 * The label company asks marketplaces to buy each seller's USPS and UPS labels in a separate
 * account of that seller's ("managed account"), under CapeSwap's platform account. Sellers
 * never see it or sign in to it; CapeSwap's key works for all of them (the SHIPPO-ACCOUNT-ID
 * header picks the seller's).
 *
 * Made the first time a seller asks for prices: the account, then USPS and UPS added to it with
 * the label company's own carrier contracts. Its id is saved in the seller's privateData
 * (capeswapLabelAccount), which buyers never see, with a seal: privateData can also be written
 * by the seller themself, so an id without a matching seal (made with a server secret) is
 * ignored. The id is also saved on each label (metadata, which only this server writes), so the
 * label file and tracking use the right account for the buyer and admins too.
 *
 * Sent to the label company to make the account: the seller's account email, first and last
 * name and display name. No address (the Ship from address goes on each label).
 */
const crypto = require('crypto');

const configLabels = require('../../../src/config/configCapeSwapLabels');
const { LabelError } = require('./shippo');

const ACCOUNT_KEY = 'capeswapLabelAccount';
const ACCOUNT_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

const secretOf = env => env.SHARETRIBE_INTEGRATION_CLIENT_SECRET || null;

const sealOf = (env, userId, accountId) => {
  const secret = secretOf(env);
  return secret
    ? crypto
        .createHmac('sha256', secret)
        .update(`capeswap-label-account:${userId}:${accountId}`)
        .digest('base64')
    : null;
};

const sameText = (a, b) => {
  const x = crypto
    .createHash('sha256')
    .update(`${a}`)
    .digest();
  const y = crypto
    .createHash('sha256')
    .update(`${b}`)
    .digest();
  return crypto.timingSafeEqual(x, y);
};

/**
 * The seller's label account, when its seal matches, or null.
 *
 * @param {Object} env
 * @param {string} userId
 * @param {Object?} privateData the seller's privateData
 * @returns {{ id: string }|null}
 */
const sealedAccountOf = (env, userId, privateData) => {
  const saved = privateData?.[ACCOUNT_KEY];
  if (!saved || typeof saved.id !== 'string' || !ACCOUNT_ID_PATTERN.test(saved.id)) {
    return null;
  }
  const seal = sealOf(env, userId, saved.id);
  return seal && typeof saved.seal === 'string' && sameText(saved.seal, seal)
    ? { id: saved.id }
    : null;
};

// One account being made per seller at a time, on this server
const making = new Map();

const textOf = (value, fallback) => {
  const text =
    typeof value === 'string'
      ? value
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 60)
      : '';
  return text || fallback;
};

/**
 * The seller's label account: the saved one, or a new one (made, given USPS and UPS, and saved).
 *
 * @param {Object} params
 * @param {Object} params.env
 * @param {Object} params.who from requireUser: { userId, user, sdk }
 * @param {Function} params.shippoFor (accountId|null) => a label client for that account
 * @param {Function} params.log
 * @param {Date?} params.now
 * @returns {Promise<{ id: string, isNew: boolean }>} throws a LabelError when it can't
 */
const ensureSellerAccount = async ({ env, who, shippoFor, log, now = new Date() }) => {
  const saved = sealedAccountOf(env, who.userId, who.user?.attributes?.profile?.privateData);
  if (saved) {
    return { ...saved, isNew: false };
  }
  if (making.has(who.userId)) {
    return making.get(who.userId);
  }
  const work = (async () => {
    const attributes = who.user?.attributes || {};
    const profile = attributes.profile || {};
    const created = await shippoFor(null).createManagedAccount({
      email: attributes.email,
      firstName: textOf(profile.firstName, 'CapeSwap'),
      lastName: textOf(profile.lastName, 'Seller'),
      companyName: textOf(profile.displayName, 'CapeSwap seller'),
    });
    const id = created?.object_id;
    if (typeof id !== 'string' || !ACCOUNT_ID_PATTERN.test(id)) {
      throw new LabelError('refused');
    }

    // USPS and UPS with the label company's own contracts. One failing doesn't stop the other:
    // the prices then come from the carriers the account has.
    const account = shippoFor(id);
    const carriers = [];
    for (const [ours, theirs] of Object.entries(configLabels.carriers)) {
      try {
        await account.registerCarrier(theirs);
        carriers.push(ours);
      } catch (e) {
        log({ event: 'carrier-add-failed', carrier: ours, reason: e?.code || 'no-answer' });
      }
    }

    const value = {
      id,
      seal: sealOf(env, who.userId, id),
      createdAt: now.toISOString(),
      carriers,
    };
    try {
      await who.sdk.currentUser.updateProfile({ privateData: { [ACCOUNT_KEY]: value } });
    } catch (e) {
      // The account works for this time; next time a new one would be made. The id lets
      // CapeSwap find it. (An id only: no person.)
      log({ event: 'account-save-failed', account: id });
    }
    log({ event: 'account-made', carriers: carriers.length });
    return { id, isNew: true };
  })();
  making.set(who.userId, work);
  try {
    return await work;
  } finally {
    making.delete(who.userId);
  }
};

module.exports = {
  ACCOUNT_KEY,
  sealOf,
  sealedAccountOf,
  ensureSellerAccount,
};
