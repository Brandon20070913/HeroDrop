// CapeSwap "best checkout, price check, offers, alerts" (December 2026): the settings of that job.
//
// Every build of the job has ONE switch, a server setting on Render. A build is on only when its
// setting is the word "true". Without the setting, or with anything else in it, the build is off
// and the site looks and works as it did before.
//
//   CHECKOUT_FAST=true    Build 1: the faster checkout (address book, review screen, sticky
//                         summary, the "Pay $65.00" button, each error under its own field)
//   CHECKOUT_WALLETS=true Build 2: the Apple Pay and Google Pay button at checkout, above the
//                         card form (it shows as soon as checkout opens)
//   PRICE_CHECK=true      Build 5: Price Check. The listing page's buy box says how the price
//                         compares with completed CapeSwap sales of the same item, the "Sold"
//                         switch on search, and "Price it right" on the sell form. It needs the
//                         Integration API keys (the same two the seller numbers use).
//
// (The file ends with "module.exports" on purpose: the server reads it too.)
const configCapeSwapBuying = {
  // The builds' switches: the name the code uses -> the server setting
  flags: [
    { id: 'checkoutFast', setting: 'CHECKOUT_FAST' },
    { id: 'checkoutWallets', setting: 'CHECKOUT_WALLETS' },
    // Not "priceCheck": that name is the older Too-good-to-be-true check (configFeatures22.js)
    { id: 'buyerPriceCheck', setting: 'PRICE_CHECK' },
  ],

  // Build 1: the buyer's address book. It is kept in the buyer's own account, in the private
  // part that only the buyer (and the marketplace's operator) can read. It is never public.
  addressBook: {
    // Its name in the account's private data
    key: 'capeswapAddressBook',
    // The most addresses one buyer can save
    max: 5,
    // "Save this address" starts ticked for a buyer with no saved address yet (their first
    // purchase). false: it starts unticked, and nothing is saved unless the buyer ticks it.
    saveTickedAtFirst: true,
  },

  // Build 1: the address check. It runs only when the label company's TEST key is set
  // (SHIPPO_API_TOKEN, the same key CapeSwap labels use), and only for US addresses. Without the
  // key the check is skipped and checkout works the same. How often one buyer may ask:
  addressCheck: {
    perMinute: 10,
    perDay: 60,
  },

  // Build 2: Apple Pay and Google Pay (Stripe's Payment Request Button, as in Sharetribe's guide)
  wallets: {
    // The button never shows these. Link stays off: Sharetribe's guide does not cover it.
    disableWallets: ['link', 'browserCard'],
    // The button's height in pixels (a comfortable tap on a phone)
    buttonHeight: 48,
    // How often one buyer may ask for a seller's payment account. Checkout asks once a page.
    accountLookup: {
      perMinute: 20,
      perDay: 300,
    },
    // How long the server remembers which payment account a listing's seller has, in minutes
    accountCacheMinutes: 10,
    // This browser remembers whether it had a wallet last time, so the button's place is kept
    // free while the page loads (its name in the browser's own storage)
    seenKey: 'capeswapWalletSeen',
  },

  // Build 5: Price Check. Only CapeSwap's own completed orders and live listings are read.
  // Nothing comes from another website. The rules are in src/util/capeswapPriceCheckCore.js.
  priceCheck: {
    // Sales that completed in the last 12 months count
    windowDays: 365,
    // The label ("Below recent sales" ...) needs this many sales of the same item
    minSales: 3,
    // "In line with recent sales": within this many percent of the middle price, either way
    inLinePercent: 10,
    // "Last sold on CapeSwap" shows at most this many sales, newest first
    lastSoldRows: 5,
    // The sell form suggests a price range only with this many sales
    suggestMinSales: 5,
    // "N collectors hearted this" shows from this many hearts
    heartsMin: 3,
    // The dates shown (sold on, changed on) are the calendar day in this time zone: US Pacific
    // time, the last of the mainland US, so a date is never a day ahead for a US visitor
    dayTimeZone: 'America/Los_Angeles',
    // A price drop within this many days of a raise is not shown as a drop
    raiseThenDropDays: 7,
    // The most price changes kept for one listing
    historyMax: 24,
    // Where the server keeps things, in Sharetribe's own data. The sold record is in the
    // order's metadata; the price changes are in the listing's metadata.
    soldKey: 'capeswapSold',
    historyKey: 'capeswapPriceHistory',
    // The orders are read again at most this often (hours), and one listing's answer is kept
    // this long (minutes)
    refreshHours: 6,
    listingCacheMinutes: 10,
    // Sold records written in one go for older orders (each takes about 2 seconds)
    backfillPerPass: 40,
    // The "Sold" switch on search: sold items on one page
    soldPerPage: 24,
    // The listing field that holds the top category (Console's category setting)
    categoryField: 'categoryLevel1',
    // What makes two listings "the same item", by top category (the Console category IDs).
    // use: the seller's answers to "What is this item?" that are compared. required: the ones a
    // listing must have, or it gets no comparisons. A category that isn't listed never gets
    // comparisons (apparel, cosplay and props, bundles and lots).
    //   brand = maker or publisher, line = series or set, itemNumber = issue, card, item or set
    //   number, edition = variant, printing or parallel
    // A graded item is also compared only with the same grading company and the same score, and
    // never with an ungraded one. The title is never compared.
    keyParts: {
      comics: { use: ['line', 'itemNumber', 'edition'], required: ['line', 'itemNumber'] },
      'trading-cards': { use: ['line', 'itemNumber', 'edition'], required: ['line', 'itemNumber'] },
      'lego-sets': { use: ['itemNumber'], required: ['itemNumber'] },
      'action-figures': {
        use: ['brand', 'line', 'itemNumber', 'edition'],
        required: ['brand', 'itemNumber'],
      },
      statues: {
        use: ['brand', 'line', 'itemNumber', 'edition'],
        required: ['brand', 'itemNumber'],
      },
      'vinyl-figures': {
        use: ['brand', 'line', 'itemNumber', 'edition'],
        required: ['brand', 'itemNumber'],
      },
    },
    // A graded item from one of these grading companies gets no comparisons: "other" is not
    // one company, so two of them can't be told to be the same
    noCompareCompanies: ['other'],
    // How often one visitor's browser may ask (a brake, kept in this server's memory)
    perMinute: 60,
    perDay: 2000,
  },
};

module.exports = configCapeSwapBuying;
