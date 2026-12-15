// CapeSwap seller reliability: six builds that make sellers more reliable and protect accounts
// before launch. Every build has its own switch, and every switch starts OFF.
//
// HOW A SWITCH WORKS (the same as the launch basics, configLaunchBasics.js)
// - "enabled" below is the default for every server.
// - Each server (staging, live) can turn a build on or off for itself with a setting on its
//   Render service's Environment page: RELIABILITY_<NAME>_ENABLED=true or =false, where <NAME>
//   is the build's id in capitals with "_" between the words, for example
//   RELIABILITY_LATE_SHIPPING_ENABLED=true. The setting wins over "enabled".
// - Saving a setting on Render restarts that service. Nothing here needs a new deploy.
//
// No build charges, holds or refunds any money, and none changes the order process.
//
// (The file ends with "module.exports" on purpose: the server reads it too. Keep it a plain
// list of settings.)
const configSellerReliability = {
  // The address the emails tell members to write to (the same as configHeroDrop.js)
  supportEmail: 'support@capeswap.com',

  builds: [
    // Build 1: "late in 90 days" on shops and listings, an email to the seller for each late
    // order, and the listings paused at 3 late orders (30 days) or 5 (until the seller contacts
    // CapeSwap). Also needs RELIABILITY_LATE_COUNT_FROM (see lateShipping below).
    { number: 1, id: 'lateShipping', name: 'Late-shipping count and seller pause', enabled: false },
    // Build 2: "Need one more day?" on the seller's order page. Once per order, before the
    // ship-by date passes: 1 more business day. The buyer gets an email and a chat line.
    { number: 2, id: 'oneMoreDay', name: '"Need one more day?" button', enabled: false },
    // Build 3: an order whose item price is over $300 needs a photo of the item next to a short
    // code before "I've shipped this order" works. Kept in the private photo storage (the same
    // as receipts and return photos), so it also needs the PRIVATE_STORAGE_* settings.
    { number: 3, id: 'shipPhotoProof', name: 'Photo proof before shipping', enabled: false },
    // Build 4: an email to the member when their password or email address is changed in
    // Settings, or their payout bank account or card changes at Stripe. The Stripe part also
    // needs STRIPE_ACCOUNT_WEBHOOK_SECRET (the "whsec_..." of the Stripe webhook endpoint).
    { number: 4, id: 'accountEmails', name: 'Emails when an account changes', enabled: false },
    // Build 5: a record of what sold, saved on the order when it completes, and price help on
    // the price step matching on category, cleaned-up title and item number. Runs with the
    // seller numbers job (CAPESWAP_SELLER_STATS_ENABLED).
    { number: 5, id: 'saleRecords', name: 'Better sale records', enabled: false },
    // Build 6: once a day, an email to the owner (CAPESWAP_OWNER_EMAIL) listing the paid orders
    // still not marked shipped after unshippedAlert.afterDays. It only reads orders.
    { number: 6, id: 'unshippedAlert', name: 'Daily unshipped alert', enabled: false },
  ],

  // ---------------------------------------------------------------------------------------
  // Build 3: photo proof before shipping. Brandon's number, December 14, 2026.
  // ---------------------------------------------------------------------------------------
  unshippedAlert: {
    // UNSHIPPED ALERT: calendar days after payment (Brandon, December 14, 2026)
    afterDays: 7,
    // The days are counted in this time zone
    timeZone: 'America/New_York',
  },

  shipPhotoProof: {
    // PHOTO PROOF: the item price (shipping not counted) must be over this, in cents
    overCents: 30000,
  },

  // ---------------------------------------------------------------------------------------
  // Build 1: late shipping. Brandon's numbers, December 14, 2026.
  // ---------------------------------------------------------------------------------------
  lateShipping: {
    // Only orders paid on or after this day count. It is a setting on each Render service,
    // "YYYY-MM-DD", for example RELIABILITY_LATE_COUNT_FROM=2027-01-20. Set it to the day the
    // build is switched on there. Without it the build counts as off.
    countFromSetting: 'RELIABILITY_LATE_COUNT_FROM',
    // Late orders are counted over this many days
    windowDays: 90,
    // LATE ORDERS THAT PAUSE SELLING: at this many late orders in windowDays ...
    pauseAt: 3,
    // ... the seller's listings are closed for this many days (PAUSE LENGTH)
    pauseDays: 30,
    // LATE ORDERS THAT END SELLING: at this many, the listings stay closed until the seller
    // contacts CapeSwap and the owner lifts the pause on /admin
    endAt: 5,
    // Business days (Monday to Friday, without US federal holidays, the same as the ship-by
    // dates buyers see at checkout) end at midnight in this time zone
    timeZone: 'America/New_York',
  },

  // ---------------------------------------------------------------------------------------
  // DRAFT rule wording for sellers. NOT APPROVED: it stays a draft until Brandon says
  // LegalZoom approved it, and it shows only while its build is switched on. The help
  // assistant doesn't read it.
  // Markdown as on the Console pages: "- " a list item, [words](address) a link.
  // ---------------------------------------------------------------------------------------
  wording: {
    lateShipping: {
      // Added to the Seller Protection page (/seller-protection), before "Questions?"
      sellerProtection: {
        title: 'Late shipping',
        text: `- Ship within 3 business days of the order being paid, and add the tracking number when you mark it shipped. An order with no tracking number counts as not shipped.
- An order counts as late when it isn't marked shipped with a tracking number by its ship-by date. An order that is cancelled because you didn't ship it, or because you asked to cancel it, counts as late too.
- Your shop and your listings show how many of your orders were late in the last 90 days.
- 3 late orders in 90 days pause your listings for 30 days.
- 5 late orders in 90 days pause your listings until you contact CapeSwap.
- You get an email each time an order counts as late, with how many you have.
- If an order was counted by mistake, or you had a real emergency, email [support@capeswap.com](mailto:support@capeswap.com) with the order number.`,
      },
      // Added to the Shipping rules page from Console (/p/shipping), before its last line
      shippingRules: {
        title: 'Late shipping',
        text: `An order is late when it isn't marked shipped with a tracking number within 3 business days of being paid. An order cancelled because the seller didn't ship it, or because the seller asked to cancel it, is late too.

- Every shop and listing shows the seller's "late in 90 days".
- 3 late orders in 90 days pause the seller's listings for 30 days.
- 5 late orders in 90 days pause the seller's listings until they contact CapeSwap.`,
      },
      // Added to the answer "How fast do I need to ship?" on Seller help (/help/sellers)
      sellerHelp: [
        "An order that isn't marked shipped with a tracking number by its ship-by date counts as late. So does an order cancelled because you didn't ship it, or because you asked to cancel it.",
        [
          'Your shop and your listings show your late orders in the last 90 days.',
          '3 late orders in 90 days pause your listings for 30 days.',
          '5 late orders in 90 days pause your listings until you contact CapeSwap.',
        ],
        'You get an email each time an order counts as late. If it was a mistake or a real emergency, [email us](email) with the order number.',
      ],
    },
  },
};

module.exports = configSellerReliability;
