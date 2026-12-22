// CapeSwap launch basics, Build 4: the words for the Seller Protection page (/seller-protection)
// and for the "Lost or broken in shipping" part added to the Shipping rules page.
//
// Brandon writes these words. He chose the draft "Seller Protection: draft wording" on
// December 14, 2026, and left card disputes off the page. The date is the day the page's text last
// changed on the live site (his choice, December 21, 2026): change it when the text changes.
// No text is a placeholder now. If a text ever has "[PLACEHOLDER" in it again:
// - the page tells Google not to list it (and so does the Shipping rules page while the
//   lost-or-broken part is a placeholder), and
// - the Ask CapeSwap help assistant does not read it.
//
// Nothing here shows until Build 4 is switched on (configLaunchBasics.js, "sellerProtection").
//
// The texts use the same markdown as the pages in Console: "## " starts a heading, "- " a list
// item, "**words**" is bold and "[words](/p/fees)" is a link.
//
// {orderCompletes} is replaced by the sentence that says when an order is complete, the same
// sentence as the help pages (configOrderCompletes.js). It follows launch basics Build 5.
//
// (The file ends with "module.exports" on purpose: the server reads it too. Keep it a plain
// list of words.)
const configSellerProtectionWording = {
  page: {
    // The page's heading, also used in the browser tab
    title: 'Seller Protection',
    // Under the heading, like "Last updated December 4, 2026" on the Shipping rules page
    updated: 'Last updated December 20, 2026',
    // One sentence for search results and link previews
    description:
      'How CapeSwap protects sellers: buyers pay before you ship, every claim needs proof, and buyers who break the rules are paused or banned.',
    // The first box, like "the short version" on the Shipping rules page
    shortVersionTitle: 'the short version',
    shortVersion:
      'Buyers pay before you ship, and CapeSwap holds the payment until the order is complete. Every claim against you needs proof, and tracking that shows delivery protects you. Ship on time, with tracking, and follow the packing rules.',
    // The rest of the page
    text: `## Payment comes first

- The buyer pays when they order. You ship only after the order is paid.
- CapeSwap holds the payment until the order is complete, then sends it to your bank account. {orderCompletes}
- Deals made outside CapeSwap are not covered. Keep every payment here.

## Claims need proof

- A claim without photos is denied, except when the item never arrived.
- When tracking shows delivery to the address on the order, a "never arrived" claim is denied. Over $500, the signature is the proof.
- You get 2 days to answer a claim with your side and your photos.
- CapeSwap decides within 2 days by comparing the photos with the listing.
- If CapeSwap decides for you, the order is marked received and you are paid.

## Returns come back as they left

- The buyer sends the item back within 5 days of the decision, with tracking, in the condition it arrived.
- Open the returned package within 2 days of getting it, and take photos.
- A buyer who sends back a different or damaged item is banned.

## Buyers who break the rules

- False claims count as failed deals.
- 3 failed deals pause a buyer's buying for 30 days.
- 5 failed deals ban the account until the buyer contacts CapeSwap.
- You can block and report any member.

## How to protect yourself

- Show every flaw in your photos and describe it in your listing.
- Ship within 3 business days of the order being paid.
- Use tracking, and send the tracking number in the order chat the day it ships.
- Follow the packing rules on [Shipping rules](/p/shipping).
- Over $500, ship with signature confirmation and insurance for the full price.

## What Seller Protection does not cover

- A sale paid for outside CapeSwap.
- An item that is fake or not what the listing said. The buyer gets a full refund and you pay the return shipping. See [Returns and refunds](/p/returns-and-refunds).
- An item lost or broken in shipping. You are responsible until the carrier delivers it. See [Shipping rules](/p/shipping).

---

Questions? Contact us at [support@capeswap.com](mailto:support@capeswap.com).`,
  },
  lostOrBroken: {
    // The heading of the new part on the Shipping rules page
    title: 'Lost or broken in shipping',
    text: `You are responsible for the item until the carrier delivers it to the buyer's address.

- **Lost:** if tracking shows no delivery 10 days after it shipped, the buyer reports it from the order page. The buyer gets a full refund, nothing is sent back, and you are not paid for the order.
- **Broken:** the buyer reports it within 3 days of delivery, with photos of the item, the box and the shipping label. If CapeSwap decides it arrived broken, you send the buyer a prepaid return label. Once the return is on its way, the buyer gets a full refund.
- **Insurance:** over $500, every order ships insured for the full price, so you can claim from the carrier or insurer. Under $500, insurance is your choice.
- **Carrier claims:** you claim for a lost or broken parcel with the carrier or insurer, using your tracking and receipt.`,
  },
};

// CapeSwap sealed item protection (SEALED_PROTECTION): the same page and part with the new
// rules. They show only while the protection is on; the lawyer reviews them before launch
// (SEALED_PROTECTION_REPORT.md lists what changed).
configSellerProtectionWording.sealedPage = {
  ...configSellerProtectionWording.page,
  description:
    'How CapeSwap protects sellers: buyers pay before you ship, every claim needs proof, sealed items need an unboxing video, and no refund goes out before you check the return.',
  shortVersion:
    'Buyers pay before you ship, and CapeSwap holds the payment until the order is complete. Every claim against you needs proof. Sealed items need the buyer\'s unboxing video, and no refund goes out until you check the return. Ship on time, with tracking, and follow the packing rules.',
  text: `## Payment comes first

- The buyer pays when they order. You ship only after the order is paid.
- CapeSwap holds the payment until the order is complete, then sends it to your bank account. {orderCompletes}
- Deals made outside CapeSwap are not covered. Keep every payment here.

## Claims need proof

- A claim without photos is denied, except when the item never arrived.
- When tracking shows delivery to the address on the order, a "never arrived" claim is denied. Over $500, the signature is the proof.
- **Factory sealed items:** a claim for missing parts, damage, a wrong item, a fake, or an item not as described needs the buyer's unboxing video. It must be one unbroken video that starts with the shipping box still closed. No video, no claim.
- You get 2 days to answer a claim with your side and your photos.
- CapeSwap decides within 2 days by comparing the photos with the listing.
- If CapeSwap decides for you, the order is marked received and you are paid.

## Sealed items: photos before you ship

- Before you can mark a factory sealed order shipped, add photos of the sealed box: all six sides, the factory seal and the barcode. Add the edition number too, if the item has one.
- You can also add the number of a tamper-proof sticker.
- The buyer sees these photos. CapeSwap uses them if there is a claim.

## No refund until you check the return

- If CapeSwap approves a return, you add a prepaid return label within 2 days. You pay for the label.
- The buyer ships the item back within 5 days, with tracking. If they don't, the claim closes and you are paid.
- When the return arrives, you have 2 days to open it on video or with photos and say if it matches what you sent.
- If it matches, or you don't answer in 2 days, the buyer gets a full refund.
- If it doesn't match, CapeSwap compares your box photos, the buyer's unboxing video and your return video or photos. A swapped or damaged return is denied: you are paid and the buyer is banned.
- Your payout stays on hold until the claim is closed.

## Buyers who break the rules

- False claims and lost claims count as failed deals.
- 3 failed deals pause a buyer's buying for 30 days.
- 5 failed deals ban the account until the buyer contacts CapeSwap.
- You can block and report any member.

## Know your buyer

- Every order shows the buyer's record: completed purchases, their rating from sellers, claims filed and claims lost.
- You can review buyers after an order, and other sellers see that rating.
- On listings of $500 or more, you can choose to sell only to trusted buyers: 3 completed purchases and no lost claims.

## How to protect yourself

- Show every flaw in your photos and describe it in your listing.
- Ship within 3 business days of the order being paid.
- Use tracking, and send the tracking number in the order chat the day it ships.
- Follow the packing rules on [Shipping rules](/p/shipping).
- Over $500, ship with signature confirmation and insurance for the full price.

## What Seller Protection does not cover

- A sale paid for outside CapeSwap.
- An item that is fake or not what the listing said. The buyer gets a full refund once you check the return, and you pay the return shipping. See [Returns and refunds](/p/returns-and-refunds).
- An item lost or broken in shipping. You are responsible until the carrier delivers it. See [Shipping rules](/p/shipping).

---

Questions? Contact us at [support@capeswap.com](mailto:support@capeswap.com).`,
};
configSellerProtectionWording.sealedLostOrBroken = {
  ...configSellerProtectionWording.lostOrBroken,
  text: configSellerProtectionWording.lostOrBroken.text.replace(
    'Once the return is on its way, the buyer gets a full refund.',
    'Once you check the return, the buyer gets a full refund.'
  ),
};

// CapeSwap anti-swap round 2 (ANTI_SWAP_PLUS, configAntiSwap.js): the page with the $150 rules,
// original claim photos and chargebacks. Shows only while that switch (and the sealed item
// protection) is on, so production keeps the page above until Brandon approves.
//
// TODO: Brandon + lawyer review before prod. Every rule below that is new in round 2 is a
// draft: the $150 unboxing video and packing photos, "original photos only" with denial and
// suspension, trusted buyers from $150, and the whole Chargebacks part. The chargeback cover
// is a [PLACEHOLDER] on purpose: while it is there, the page tells search engines not to list
// it and Ask CapeSwap does not read it.
configSellerProtectionWording.antiSwapPage = {
  ...configSellerProtectionWording.sealedPage,
  description:
    'How CapeSwap protects sellers: buyers pay before you ship, every claim needs proof, orders of $150 or more need an unboxing video, no refund goes out before you check the return, and CapeSwap answers chargebacks with your evidence.',
  shortVersion:
    "Buyers pay before you ship, and CapeSwap holds the payment until the order is complete. Every claim against you needs proof. Sealed items and orders of $150 or more need the buyer's unboxing video, and no refund goes out until you check the return. Ship on time, with tracking, and follow the packing rules.",
  text: `## Payment comes first

- The buyer pays when they order. You ship only after the order is paid.
- CapeSwap holds the payment until the order is complete, then sends it to your bank account. {orderCompletes}
- Deals made outside CapeSwap are not covered. Keep every payment here.

## Claims need proof

- A claim without photos is denied, except when the item never arrived.
- When tracking shows delivery to the address on the order, a "never arrived" claim is denied. Over $500, the signature is the proof.
- **Factory sealed items, and any order of $150 or more:** a claim for missing parts, damage, a wrong item, a fake, or an item not as described needs the buyer's unboxing video. It must be one unbroken video that starts with the shipping box still closed. No video, no claim.
- You get 2 days to answer a claim with your side and your photos.
- CapeSwap decides within 2 days by comparing the photos with the listing.
- If CapeSwap decides for you, the order is marked received and you are paid.

## Claim photos must be original

- A buyer's claim photos must be the original photos, not edited and not changed with AI.
- A claim with an edited or AI-changed photo is denied, and the buyer's account is suspended.
- CapeSwap keeps a fingerprint of every claim photo and the camera details of the original file, so a questioned photo can be checked.

## Sealed items: photos before you ship

- Before you can mark a factory sealed order shipped, add photos of the sealed box: all six sides, the factory seal and the barcode. Add the edition number too, if the item has one.
- You can also add the number of a tamper-proof sticker.
- The buyer sees these photos. CapeSwap uses them if there is a claim.

## Open and loose items of $150 or more: photos before you ship

- Before you can mark an order of $150 or more shipped, add 4 packing photos: the front of the item, the back, the item laid out with everything that comes with it (stands, hands, weapons, extra heads, paperwork), and the item in the shipping box before you close it.
- You can also add the number of a numbered tamper-evident tag, if you use one.
- The buyer sees these photos after you ship. CapeSwap uses them if there is a claim or a chargeback.

## No refund until you check the return

- If CapeSwap approves a return, you add a prepaid return label within 2 days. You pay for the label.
- The buyer ships the item back within 5 days, with tracking. If they don't, the claim closes and you are paid.
- When the return arrives, you have 2 days to open it on video or with photos and say if it matches what you sent.
- If it matches, or you don't answer in 2 days, the buyer gets a full refund.
- If it doesn't match, CapeSwap compares your photos from before you shipped, the buyer's unboxing video and your return video or photos. A swapped or damaged return is denied: you are paid and the buyer is banned.
- Your payout stays on hold until the claim is closed.

## Chargebacks

A chargeback is when a buyer asks their bank to take back a card payment, for example by saying the item never came or they never made the order. The bank holds the money while it decides.

- CapeSwap answers the bank through Stripe, its payment company. You don't have to.
- CapeSwap sends the order's evidence: your photos from before you shipped (box or packing photos, and the tamper sticker or tag number), the tracking and delivery date, the signature on orders over $500, the buyer's checkout and claim, and your photos or video from checking a return.
- If CapeSwap needs something more from you, it asks in the order chat or by email. Answer within the time it gives.
- The bank decides. That can take weeks or a few months.

**[PLACEHOLDER: not decided yet. Whether CapeSwap pays you back when the bank sides with a buyer on a fraud chargeback, although you followed every rule on this page. Draft for review: "If you followed every rule on this page and the bank still takes the payment back, CapeSwap covers the amount taken back." TODO: Brandon + lawyer review before prod]**

## Buyers who break the rules

- False claims and lost claims count as failed deals.
- 3 failed deals pause a buyer's buying for 30 days.
- 5 failed deals ban the account until the buyer contacts CapeSwap.
- You can block and report any member.

## Know your buyer

- Every order shows the buyer's record: completed purchases, their rating from sellers, claims filed and claims lost.
- You can review buyers after an order, and other sellers see that rating.
- On listings of $150 or more, you can choose to sell only to trusted buyers: 3 completed purchases and no lost claims.

## How to protect yourself

- Show every flaw in your photos and describe it in your listing.
- Ship within 3 business days of the order being paid.
- Use tracking, and send the tracking number in the order chat the day it ships.
- Follow the packing rules on [Shipping rules](/p/shipping).
- Over $500, ship with signature confirmation and insurance for the full price.

## What Seller Protection does not cover

- A sale paid for outside CapeSwap.
- An item that is fake or not what the listing said. The buyer gets a full refund once you check the return, and you pay the return shipping. See [Returns and refunds](/p/returns-and-refunds).
- An item lost or broken in shipping. You are responsible until the carrier delivers it. See [Shipping rules](/p/shipping).

---

Questions? Contact us at [support@capeswap.com](mailto:support@capeswap.com).`,
};

// Anti-swap round 2: what the Returns and refunds page (written in Console) gets while
// ANTI_SWAP_PLUS is on. The page itself is not changed in Console: the site swaps these
// sentences and adds the parts when it draws the page (CMSPage.js), so production keeps the
// Console text until Brandon approves. Each "find" must match the Console text exactly; a
// sentence that is no longer there is skipped.
//
// TODO: Brandon + lawyer review before prod. When approved, these belong in the Console page
// itself (Dev, Test and Live), and this list can then be emptied.
configSellerProtectionWording.antiSwapReturns = {
  replace: [
    {
      find: 'Sealed items need an unboxing video.',
      with: 'Sealed items and orders of $150 or more need an unboxing video.',
    },
    {
      find:
        'For a factory sealed item, add the link to your unboxing video. When an item never arrived',
      with:
        'For a factory sealed item, or any order of $150 or more, add the link to your unboxing video. Your photos must be the originals, not edited and not changed with AI. When an item never arrived',
    },
    {
      find:
        '- A claim about a factory sealed item without an unboxing video, except when the item never arrived.\n- Any item paid for outside CapeSwap.',
      with:
        '- A claim about a factory sealed item without an unboxing video, except when the item never arrived.\n- A claim about an order of $150 or more without an unboxing video, except when the item never arrived.\n- A claim with an edited or AI-changed photo.\n- Any item paid for outside CapeSwap.',
    },
    {
      find:
        'On items of $500 or more, a seller can choose to sell only to trusted buyers: 3 completed purchases on CapeSwap and no lost claims.',
      with:
        'On items of $150 or more, a seller can choose to sell only to trusted buyers: 3 completed purchases on CapeSwap and no lost claims.\n- Before an open or loose item of $150 or more ships, the seller photographs it with everything that comes with it, and packed in the shipping box.',
    },
  ],
  parts: [
    {
      // Right after "Factory sealed items"
      before: 'What a full refund includes',
      title: 'Orders of $150 or more',
      text: `An order of $150 or more is covered the same way as a factory sealed item. To be covered, film one unbroken unboxing video, starting with the shipping box still closed.

- A claim for missing parts, damage, a wrong item, a fake, or an item not as described needs this video. Without it, the claim is denied.
- A "never arrived" claim is decided by tracking. No video is needed.
- Send the video as a link: a YouTube unlisted video, Google Drive or iCloud, that anyone with the link can open. Keep the original video file until the claim is closed.
- Before shipping, the seller photographs the item: front, back, laid out with everything that comes with it, and packed in the shipping box. You see these photos on the order page.`,
    },
    {
      // Right after "How a claim works"
      before: 'Change of mind',
      title: 'Claim photos must be original',
      text: `Send the photos as they came from your camera or phone.

- An edited photo, or a photo changed or made with AI, is not accepted. The claim is denied and your account is suspended.
- CapeSwap keeps a fingerprint of each claim photo and the details of the original file, and may ask you for the original.`,
    },
  ],
};

/**
 * The words to show: with the sealed item protection rules while it is on, and the anti-swap
 * round 2 rules while that is on too.
 *
 * @param {boolean} sealedOn
 * @param {boolean?} antiSwapOn
 * @returns {Object} { page, lostOrBroken }
 */
configSellerProtectionWording.wordingFor = (sealedOn, antiSwapOn = false) =>
  sealedOn
    ? {
        page: antiSwapOn
          ? configSellerProtectionWording.antiSwapPage
          : configSellerProtectionWording.sealedPage,
        lostOrBroken: configSellerProtectionWording.sealedLostOrBroken,
      }
    : {
        page: configSellerProtectionWording.page,
        lostOrBroken: configSellerProtectionWording.lostOrBroken,
      };

module.exports = configSellerProtectionWording;
