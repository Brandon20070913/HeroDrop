/**
 * DRAFT — CHECK WITH LAWYER. Every text in this file is a draft.
 *
 * CapeSwap protection suite: the words the Seller Protection page, the Returns and refunds page
 * and the Privacy policy get for the parts of the suite that are on. They show only while
 * PROTECT_DRAFT_WORDING is on, which is meant for staging: leave it off on production until
 * Brandon and the lawyer approved them. While they show, the page asks search engines not to
 * list it. The pages in Console are not changed: the site adds these parts when it draws a page,
 * the same way as configAntiScamWording.js.
 *
 * Once approved, the words belong in the Console pages (Dev, Test and Live) and in
 * configSellerProtectionWording.js, and this file can be emptied.
 *
 * Every amount comes from configProtectionSuite.js, so the words follow the settings.
 */
const configAntiScam = require('./configAntiScam');

const dollars = cents => {
  const n = (Number.isFinite(cents) ? cents : 0) / 100;
  return `$${n % 1 ? n.toFixed(2) : n.toLocaleString('en-US')}`;
};
const part = (id, before, title, lines) => {
  const shown = lines.filter(Boolean);
  return shown.length
    ? { id: `protection-${id}`, before, title, text: shown.map(l => `- ${l}`).join('\n') }
    : null;
};
const changesOf = (parts, replace = []) => {
  const shown = parts.filter(Boolean);
  return shown.length || replace.length ? { replace, parts: shown } : null;
};

// ------------------------------------------------------------------ Seller Protection page
// DRAFT — CHECK WITH LAWYER

// The anti-scam layer's sentence says which returns are flagged; the weight audit is stricter
const W = configAntiScam.weight;
const OLD_WEIGHT_RULE = `If the return is more than ${W.mismatchPercent}% and more than ${W.mismatchOz} oz lighter or heavier than the package you shipped, CapeSwap flags the claim, and you see a warning when you check the return.`;

/**
 * @param {{ on: Object, numbers: Object }} protection protectionOf(state)
 * @returns {{ replace: Array, parts: Array }|null}
 */
const sellerProtectionDraft = ({ on = {}, numbers: n = {} } = {}) => {
  if (!on.draftWording) {
    return null;
  }
  const weightRule = `If a return weighs over ${n.weightPercent}% or over ${n.weightOz} oz more or less than what you shipped, the refund waits until CapeSwap has looked at both weights.`;
  return changesOf(
    [
      part('listing', 'Payment comes first', 'Before your listing goes live', [
        on.proofCode &&
          `Items of ${dollars(
            n.proofCodeMinCents
          )} or more, and every item from a seller with fewer than ${
            n.proofCodeSalesBelow
          } sales, need one photo of the item next to a code you write on paper. CapeSwap gives you the code.`,
        on.editionLock &&
          'A numbered statue needs its edition number and a close-up of it. Two sellers can’t list the same number.',
        on.flatLay &&
          'An opened 1/6 figure or LEGO set needs one photo of everything that comes with it, and a line about anything missing.',
        on.certPhoto &&
          'A graded item needs its certificate number and a close-up of the grading label.',
        (on.proofCode || on.editionLock) &&
          'If a photo or a number can’t be checked right away, CapeSwap’s team looks at the listing first. We tell you what we need.',
      ]),
      part('new-sellers', 'Payment comes first', 'While you’re new', [
        on.sellerCaps &&
          `Until your first ${n.capEndsAtSales} orders are finished, you can have ${
            n.capMaxOrders
          } open orders at once, for up to ${dollars(n.capMaxCents)} together.`,
      ]),
      part('record', 'Buyers who break the rules', 'A record of every sale', [
        on.orderVault &&
          'When a buyer pays, CapeSwap keeps a copy of your listing as it was at that moment: the title, description, price and photos.',
        on.orderVault &&
          'Your photos before shipping, the tracking and everything about a return are added to it. It is only added to, never rewritten.',
        on.lotCode &&
          `For a sealed item of ${dollars(
            n.lotCodeMinCents
          )} or more, you also photograph the factory stamp or lot code before you ship. If the item comes back, the buyer photographs the same stamp, and you see whether they match.`,
      ]),
      part('shipping', 'Buyers who break the rules', 'Shipping you can check', [
        on.labelsOnly &&
          `Orders of ${dollars(
            n.labelsOnlyMinCents
          )} or more ship on a CapeSwap label, both ways. Nobody can type in another tracking number.`,
        on.deliveryLock &&
          `Orders of ${dollars(
            n.deliveryLockRequiredCents
          )} or more need a signature at delivery. From ${dollars(
            n.deliveryLockMinCents
          )}, you or the buyer can ask for one.`,
        on.weightAudit && weightRule,
      ]),
      // (True for everything CapeSwap does. The order's own timers stop only with the prepared
      // process version, ext/protection-suite: check this part again before it is approved.)
      part('bank-dispute', 'Buyers who break the rules', 'If the buyer goes to their bank', [
        on.chargebacks &&
          'A buyer can’t have a CapeSwap claim and a bank dispute at the same time. When the bank opens a dispute, CapeSwap stops its own claim and waits for the bank.',
        on.chargebacks && 'Your payout waits until the bank has decided.',
        on.chargebacks &&
          'CapeSwap sends the bank the record of the order: the listing, your photos, the tracking and the messages.',
      ]),
      part('banned', 'Know your buyer', 'Banned accounts stay out', [
        on.banGraph &&
          'When CapeSwap bans an account for swapped returns, counterfeits or false bank disputes, it keeps scrambled copies (hashes) of its addresses, phones, email, cards and payout bank.',
        on.banGraph &&
          'A new account that uses any of them is stopped when it buys or lists something, and CapeSwap looks at it.',
      ]),
    ],
    on.weightAudit ? [{ find: OLD_WEIGHT_RULE, with: weightRule }] : []
  );
};

// ------------------------------------------------------------------ Returns and refunds page
// DRAFT — CHECK WITH LAWYER

/** @returns {{ replace: Array, parts: Array }|null} */
const returnsDraft = ({ on = {}, numbers: n = {} } = {}) =>
  on.draftWording
    ? changesOf([
        part('return-checks', 'Change of mind', 'How a return is checked', [
          on.lotCode &&
            `For a sealed item of ${dollars(
              n.lotCodeMinCents
            )} or more, we ask for a clear photo of the factory stamp or lot code before the return label is made. We compare it with the photo from before it shipped.`,
          on.weightAudit &&
            `The package is weighed when it ships and when it comes back. If the two are more than ${n.weightPercent}% or ${n.weightOz} oz apart, your refund waits until CapeSwap has looked at it.`,
          on.labelsOnly &&
            `An order of ${dollars(
              n.labelsOnlyMinCents
            )} or more comes back only on the return label CapeSwap makes for it.`,
        ]),
        part('bank-dispute', 'Change of mind', 'A claim or a bank dispute, not both', [
          on.chargebacks &&
            'Please open a claim on CapeSwap first. If you ask your bank to dispute the payment, your claim here stops and your bank decides.',
          on.chargebacks && 'You can’t get the money back from both.',
        ]),
        part('signature', 'Change of mind', 'Signature at delivery', [
          on.deliveryLock &&
            `Someone has to sign for an order of ${dollars(
              n.deliveryLockRequiredCents
            )} or more. From ${dollars(
              n.deliveryLockMinCents
            )}, you can ask for a signature on the order page before it ships.`,
        ]),
      ])
    : null;

// ------------------------------------------------------------------ Privacy policy
// DRAFT — CHECK WITH LAWYER

/** @returns {Array<{ id: string, title: string, text: string }>} */
const privacyDraft = ({ on = {} } = {}) =>
  on.draftWording
    ? [
        part('privacy-record', null, 'The record of an order', [
          on.orderVault &&
            'For every order, CapeSwap keeps the listing as it was when it was paid, the photos and videos added to the order, the tracking, the messages, and the internet address (IP) and browser the order was placed from.',
          on.orderVault &&
            'CapeSwap uses this record to decide claims and to answer a bank dispute, and sends the parts that are needed to the bank through Stripe.',
        ]),
        part('privacy-bans', null, 'Banned accounts', [
          on.banGraph &&
            'When CapeSwap bans an account for fraud, it keeps one-way scrambled copies (hashes) of its addresses, phone numbers, email address, card fingerprints and payout bank fingerprint, and compares new accounts, orders and listings with them.',
          on.banGraph &&
            'The card fingerprint, email address and IP address can also be put on a block list at Stripe. All of it is removed when the ban is lifted.',
        ]),
      ].filter(Boolean)
    : [];

module.exports = { sellerProtectionDraft, returnsDraft, privacyDraft };
