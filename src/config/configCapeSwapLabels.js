// CapeSwap labels: sellers buy a shipping label on their sale page (test mode only for now).
//
// ONE switch turns everything on: the server setting CAPESWAP_LABELS_ENABLED=true. It starts
// off. While it is off there is no button, no "Ship from" tab, and the server's label addresses
// answer "not found".
//
// The label company's key is the server setting SHIPPO_API_TOKEN. It stays on the server: it is
// never sent to the browser, written to the logs or saved in the code. Until February only a
// test key (it starts "shippo_test_") is accepted; a live key ("shippo_live_") is refused.
//
// Sellers never see the label company's name: on the site this is "CapeSwap labels".
//
// The signature and insurance rule (orders over $500) is in configCapeSwapShipping.js
// (signatureAndInsuranceOverUSD), the same number the shipping helper uses.
//
// (The file ends with "module.exports" on purpose: the server reads it too.)
const configCapeSwapLabels = {
  // The server setting that turns CapeSwap labels on ("true") or off (anything else).
  switchSetting: 'CAPESWAP_LABELS_ENABLED',

  // The server setting with the label company's key.
  keySetting: 'SHIPPO_API_TOKEN',

  // The carriers sellers can buy labels from: CapeSwap's name -> the label company's name.
  carriers: {
    usps: 'usps',
    ups: 'ups',
  },

  // The label file: 'PDF' is a full page for home printers (Brandon's pick, December 15, 2026).
  // 'PDF_4x6' would suit label printers.
  labelFileType: 'PDF',

  // Over $500: the kind of signature asked for. 'STANDARD' means anyone at the address can sign
  // (Brandon's pick, December 15, 2026). 'ADULT' would need someone over 21.
  signatureType: 'STANDARD',

  // The most the label company's insurance covers (US dollars, from its docs). An order whose
  // item price is over $500 AND over this can't be insured in full, so CapeSwap labels don't
  // offer a label for it: the seller ships it the way they do today.
  insuranceMaxUSD: 10000,

  // The box: the largest numbers a seller can type (the same as the listing's box size fields)
  maxWeightPounds: 150,
  maxSideInches: 108,

  // How long the server waits for the label company (seconds)
  timeoutSeconds: 20,

  // "Our pick" is the cheapest price that fits the label rules (tracked, US only, and over $500
  // signature and full insurance); when two cost the same, the faster one. Services listed here
  // (the label company's service names) are never "Our pick", but still show under "See other
  // options". Brandon chose on 2026-12-15 to keep USPS Media Mail out: USPS takes it only for
  // books and media, so collectibles sent that way can be charged extra postage.
  pickSkipsServices: ['usps_media_mail'],

  // Shipping price helper (listing Delivery step): a CapeSwap label price from the seller's Ship
  // from ZIP to the far side of the lower 48 states (Brandon, 2026-12-15). Sellers whose ZIP
  // starts with one of westZipStarts (the western states) are priced to Maine, everyone else to
  // Washington state. Public city hall addresses, used only to ask for a price; nothing is ever
  // bought for them.
  estimateTo: {
    westZipStarts: ['8', '9'],
    maine: {
      name: 'CapeSwap estimate',
      street1: '389 Congress St',
      city: 'Portland',
      state: 'ME',
      zip: '04101',
      country: 'US',
    },
    washington: {
      name: 'CapeSwap estimate',
      street1: '600 4th Ave',
      city: 'Seattle',
      state: 'WA',
      zip: '98104',
      country: 'US',
    },
  },

  // Build 6: true gives every seller a hidden label account of their own under CapeSwap's
  // platform account, made the first time they ask for prices, and every label is bought in it.
  // Sellers never see it. false buys every label in CapeSwap's own account.
  // OFF since December 15, 2026 (Brandon's choice): on staging the label company refused to make
  // a seller account with CapeSwap's test key, although the key itself worked. Turn it back on
  // only once the label company confirms seller ("managed") accounts work for CapeSwap.
  // For developers only.
  sellerAccounts: false,

  // Build 5: the server setting with CapeSwap's own secret for the tracking address the label
  // company sends updates to (https://<site>/api/capeswap/labels/tracking-update?token=<it>).
  // Brandon makes it (at least 24 letters and numbers) and pastes it in Render and in the label
  // company's webhook page. While it isn't set, that address answers "not found".
  webhookTokenSetting: 'CAPESWAP_LABELS_WEBHOOK_TOKEN',
  webhookTokenMinLength: 24,

  // Seller pays (Brandon's pick, December 16, 2026): a CapeSwap label's cost comes off the
  // seller's NEXT sale, in a price line only the seller sees. It can't come off the order the
  // label is for: Sharetribe fixes an order's payout when the buyer pays, and the label is bought
  // after that. Its own switch, the server setting below, starts off. While it is off nothing is
  // taken and the label card says nothing about it.
  // What a seller owes is never saved: it is worked out from their own sales each time
  // (src/util/capeswapLabelsOwedCore.js).
  payoutDeduction: {
    switchSetting: 'CAPESWAP_LABELS_PAYOUT_DEDUCTION_ENABLED',
    // What a sale always pays the seller, in US cents: Stripe can't pay out $0. What a seller
    // owes beyond the rest of the sale stays owed and comes out of a later sale.
    keepPayoutCents: 1,
    // While a seller owes this much or more for CapeSwap labels, "Buy a label" is paused for
    // them until their sales bring it under (Brandon, December 16, 2026: $25). A seller who owes
    // nothing can always buy one label, whatever it costs. Buying a label elsewhere always works.
    owedLimitCents: 2500,
  },
};

module.exports = configCapeSwapLabels;
