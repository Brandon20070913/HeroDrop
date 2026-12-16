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

  // Build 6: every seller gets a hidden label account of their own under CapeSwap's platform
  // account, made the first time they ask for prices, and every label is bought in it
  // (Brandon's answer: CapeSwap is a platform account, December 15, 2026). Sellers never see it.
  // For developers only: false buys labels in CapeSwap's own account instead (for example if
  // the label company says seller accounts don't work with a test key).
  sellerAccounts: true,

  // Build 5: the server setting with CapeSwap's own secret for the tracking address the label
  // company sends updates to (https://<site>/api/capeswap/labels/tracking-update?token=<it>).
  // Brandon makes it (at least 24 letters and numbers) and pastes it in Render and in the label
  // company's webhook page. While it isn't set, that address answers "not found".
  webhookTokenSetting: 'CAPESWAP_LABELS_WEBHOOK_TOKEN',
  webhookTokenMinLength: 24,
};

module.exports = configCapeSwapLabels;
