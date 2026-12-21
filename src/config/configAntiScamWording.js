/**
 * CapeSwap anti-scam layers: the words the policy pages get while each layer's switch is on.
 * The Console pages are not changed: the site swaps sentences and adds parts when it draws a
 * page (withPageChanges / withArticlePart in util/capeswapSellerProtectionCore.js), so a page
 * keeps its Console text while a layer is off, and production keeps it until Brandon approves.
 * Each "find" must match the page's text exactly; a sentence that is no longer there is skipped.
 *
 * TODO: Brandon + lawyer review before prod. Every text here is a draft. When approved, these
 * belong in the Console pages themselves (Dev, Test and Live) and in the Seller Protection
 * page's words (configSellerProtectionWording.js), and this file can then be emptied.
 *
 * No brand, character or logo names (Marvel, DC, Star Wars, Disney, Harry Potter), and no
 * words that claim an official tie.
 */
const configAntiScam = require('./configAntiScam');

const W = configAntiScam.weight;

// "$250", from the buyer ID check's amount (ANTI_SCAM_BUYER_ID_MIN_CENTS)
const dollarsOf = cents =>
  `$${Math.round(
    (Number.isFinite(cents) && cents > 0 ? cents : configAntiScam.buyerId.minCents) / 100
  )}`;

// ------------------------------------------------------------------ Seller Protection page

const sellerProtectionReplace = {
  labelReturns: [
    {
      find:
        'If CapeSwap approves a return, you add a prepaid return label within 2 days. You pay for the label.',
      with:
        'If CapeSwap approves a return, you make the prepaid CapeSwap return label on the order page within 2 days. You pay for the label.',
    },
    {
      find: 'The buyer ships the item back within 5 days, with tracking.',
      with:
        "The buyer ships the item back on that label within 5 days. CapeSwap follows the label's tracking: the buyer can't type in a number of their own.",
    },
  ],
};

const sellerProtectionParts = (layers = {}) =>
  [
    layers.weightMatch
      ? {
          id: 'anti-scam-weights',
          before: 'Chargebacks',
          title: 'Package weights',
          text: `- CapeSwap records what the package weighed when you shipped it: from the CapeSwap shipping label, or from your drop-off receipt when you type its weight in as you mark the order shipped.
- It records the return's weight too: from the buyer's drop-off receipt, and from your scale when it arrives. Weigh the box before you open it.
- If the return is more than ${W.mismatchPercent}% and more than ${W.mismatchOz} oz lighter or heavier than the package you shipped, CapeSwap flags the claim, and you see a warning when you check the return.`,
        }
      : null,
    layers.lockedNumbers
      ? {
          id: 'anti-scam-numbers',
          before: 'Chargebacks',
          title: 'Numbers locked at checkout',
          text: `- You can add a grading certificate number (CGC, PSA, CBCS or AFA), an edition number such as 142/500, and a serial number or barcode to your listing. Buyers see them on the listing.
- When the item is bought, CapeSwap saves a copy of these numbers on the order, where you and the buyer see them. That copy can't be changed.
- When a return comes back, you and CapeSwap see the saved numbers next to the buyer's photos, so a different item is easy to spot.`,
        }
      : null,
    layers.labelReturns
      ? {
          id: 'anti-scam-label-returns',
          before: 'Chargebacks',
          title: 'Returns ship only on CapeSwap labels',
          text: `- A return that CapeSwap approves after a claim ships only on the prepaid label CapeSwap makes for the order, to the ship-from address in your settings. A buyer can't send it back another way or add a tracking number of their own.
- CapeSwap follows the label's tracking, so you know when the return is on its way and when it arrives.
- The buyer still has 5 days to drop it off, and a return of $500 or more still ships with signature confirmation and full-value insurance.`,
        }
      : null,
    layers.noPartialPerk
      ? {
          id: 'anti-scam-no-partial',
          before: 'Buyers who break the rules',
          title: 'No partial-refund fishing',
          text: `- A buyer can't keep the item and ask for part of the money back. A claim ends one of two ways: the buyer keeps the item and you are paid in full, or the item comes back for your check before the buyer gets a full refund.
- A package that never arrived is decided by tracking.`,
        }
      : null,
    layers.burnerBlock
      ? {
          id: 'anti-scam-banned-buyers',
          before: 'Know your buyer',
          title: 'Banned buyers stay out',
          text: `- When CapeSwap bans a buyer for return fraud, or a buyer reaches the failed-deal limit, CapeSwap keeps scrambled copies (hashes) of their card, shipping address and phone number. It never keeps the card number itself.
- A new account that checks out with any of them is stopped before the payment is taken, and CapeSwap reviews it. The buyer only sees that their account is under review.
- If an order still gets through, you can't buy its label or mark it shipped until CapeSwap has checked it.`,
        }
      : null,
    layers.buyerIdCheck
      ? {
          id: 'anti-scam-id-check',
          before: 'How to protect yourself',
          title: 'ID check on big first orders',
          text: `- A buyer with no completed purchases on CapeSwap checks their ID once, through Stripe, before their first order of ${dollarsOf(
            layers.buyerIdMinCents
          )} or more.`,
        }
      : null,
  ].filter(Boolean);

/**
 * The Seller Protection page's changes for the layers that are on.
 *
 * @param {Object} layers antiScamOf(state)
 * @returns {{ replace: Array, parts: Array }|null}
 */
const sellerProtectionChanges = layers => {
  const replace = layers?.labelReturns ? sellerProtectionReplace.labelReturns : [];
  const parts = sellerProtectionParts(layers || {});
  return replace.length || parts.length ? { replace, parts } : null;
};

// ------------------------------------------------------------------ Returns and refunds page

/**
 * The Returns and refunds page's changes for the layers that are on (layer 4 changes the claim
 * steps; layer 1 adds a line to its part).
 *
 * @param {Object} layers antiScamOf(state)
 * @returns {{ replace: Array, parts: Array }|null}
 */
const returnsChanges = layers => {
  if (!layers?.labelReturns) {
    return null;
  }
  const weightLine = layers.weightMatch
    ? "\n- CapeSwap records the package's weight when it ships to you and when it comes back. Type the weight on your drop-off receipt when you say you dropped it off. A return that weighs very differently from what was shipped is looked at more closely."
    : '';
  return {
    replace: [
      {
        find:
          'When the seller pays the return shipping, the seller sends you a prepaid return label.',
        with:
          'When the seller pays the return shipping, you get a prepaid return label that CapeSwap makes for the order.',
      },
      {
        find:
          'If CapeSwap approves a return, the seller adds a prepaid return label within 2 days.',
        with:
          'If CapeSwap approves a return, a prepaid CapeSwap return label is made for the order within 2 days. You find it on the order page.',
      },
      {
        find:
          'You ship the item back within 5 days of getting the label, with tracking, in the condition it arrived.',
        with:
          'You ship the item back on that label within 5 days of getting it, in the condition it arrived, then tap "I dropped it off" on the order page.',
      },
    ],
    parts: [
      {
        id: 'anti-scam-returns',
        before: 'Change of mind',
        title: 'Returns ship only on CapeSwap labels',
        text: `- A return that CapeSwap approves after a claim must ship on the prepaid label CapeSwap made for the order. There is no other way to send it, and you don't type in a tracking number: CapeSwap follows the label's tracking.
- A return a seller accepts for a change of mind (see Sellers who accept returns) is not a claim: it is shipped as that part says.
- You have 5 days to drop it off. A return of $500 or more ships with signature confirmation and full-value insurance.${weightLine}`,
      },
    ],
  };
};

// ------------------------------------------------------------------ Privacy policy, Terms

const DRAFT_CHECK = '**[DRAFT. TODO: Check with lawyer]**';
const DRAFT_REVIEW = '**[DRAFT. TODO: Brandon + lawyer review]**';

/**
 * The privacy policy's draft parts for the layers that are on.
 *
 * @param {Object} layers antiScamOf(state)
 * @returns {Array<{ title: string, text: string, id: string }>}
 */
const privacyParts = layers =>
  [
    layers?.burnerBlock
      ? {
          id: 'anti-scam-banned-buyers',
          title: 'Keeping banned buyers out',
          text: `${DRAFT_CHECK}

When CapeSwap bans a buyer for return fraud, or a buyer reaches the limit of failed deals, CapeSwap keeps one-way scrambled copies (hashes) of the card fingerprint that Stripe gives for their card, their shipping address and their phone number. CapeSwap never receives or keeps the full card number.

At checkout, CapeSwap makes the same scrambled copies of the card, shipping address and phone used for the order and compares them. A match stops the order before payment is taken, and CapeSwap reviews it. The copies are deleted when the ban is lifted.`,
        }
      : null,
    layers?.buyerIdCheck
      ? {
          id: 'anti-scam-id-check',
          title: 'ID check for some first orders',
          text: `${DRAFT_REVIEW}

Before a first order of ${dollarsOf(
            layers.buyerIdMinCents
          )} or more, a buyer with no completed purchases checks their ID once through Stripe Identity: a photo of a government ID and a selfie. Stripe checks them and keeps the details and photos for CapeSwap. CapeSwap uses them only to confirm the check and to deal with fraud. CapeSwap's own systems keep only that the check passed, and when.`,
        }
      : null,
  ].filter(Boolean);

/**
 * The terms of service's draft parts for the layers that are on.
 *
 * @param {Object} layers antiScamOf(state)
 * @returns {Array<{ title: string, text: string, id: string }>}
 */
const termsParts = layers =>
  [
    layers?.burnerBlock
      ? {
          id: 'anti-scam-banned-accounts',
          title: 'Banned accounts',
          text: `${DRAFT_CHECK}

A buyer whose account is banned may not open or use another account. CapeSwap may stop or cancel an order placed with the card, shipping address or phone number of a banned account, and review the account that placed it.`,
        }
      : null,
    layers?.buyerIdCheck
      ? {
          id: 'anti-scam-id-check',
          title: 'ID check for some first orders',
          text: `${DRAFT_REVIEW}

A buyer with no completed purchases may be asked to check their ID once, through Stripe, before a first order of ${dollarsOf(
            layers.buyerIdMinCents
          )} or more. The order can go ahead once the check passes.`,
        }
      : null,
  ].filter(Boolean);

module.exports = {
  sellerProtectionChanges,
  returnsChanges,
  privacyParts,
  termsParts,
};
