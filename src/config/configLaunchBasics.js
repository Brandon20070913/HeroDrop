// CapeSwap launch basics (before opening day, January 20, 2027): one on/off switch for each
// build. The website and the server both read this file.
//
// To turn a build on or off:
// - here: change its "enabled" to true or false, save, and deploy; or
// - without a code change: on the server (Render > Environment, or the .env file on your own
//   computer) add LAUNCH_<ID>_ENABLED=true or =false, where <ID> is the build's id in capitals
//   with underscores. For example LAUNCH_US_ONLY_ENABLED=true turns on Build 1. Then restart
//   the server (Render does this by itself after "Save changes"). The server's setting wins
//   over this file.
//
// Off means that part of the site works exactly as it did before the build.
//
// Every build starts switched off. Turn one on only when Brandon says so.
//
// (The file ends with "module.exports" on purpose: that is the form the server can read.
// Keep it a plain list of settings.)
const configLaunchBasics = {
  builds: [
    // Build 1: "Ships to: United States only" (or the seller's choice) on listing cards and
    // above the Buy button. Needs "Ships to my country" (configFeatures22.js, shipsTo) on too.
    { number: 1, id: 'usOnly', name: 'US only by default', enabled: false },
    // Build 2: graded items. The sell form adds Beckett and SGC and needs the certificate
    // number; the listing page links "Check this certificate on [company]'s site" and never
    // shows "Cert verified"; two open listings with the same grading company and certificate
    // number are both closed and go to "Certificate duplicates" on /admin/review.
    { number: 2, id: 'certCheck', name: 'Certificate check for graded items', enabled: false },
    // Build 3: the seller ID badge becomes "ID checked". It goes to sellers who finished their
    // Stripe payout setup (the daily seller numbers job asks Stripe), and tapping it shows the
    // one sentence in en.json "HeroDrop.launch.idChecked.sentence". No Stripe logo; nothing
    // private is shown or saved, only yes or no.
    { number: 3, id: 'idChecked', name: '"ID checked" mark', enabled: false },
    // Build 4: the Seller Protection page (/seller-protection) and a "Lost or broken in
    // shipping" part at the end of the Shipping rules page. Their words are in
    // configSellerProtectionWording.js. While off, the page is "not found", the part is not
    // shown, and nothing links to either. While on, Seller Protection is linked from the
    // footer (Help), Seller help and the sell form's price step. Any text still marked
    // [PLACEHOLDER] keeps the page out of Google.
    { number: 4, id: 'sellerProtection', name: 'Seller Protection page', enabled: false },
    // Build 5 (MONEY RULE: stays off until Brandon says the developer review is done): the
    // payout and the buyer's 3 days to report a problem are counted from the day the carrier's
    // tracking shows the order delivered. Sellers type the tracking number when they mark an
    // order shipped. Settings: configPayoutAfterDelivery.js. It needs the new order process
    // (ext/launch-basics/default-purchase/, NOT live) and counts as off until the server also
    // has LAUNCH_PAYOUT_FROM_PROCESS_VERSION, the version number that process got.
    {
      number: 5,
      id: 'payoutAfterDelivery',
      name: 'Payout and report window after delivery',
      enabled: false,
      money: true,
    },
  ],

  // Build 2 settings.
  certCheck: {
    // The grading companies on the sell form while Build 2 is on, in this order. The IDs are
    // the option IDs of the Console listing field "Grading company" (beckett and sgc were added
    // there, in Dev and Test, on 2026-12-14; the shop menu's "Graded" links include them).
    // The names shown are in en.json, "HeroDrop.grades.company.<id>". "other" shows as "Other".
    companies: ['cgc', 'cbcs', 'psa', 'beckett', 'sgc', 'afa', 'other'],
    // The companies above that the older list (configCapeSwapTrust.js gradingCompanies) lacks.
    // A listing may hold them whether Build 2 is on or off.
    addedCompanies: ['beckett', 'sgc'],

    // Where a buyer checks a certificate, by grading company. "{cert}" is replaced by the
    // listing's certificate number (spaces and dashes left out). byCategory: another address
    // for a top category (the Console category IDs). digitsOnly: the address takes only digits;
    // another number links to "page" instead. needsAccount: the company asks the buyer to
    // sign in (said next to the link). A company that is not listed gets no link: CBCS (its
    // site closed in 2026) and "other".
    // Checked on December 13, 2026: CGC's and Beckett's pages answer. PSA, SGC and AFA turn
    // away automated visits, so open one of their links by hand after changing an address.
    lookup: {
      cgc: {
        url: 'https://www.cgcgrading.com/certlookup/',
        byCategory: {
          comics: 'https://www.cgcgrading.com/certlookup/comics/{cert}/',
          'trading-cards': 'https://www.cgcgrading.com/certlookup/cards/{cert}/',
        },
      },
      psa: { url: 'https://www.psacard.com/cert/{cert}' },
      beckett: {
        url: 'https://www.beckett.com/grading/card-lookup',
        byCategory: {
          'trading-cards':
            'https://www.beckett.com/grading/card-lookup?item_type=BGS&item_id={cert}',
        },
        digitsOnly: true,
        page: 'https://www.beckett.com/grading/card-lookup',
      },
      sgc: { url: 'https://gosgc.com/cert-code-lookup' },
      afa: {
        url: 'https://apps.cgagrading.com/submissions/serial-number-search?serial={cert}',
        page: 'https://apps.cgagrading.com/submissions/serial-number-search',
        digitsOnly: true,
        needsAccount: true,
      },
    },
  },
};

module.exports = configLaunchBasics;
