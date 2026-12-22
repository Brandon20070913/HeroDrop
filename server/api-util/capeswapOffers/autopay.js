/**
 * CapeSwap offers, Build 6B (OFFERS_AUTOPAY): "Pay automatically if the seller accepts".
 *
 * A buyer with a saved card and a saved address can tick the box when they name an amount.
 * The server then saves their choice on the order: the amount it is for, the most the buyer
 * agreed to pay in all, and which entry of their own address book to ship to. Never a card
 * number and never the address itself.
 *
 * When the seller accepts that amount, the offer is accepted the normal way first (the unit
 * is held). Right after, this file asks Sharetribe to run the step autopay-offer, which
 * charges the buyer's saved card with Sharetribe's own Stripe actions and makes the order a
 * paid order. If anything is not as the buyer agreed, or the bank declines or asks for a
 * check, nothing is charged and nothing changes: the offer stays on its normal 24-hour hold,
 * the order's note says so, and the buyer pays by hand as before.
 *
 * The rules:
 *   - The choice counts for one amount only. A new amount from either side ends it.
 *   - The buyer never pays more than the total they saw. If the total would be higher now
 *     (the shipping price went up, a discount ended), nothing is charged.
 *   - No code, no rewards, no protector: those are choices of the checkout page. A Gold
 *     member's own savings do apply, as on any order.
 *   - The charge is tried once. Never a second time for the same accept.
 *
 * Nothing here creates a payment itself: the step is Sharetribe's, in the process
 * (ext/offers/default-purchase, alias default-purchase/offers-2).
 */
const settings = require('../../../src/config/configCapeSwapBuying');
const goldSettings = require('../../../src/config/configHeroDropGold');
const core = require('../../../src/util/capeswapOffersCore');
const bookCore = require('../../../src/util/capeswapAddressBookCore');
// A saved US address with no state or no 5-digit ZIP code is not used until the buyer fixes it
const { usAddressNeedsFix } = require('../../../src/util/capeswapUsStates');
const goldCore = require('../../../src/util/heroDropGoldCore');
const { isBuyingOn } = require('../capeswapBuying/switches');
const { calculateTotalForCustomer } = require('../lineItemHelpers');
const { assertShipsToAddress } = require('../capeswapShipsTo/checkoutCountry');
const labelsPayout = require('../capeswapLabels/payoutLine');
// CapeSwap sealed item protection: a factory sealed item is paid at checkout, where the buyer
// agrees to film the unboxing. It is never paid automatically while the protection is on.
const { isFactorySealed } = require('../../../src/util/capeswapSealedCore');
const { isSealedProtectionOn } = require('../capeswapClaims/switches');
const identifiers = require('../capeswapAntiScam/identifiers');
const { saveLockedNumbers } = require('../capeswapAntiScam/lockedNumbers');
const orderVault = require('../capeswapProtection/vault');
const { isProtectionOn } = require('../capeswapProtection/settings');

const isSealedListing = (listing, env) =>
  isSealedProtectionOn(env) && isFactorySealed(listing?.attributes?.publicData);

const rules = () => settings.offers || {};

const log = entry => {
  // What happened only. Never a person, a listing, a card or an amount.
  console.log(`[capeswap-offers] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

// It needs the address book of the faster checkout (CHECKOUT_FAST): that is the only place
// a buyer saves, sees and changes the address an automatic payment ships to.
const isAutopayOn = (env = process.env) =>
  isBuyingOn('offers', env) && isBuyingOn('offersAutopay', env) && isBuyingOn('checkoutFast', env);

/**
 * The process version a new offer starts on: the one with the autopay step while the build
 * is on, else the Build 6 one.
 */
const processAliasFor = (env = process.env) =>
  isAutopayOn(env) && rules().autopay?.processAlias
    ? rules().autopay.processAlias
    : rules().processAlias;

const idOf = ref =>
  (ref && typeof ref === 'object' ? ref.uuid || ref.id?.uuid || ref.id : ref) || null;

const ships = listing => {
  const publicData = listing?.attributes?.publicData || {};
  return (
    publicData.shippingEnabled !== false &&
    Number.isInteger(publicData.shippingPriceInSubunitsOneItem)
  );
};

/**
 * What an order paid automatically saves, the same parts the checkout page saves for an order
 * that ships.
 */
const protectedDataFor = (listing, address) => ({
  ...(listing?.attributes?.publicData?.unitType
    ? { unitType: listing.attributes.publicData.unitType }
    : {}),
  deliveryMethod: 'shipping',
  shippingDetails: bookCore.shippingDetailsOf(address),
});

const shipsToAddress = (listing, address, env) => {
  try {
    assertShipsToAddress(listing, protectedDataFor(listing, address), { env });
    return true;
  } catch (e) {
    return false;
  }
};

/**
 * The buyer's own saved card and default address, read with their own session.
 *
 * @returns {Promise<{ user: Object|null, card: { brand, last4 }|null, address: Object|null }>}
 */
const setupOf = async sdk => {
  const response = await sdk.currentUser.show({
    include: ['stripeCustomer.defaultPaymentMethod'],
  });
  const user = response?.data?.data || null;
  const method = (response?.data?.included || []).find(
    i => i?.type === 'stripePaymentMethod' && !!i?.attributes?.card
  );
  const hasCustomer = !!user?.relationships?.stripeCustomer?.data;
  const card =
    hasCustomer && method
      ? {
          brand: `${method.attributes.card.brand || ''}`,
          last4: `${method.attributes.card.last4Digits || ''}`,
        }
      : null;
  const book = bookCore.addressBookOf(user?.attributes?.profile?.privateData);
  return { user, card, address: bookCore.defaultAddressOf(book) };
};

/**
 * What the offer sheet shows about paying automatically, or null while the build is off or
 * the listing does not ship. Only the buyer's own page gets this.
 *
 * @returns {Promise<{ ready: boolean, needs: Array<string>, card: Object|null,
 *   addressLines: Array<string>|null }|null>}
 */
const sheetInfoFor = async ({ sdk, listing, env = process.env }) => {
  if (!isAutopayOn(env) || !ships(listing)) {
    return null;
  }
  try {
    const { card, address } = await setupOf(sdk);
    const shipsThere = !!address && shipsToAddress(listing, address, env);
    const needs = [
      ...(isSealedListing(listing, env) ? ['sealed'] : []),
      ...(card ? [] : ['card']),
      ...(address ? [] : ['address']),
      ...(address && usAddressNeedsFix(address) ? ['address-fix'] : []),
      ...(address && !shipsThere ? ['ships-to'] : []),
    ];
    return {
      ready: needs.length === 0,
      needs,
      card,
      addressLines: address ? [address.name, ...bookCore.addressLines(address)] : null,
    };
  } catch (e) {
    // The sheet works without the option
    log({ event: 'autopay-info-failed', status: e?.status || null });
    return null;
  }
};

/**
 * The buyer ticked the box for this amount: the choice the order keeps, or a refusal the
 * sheet can explain.
 *
 * @param {Object} params
 * @param {Object} params.sdk the buyer's own SDK
 * @param {Object} params.listing
 * @param {number} params.amountInCents
 * @param {boolean} params.orderCanRunIt the order is (or will be) on the process version with
 *   the autopay step
 * @param {Function} params.linesFor ({ goldBuyer }) => Promise of the price lines at the amount
 * @param {number?} params.seenTotalInCents the total the buyer was shown when they ticked the
 *   box. The saved cap is never above it: if the shipping went up meanwhile, the offer is
 *   refused with 'autopay-total-changed' and the buyer sees the new total.
 * @param {Function} params.fail (problem, status) => the error to throw
 * @returns {Promise<{ forInCents, maxTotalInCents, addressId, at }>}
 */
const choiceFor = async params => {
  const { sdk, listing, amountInCents, orderCanRunIt, linesFor, seenTotalInCents, fail } = params;
  const { env = process.env, now = Date.now() } = params;
  if (!isAutopayOn(env) || !orderCanRunIt || !ships(listing)) {
    throw fail('autopay-off');
  }
  if (isSealedListing(listing, env)) {
    throw fail('autopay-sealed');
  }
  const { user, card, address } = await setupOf(sdk);
  if (!card) {
    throw fail('autopay-card');
  }
  if (!address) {
    throw fail('autopay-address');
  }
  if (usAddressNeedsFix(address)) {
    throw fail('autopay-address-fix');
  }
  if (!shipsToAddress(listing, address, env)) {
    throw fail('autopay-ships-to');
  }
  const lineItems = await linesFor({ goldBuyer: goldCore.isGoldMember(user, goldSettings) });
  const total = calculateTotalForCustomer(lineItems);
  if (total?.currency !== 'USD' || !Number.isInteger(total.amount) || total.amount <= 0) {
    throw fail('autopay-off');
  }
  // The buyer agreed to the total they were shown, and to nothing more
  if (!Number.isInteger(seenTotalInCents) || total.amount > seenTotalInCents) {
    throw fail('autopay-total-changed');
  }
  return {
    forInCents: amountInCents,
    maxTotalInCents: total.amount,
    addressId: address.id,
    at: new Date(now).toISOString(),
  };
};

/**
 * Price lines as plain JSON for the Integration API (the lines are made with the SDK's own
 * money type).
 */
const plainLines = lineItems =>
  (lineItems || []).map(line => ({
    code: line.code,
    unitPrice: { amount: line.unitPrice.amount, currency: line.unitPrice.currency },
    ...(line.quantity != null ? { quantity: Number(line.quantity) } : {}),
    ...(line.percentage != null ? { percentage: Number(line.percentage) } : {}),
    includeFor: line.includeFor,
  }));

// Sharetribe's names for a payment the bank or Stripe did not take
const isPaymentRefusal = error =>
  error?.status === 402 || (error?.codes || []).some(code => /payment|stripe/i.test(code));

/**
 * An offer was just accepted. If the buyer chose to pay automatically for this amount, charge
 * their saved card now.
 *
 * @param {Object} params
 * @param {Object|null} params.client the Integration API client
 * @param {string} params.transactionId
 * @param {string} params.buyerId
 * @param {string|null} params.sellerId
 * @param {Object} params.listing
 * @param {Object} params.note the order's note as saved with the accept step
 * @param {Function} params.linesFor ({ goldBuyer }) => Promise of the price lines at the
 *   accepted amount
 * @returns {Promise<'paid'|'failed'|null>} null: this offer is paid by hand
 */
const payAccepted = async params => {
  const { client, transactionId, buyerId, sellerId, listing, note, linesFor } = params;
  const { env = process.env, now = Date.now() } = params;
  const choice = note?.autopayOk === true ? note.autopay : null;
  if (!client || !isAutopayOn(env) || !choice || choice.forInCents !== note.acceptedInCents) {
    return null;
  }
  // (a sealed item is paid by hand at checkout, with the unboxing video box)
  if (isSealedListing(listing, env)) {
    return null;
  }

  let reason = 'error';
  let labelsOwed = null;
  let sent = false;
  try {
    const shown = await client.get('users/show', { id: buyerId });
    const buyer = shown?.data || null;
    const book = bookCore.addressBookOf(buyer?.attributes?.profile?.privateData);
    const address = book.find(a => a.id === choice.addressId) || null;
    // (an address the buyer has to fix first, with no state or no 5-digit ZIP code, is not used:
    // the buyer pays by hand and fixes it at checkout)
    if (
      !address ||
      usAddressNeedsFix(address) ||
      !ships(listing) ||
      !shipsToAddress(listing, address, env)
    ) {
      reason = 'address';
      throw new Error('autopay-address');
    }
    // CapeSwap protection suite 4.1 (PROTECT_BAN_GRAPH): the same check as at checkout. The
    // buyer then pays by hand, and reads there that their account is under review.
    const { address: line, phoneNumber } = bookCore.shippingDetailsOf(address);
    const kinds = isProtectionOn('banGraph', env)
      ? await identifiers.matchingKinds(
          {
            addresses: [line],
            phones: [phoneNumber, buyer.attributes.profile?.protectedData?.phoneNumber],
            emails: [buyer.attributes.email],
            userId: buyerId,
          },
          { env }
        )
      : [];
    if (kinds.length) {
      await identifiers.flagForReview({ buyerId, transactionId, kinds, stage: 'autopay' }, { env });
      throw new Error('autopay-review');
    }
    const priced = await linesFor({ goldBuyer: goldCore.isGoldMember(buyer, goldSettings) });
    const total = calculateTotalForCustomer(priced);
    if (
      total?.currency !== 'USD' ||
      !(total.amount > 0 && total.amount <= choice.maxTotalInCents)
    ) {
      reason = 'total';
      throw new Error('autopay-total');
    }
    // CapeSwap labels, seller pays: the same line a payment at checkout gets
    labelsOwed = await labelsPayout.checkoutLabelsOwed({
      sellerId,
      transition: core.AUTOPAY_OFFER,
      isSpeculative: false,
      client,
      env,
    });
    const lineItems = labelsPayout.withLabelsLine(priced, labelsOwed);
    reason = 'card';
    sent = true;
    await client.post(
      'transactions/transition',
      {
        id: transactionId,
        transition: core.AUTOPAY_OFFER,
        params: {
          protectedData: protectedDataFor(listing, address),
          lineItems: plainLines(lineItems),
        },
      },
      undefined,
      { once: true }
    );
    log({ event: 'autopay-paid' });
    // CapeSwap anti-scam layer 2: the listing's numbers, frozen on the paid order
    await saveLockedNumbers({ client, transactionId, listing, env });
    // CapeSwap protection suite: the listing as it is now, in the order vault (not awaited)
    orderVault.noteOrderStart({ client, transactionId, env });
    return 'paid';
  } catch (e) {
    if (sent && !isPaymentRefusal(e)) {
      reason = 'error';
    }
    log({
      event: 'autopay-failed',
      reason,
      status: e?.status || null,
      codes: Array.isArray(e?.codes) ? e.codes.slice(0, 5) : [],
    });
  } finally {
    if (labelsOwed) {
      labelsOwed.release();
    }
  }

  // Not paid, as far as this server knows. One fresh look: an answer that got lost on the way
  // back must not leave a paid order marked as failed.
  try {
    const fresh = await client.get('transactions/show', { id: transactionId });
    const last = fresh?.data?.attributes?.lastTransition;
    if (last === core.AUTOPAY_OFFER) {
      log({ event: 'autopay-paid', late: true });
      return 'paid';
    }
    if (core.ACCEPT_STEPS.includes(last)) {
      await client.post('transactions/update_metadata', {
        id: transactionId,
        metadata: {
          [rules().orderKey]: core.noteAutopayFailed(note, {
            at: new Date(now).toISOString(),
            reason,
          }),
        },
      });
    }
  } catch (e) {
    // The offer is still on its hold, and the buyer gets the normal "pay by" email
    log({ event: 'autopay-note-failed', status: e?.status || null });
  }
  return 'failed';
};

module.exports = {
  isAutopayOn,
  processAliasFor,
  protectedDataFor,
  setupOf,
  sheetInfoFor,
  choiceFor,
  plainLines,
  payAccepted,
};
