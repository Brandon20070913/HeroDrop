/**
 * CapeSwap protection suite: small helpers for the website. The rules are in
 * capeswapProtectionCore.js, the settings come from src/ducks/capeswapProtection.duck.js.
 */
import { useSelector } from 'react-redux';

import configProtectionSuite from '../config/configProtectionSuite';
import { protectionOf } from '../ducks/capeswapProtection.duck';
import { hasAnyPart, protectionNeedsOf, protectionPartsOf } from './capeswapProtectionCore';
import { isFoundingSeller, salesOf } from './capeswapSafetyCore';
import { itemCentsOf } from './capeswapAntiSwapCore';
import { INSURANCE_MAX_CENTS, labelOf, usableLabelOf } from './capeswapLabelsCore';
import * as orderCore from './capeswapOrderProtectionCore';

/**
 * React hook: { on: { proofCode: true, ... }, numbers: { ... } }
 */
export const useProtection = () => useSelector(protectionOf);

/**
 * Is one of the checks on that a listing has to pass before it can be live?
 */
export const isListingCheckOn = protection =>
  configProtectionSuite.listingParts.some(name => protection.on[name]);

// For the admin pages: "$350.00" and "Dec 21, 2026" (kept here, so a page that needs them
// doesn't load another page's styles)
export const dollarsOf = (intl, amount, currency) =>
  Number.isInteger(amount)
    ? intl.formatNumber(amount / 100, { style: 'currency', currency: currency || 'USD' })
    : '';

export const dateOf = (intl, iso) =>
  iso ? intl.formatDate(new Date(iso), { month: 'short', day: 'numeric', year: 'numeric' }) : '';

/**
 * What the rules need to know about a listing in the sell form.
 *
 * @param {Object?} listing the seller's own listing, with its images
 * @param {Object?} currentUser the signed-in seller
 */
export const protectionInputOf = (listing, currentUser) => {
  const { title, publicData, metadata, price } = listing?.attributes || {};
  return {
    title,
    publicData,
    metadata,
    imageIds: (listing?.images || []).map(img => img?.id?.uuid).filter(Boolean),
    priceCents: Number.isInteger(price?.amount) ? price.amount : null,
    sales: salesOf(currentUser?.attributes?.profile?.metadata),
  };
};

/**
 * Does the sell form have the "Buyer protection" step for this listing?
 */
export const hasProtectionStep = (listing, currentUser, protection) =>
  hasAnyPart(protectionPartsOf(protectionInputOf(listing, currentUser), protection));

/**
 * Is the step done? A code photo that waits for the CapeSwap team counts: the seller has nothing
 * more to do, and the server holds the listing until the team approves it.
 */
export const isProtectionStepDone = (listing, currentUser, protection) =>
  protectionNeedsOf(protectionInputOf(listing, currentUser), protection).every(
    need => need === 'proof-waiting'
  );

/**
 * Phase 4.2: a new seller's limit, for the note in the sell form. Null without one.
 *
 * @param {Object?} currentUser the signed-in seller
 * @param {Object} protection from useProtection
 * @param {number?} priceCents the price in the form
 * @returns {{ maxOrders: number, maxCents: number, sales: number, over: boolean }|null}
 */
export const sellerCapNoteOf = (currentUser, protection, priceCents) => {
  const metadata = currentUser?.attributes?.profile?.metadata;
  const { capEndsAtSales, capMaxOrders, capMaxCents } = protection.numbers;
  const cap = orderCore.sellerCapOf({
    on: !!currentUser?.id && protection.on.sellerCaps,
    sales: salesOf(metadata),
    founding: isFoundingSeller(metadata),
    addCents: priceCents || 0,
    rule: { endsAtSales: capEndsAtSales, maxOrders: capMaxOrders, maxCents: capMaxCents },
  });
  return cap.capped
    ? {
        maxOrders: capMaxOrders,
        maxCents: capMaxCents,
        sales: capEndsAtSales,
        over: cap.why === 'item',
      }
    : null;
};

const isPickup = tx => tx?.attributes?.protectedData?.deliveryMethod === 'pickup';

/**
 * Phase 3.1: how this order ships. needed: only on a CapeSwap label; missing: it has none yet.
 *
 * @param {Object?} transaction
 * @param {Object} protection from useProtection
 */
export const shipLabelStateOf = (transaction, protection) => {
  const metadata = transaction?.attributes?.metadata;
  const needed = orderCore.needsCapeswapLabel({
    on: protection.on.labelsOnly,
    pickup: isPickup(transaction),
    itemCents: itemCentsOf(transaction),
    minCents: protection.numbers.labelsOnlyMinCents,
    maxCents: INSURANCE_MAX_CENTS,
    metadata,
  });
  return { needed, missing: needed && !usableLabelOf(metadata) };
};

/**
 * Phase 3.2: the signature at delivery on this order. open: it can still be asked for.
 */
export const deliveryLockStateOf = (transaction, protection) => {
  const metadata = transaction?.attributes?.metadata;
  const lock = orderCore.deliveryLockOf({
    on: protection.on.deliveryLock,
    pickup: isPickup(transaction),
    itemCents: itemCentsOf(transaction),
    minCents: protection.numbers.deliveryLockMinCents,
    requiredCents: protection.numbers.deliveryLockRequiredCents,
    metadata,
  });
  return { ...lock, open: lock.level === 'offered' && !lock.applied && !labelOf(metadata) };
};
