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
//   CHECKOUT_WALLETS_EXPRESS=true
//                         The same button, drawn by Stripe's newer Express Checkout Element
//                         instead of its older Payment Request Button. It only counts while
//                         CHECKOUT_WALLETS=true: that switch decides whether there is a wallet
//                         button, this one which kind. Without it the older button is used.
//   PRICE_CHECK=true      Build 5: Price Check. The listing page's buy box says how the price
//                         compares with completed CapeSwap sales of the same item, the "Sold"
//                         switch on search, and "Price it right" on the sell form. It needs the
//                         Integration API keys (the same two the seller numbers use).
//   OFFERS=true           Build 6: offers. "Make offer" under Buy now, the seller's "Allow
//                         offers" switch, the inbox's Offers tab, the 24-hour hold of an
//                         accepted offer, and "Send offer to Hearts". Offers are steps of the
//                         purchase process on Sharetribe (ext/offers/). It needs the Integration
//                         API keys. OFFERS_MIN_PERCENT changes the lowest offer (default 60).
//   OFFERS_AUTOPAY=true   Build 6B: "Pay automatically if the seller accepts" on the offer
//                         sheet, for a buyer with a saved card and a saved address. It needs
//                         OFFERS=true, CHECKOUT_FAST=true (the address book) and the process
//                         version behind default-purchase/offers-2.
//   ALERTS=true           Build 7: alerts for people who are waiting. "Tell me when one is
//                         listed" on search, "Tell me when another one is listed" on a sold
//                         listing, alerts for wishes and hearts, and the Alerts page in the
//                         account. It needs the Integration API keys. Emails go out only
//                         when the email service is set (CAPESWAP_EMAIL_PROVIDER and its
//                         settings, with the business mailing address in
//                         CAPESWAP_EMAIL_POSTAL_ADDRESS); without it the finds still show on
//                         the Alerts page.
//   CHECKOUT_KLARNA=true  Klarna at checkout (pay later). A "Klarna" choice next to the card
//                         form, for a plain order in US dollars that ships to a US address and
//                         totals $50 to $10,000. The buyer pays on Klarna's own page and comes
//                         back. Klarna orders start on the process version behind
//                         default-purchase/klarna-1 (ext/klarna/); card orders are unchanged.
//                         It needs the Integration API keys (the server finishes an order
//                         whose buyer paid at Klarna and never came back).
//   FOLLOW_SELLERS=true   Follow a seller (pre-launch fix 3). A Follow button on a seller's
//                         page and next to the seller's name on a listing, the Following page
//                         in the account, the home shelf "From sellers you follow", and the
//                         seller's own follower count. Nobody ever sees who follows whom. It
//                         needs the Integration API keys. It sends no email of its own: while
//                         ALERTS=true too, a new listing from a followed seller joins the alert
//                         emails, at most one such email a day.
//
// (The file ends with "module.exports" on purpose: the server reads it too.)
const configCapeSwapBuying = {
  // The builds' switches: the name the code uses -> the server setting
  flags: [
    { id: 'checkoutFast', setting: 'CHECKOUT_FAST' },
    { id: 'checkoutWallets', setting: 'CHECKOUT_WALLETS' },
    { id: 'checkoutWalletsExpress', setting: 'CHECKOUT_WALLETS_EXPRESS' },
    // Not "priceCheck": that name is the older Too-good-to-be-true check (configFeatures22.js)
    { id: 'buyerPriceCheck', setting: 'PRICE_CHECK' },
    { id: 'offers', setting: 'OFFERS' },
    { id: 'offersAutopay', setting: 'OFFERS_AUTOPAY' },
    { id: 'alerts', setting: 'ALERTS' },
    { id: 'checkoutKlarna', setting: 'CHECKOUT_KLARNA' },
    { id: 'followSellers', setting: 'FOLLOW_SELLERS' },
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

  // Build 2: Apple Pay and Google Pay (Stripe's Payment Request Button, as in Sharetribe's
  // guide; with CHECKOUT_WALLETS_EXPRESS on, Stripe's Express Checkout Element)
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
    // How long that place is kept free, in milliseconds, counted from when it is on the page.
    // If Stripe has not said by then whether this browser has a wallet, the place is given
    // back and the card form moves up. A button that arrives later still shows.
    placeWaitMs: 8000,
    // CHECKOUT_WALLETS_EXPRESS: the same button on Stripe's Express Checkout Element
    express: {
      // When each wallet's button shows. 'auto': in a browser where that wallet is set up, as
      // with the older button. 'always': also where the buyer would have to sign in to the
      // wallet first. 'never': not at all.
      show: { applePay: 'auto', googlePay: 'auto' },
      // These never show here, whatever is switched on in Stripe's dashboard
      never: ['link', 'paypal', 'klarna', 'amazonPay'],
      // The words on a button ('plain' is the wallet's own logo, with no words) and its colour
      buttonType: { applePay: 'plain', googlePay: 'plain' },
      buttonTheme: { applePay: 'black', googlePay: 'black' },
      // The corners of a button, in pixels
      borderRadius: 12,
      // The wallet hands over the card's billing address, for the bank's address check, and the
      // buyer's email. The shipping address always comes from the page, never from the wallet.
      billingAddressRequired: true,
      emailRequired: true,
      // How Sharetribe makes the payment (its own Stripe action): the money is held first and
      // collected later, and it is a card payment. The button has to say the same, or Stripe
      // refuses to confirm Sharetribe's payment with it.
      captureMethod: 'manual',
      paymentMethodTypes: ['card'],
    },
  },

  // The small payment icons under "Add to cart" (Rival Radar, finding 17). They have to say
  // exactly what checkout takes, so change this list only together with checkout or Stripe.
  // Apple Pay, Google Pay and Klarna are not here: their icons follow checkout's own rules
  // (src/components/PaymentIcons/PaymentIcons.js).
  paymentIcons: {
    // The cards checkout's card form takes: every brand Stripe accepts for a business in the
    // United States without extra setup (https://docs.stripe.com/payments/cards). The form
    // blocks none of them. If one is ever blocked in Stripe, take it out here too.
    cards: ['visa', 'mastercard', 'amex', 'discover', 'diners', 'jcb', 'unionpay'],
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

  // Build 6: offers. The steps are in the purchase process on Sharetribe (ext/offers/), the
  // rules in src/util/capeswapOffersCore.js. Every amount is checked by the server.
  offers: {
    // The purchase process version that has the offer steps. Only offers start on it; a plain
    // order keeps starting on the listing's own alias (default-purchase/release-1).
    processAlias: 'default-purchase/offers-1',
    // The lowest offer, as a percent of the price. The server setting OFFERS_MIN_PERCENT
    // changes it (a whole number from 1 to 99).
    minPercent: 60,
    minPercentSetting: 'OFFERS_MIN_PERCENT',
    // One buyer: this many offers on one listing, and this many open offers at once
    maxPerListing: 3,
    maxOpen: 10,
    // One buyer: this many new offers (on different listings) in 24 hours. Counted from the
    // buyer's own orders on Sharetribe, so it holds across restarts, unlike the brake below.
    // It keeps one buyer from sending low offers to many sellers in a day.
    maxNewPerDay: 20,
    // One counter per side per round, and this many rounds (the process has 3)
    rounds: 3,
    // An offer or a counter lasts this long, and an accepted offer is held this long. These
    // two are for the countdowns: the timers themselves are in the process (PT24H).
    offerHours: 24,
    holdHours: 24,
    // The offer sheet's quick picks: percent off the price
    quickPicks: [5, 10, 15],
    // Where things are kept, in Sharetribe's own data:
    //   the listing's public data: true when the seller turned "Allow offers" off
    offKey: 'capeswapOffersOff',
    //   the listing's private data (only the seller and this server read it): the hidden
    //   amounts { acceptInCents, declineInCents }
    autoKey: 'capeswapOfferAuto',
    //   the listing's metadata (only this server writes it): { until } while it is on hold.
    //   Never an amount and never a person.
    holdKey: 'capeswapOfferHold',
    //   the order's metadata (only this server writes it): { amounts: [{ by, inCents, at }],
    //   acceptedInCents, acceptedAt }. Only the buyer and the seller of that order read it.
    orderKey: 'capeswapOffer',
    // Build 6B (OFFERS_AUTOPAY): "Pay automatically if the seller accepts"
    autopay: {
      // The process version that has the step autopay-offer. While OFFERS_AUTOPAY is on, new
      // offers start on it; an offer that started earlier is paid by hand as before.
      processAlias: 'default-purchase/offers-2',
    },
    // Send offer to Hearts: a private lower price for everyone who hearted the listing
    hearts: {
      // At least this many percent off the price
      minPercentOff: 5,
      // It is valid this long
      validHours: 48,
      // At most once in this many days for one listing
      everyDays: 7,
      // The listing's private data: { priceInCents, sentAt, until }. The listing's metadata
      // holds { sentAt, until } only, so a page knows when to ask. Never the price.
      key: 'capeswapHeartsOffer',
      // The order's note that it was bought at the private price
      orderNote: 'capeswapHeartsPrice',
    },
    // How often one person may ask (a brake, kept in this server's memory)
    perMinute: 30,
    perDay: 600,
  },

  // Build 7: alerts for people who are waiting. A member's alerts are kept in the private part
  // of their own account (privateData.capeswapAlerts); see src/util/capeswapAlertsCore.js.
  alerts: {
    // The most alerts one member can save ("Tell me when one is listed" and "Tell me when
    // another one is listed"). Hearts and wishes are not counted: they have their own limits.
    maxAlerts: 25,
    // How many finds a member's Alerts page keeps (the newest)
    maxMatches: 40,
    // A hearted listing's price must go down by at least this many percent
    priceDropPercent: 5,
    // Emails: the first find for an alert goes out right away, then at most one email for each
    // alert in 24 hours, and at most this many alert emails for one member in 24 hours.
    // Everything that is due goes into one email.
    emailsPerDay: 3,
    // The most listings one email names (the rest are on the Alerts page)
    emailMaxItems: 8,
    // How often the server reads every member's alerts, hearts and wishes again, in minutes.
    // An alert made on this site counts at once; a heart counts after the next read.
    rereadMinutes: 10,
    // How often waiting emails are looked at again, in minutes
    sweepMinutes: 15,
    // How often one person may ask (a brake, kept in this server's memory)
    perMinute: 30,
    perDay: 400,
  },

  // Follow a seller (FOLLOW_SELLERS). Who a member follows is kept in the private part of
  // their own account (privateData.capeswapFollowing); see src/util/capeswapFollowsCore.js.
  follows: {
    // The most sellers one member can follow
    maxFollowing: 100,
    // The Following page shows this many sellers, then "Show more"
    pageSize: 12,
    // The home shelf "From sellers you follow": the newest listings of the sellers the member
    // followed last. How many sellers are asked for, how many listings from each, and how
    // many cards the shelf shows at most.
    shelfSellers: 6,
    shelfPerSeller: 4,
    shelfCount: 12,
    // How often the server counts every seller's followers again, in minutes. A follow made
    // on this site counts at once.
    countEveryMinutes: 30,
    // How often one person may ask (a brake, kept in this server's memory)
    perMinute: 30,
    perDay: 300,
  },

  // Klarna at checkout (CHECKOUT_KLARNA). The steps are in the purchase process on Sharetribe
  // (ext/klarna/), the rules in src/util/capeswapKlarnaCore.js. The server checks every one of
  // them again before an order starts.
  klarna: {
    // The purchase process version that has the Klarna steps. Only Klarna orders start on it;
    // a card order keeps starting on the listing's own alias (default-purchase/release-1).
    processAlias: 'default-purchase/klarna-1',
    // Klarna is offered for orders in this currency that ship to this country
    currency: 'USD',
    country: 'US',
    // The lowest and the highest total (everything in, in cents) Klarna is offered for.
    // Klarna's fee is higher than a card's and CapeSwap carries it, so small orders stay
    // card only.
    minTotalInCents: 5000,
    maxTotalInCents: 1000000,
    // How long the item is held while the buyer is at Klarna. This one is for the wording: the
    // timer itself is in the process (PT30M).
    waitMinutes: 30,
    // The server looks at waiting Klarna orders this often, in seconds, and tries to finish
    // the ones that were paid
    sweepSeconds: 60,
    // A waiting order is first looked at when it is this old, in seconds (the buyer who comes
    // straight back finishes the order themselves)
    firstLookSeconds: 90,
    // The most waiting orders looked at in one go
    sweepMax: 40,
    // How often one buyer may ask to pay another way (a brake, kept in this server's memory)
    perMinute: 10,
    perDay: 100,
  },
};

module.exports = configCapeSwapBuying;
