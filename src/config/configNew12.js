// CapeSwap "the new 12 features": the features the user-friction report listed as not built
// (CapeSwap-user-friction-final-report.md, section 2, "Not built"). Every feature here has its
// own switch, and every switch starts OFF.
//
// HOW A SWITCH WORKS (the same as the seller reliability builds, configSellerReliability.js)
// - "enabled" below is the default for every server.
// - Each server (staging, live) can turn a feature on or off for itself with a setting on its
//   Render service's Environment page: NEW12_<NAME>_ENABLED=true or =false, where <NAME> is the
//   feature's id in capitals with "_" between the words, for example
//   NEW12_SHIPS_FROM_ENABLED=true. The setting wins over "enabled".
// - Saving a setting on Render restarts that service. Nothing here needs a new deploy.
//
// No feature here charges, holds or refunds any money, and none changes the order process.
// (Guest checkout, 2, makes the account a buyer needs on their behalf; the order process, prices
// and payment stay exactly the same. It waits for the developer review before it is turned on.)
// One feature changes what a buyer pays: 12, Rewards (money off an order, paid by CapeSwap out
// of its own fee). It stays off until the developer review is done.
//
// (The file ends with "module.exports" on purpose: the server reads it too. Keep it a plain
// list of settings.)
const configNew12 = {
  features: [
    // 1. Choosing a language (user friction 15, 11): "Pick a language." on the Translate page
    //    (the globe in the top bar). CapeSwap's own words were translated once into 19 languages
    //    (src/translations/new12/); Sharetribe's own files cover the template's menus. Rule,
    //    offer and Guarantee wording, emails and admin screens stay in English. The choice is a
    //    cookie (capeswap_language), so the server draws the page in that language.
    { number: 1, id: 'languages', name: 'Choosing a language', enabled: false },
    // 2. Guest checkout, "quiet account" (user friction report, Brandon's choice Dec 15): on
    //    checkout's "Your details" step (where every signed-out Buy now, from an item page or the
    //    cart, lands) a visitor can pick "Continue as a guest". They give only their email, name
    //    and what the sign-up form requires (the terms box, and any field Console marks as
    //    required at sign-up); no password. The site makes a normal Sharetribe account with a
    //    long random password nobody sees, signs them in, asks Sharetribe to email them its own
    //    "reset password" link (so they can set one later), and goes straight on to payment.
    //    The order sits in that account. An email that already has an account gets "Log in" and
    //    "Forgot password" instead; nothing is made. No order without an account, and nothing
    //    about payment, prices or the order steps changes. Render setting:
    //    NEW12_GUEST_CHECKOUT_ENABLED.
    { number: 2, id: 'guestCheckout', name: 'Guest checkout', enabled: false },
    // 3. Currency following you to another device (user friction 15): a signed-in member's
    //    picked currency is kept in their account, so their other devices show it too.
    { number: 3, id: 'currencyEveryDevice', name: 'Currency on every device', enabled: false },
    // 4. "Ships from" (user friction 24): the seller picks a US state or a country in the
    //    delivery step. Cards say "+ $6 shipping · from TX", and the item page's "Good to know"
    //    says "Ships from Texas, United States." Never an address.
    { number: 4, id: 'shipsFrom', name: 'Ships from', enabled: false },
    // 5. Spelling suggestions (user friction 6): a search that finds nothing offers "Did you
    //    mean ...?" with the misspelled words fixed, from the words in the site's listing
    //    titles. Only shown when the fixed search finds something.
    { number: 5, id: 'spellingHelp', name: 'Spelling help on empty searches', enabled: false },
    // 6. Photo tools in the sell form (user friction 39): pick several photos at once (as many
    //    as still fit), "Make cover" under any photo, and "Rotate" for a sideways one (the
    //    turned photo is uploaded in its place). With photo slots, the picked cover is saved
    //    first, before the slot photos, and remembered on the listing (publicData.coverPhoto).
    { number: 6, id: 'photoTools', name: 'Photo tools', enabled: false },
    // 7. Right-to-left languages (user friction 17): Arabic in the language list, with the page
    //    laid out right to left (<html dir="rtl">). Offered only while "languages" is on too.
    { number: 7, id: 'rightToLeft', name: 'Right-to-left languages', enabled: false },
    // 8. Renewal date and past charges for memberships (user friction 36): the Premium page
    //    shows a member when their Premium or Gold membership renews (or ends) and what they
    //    were charged, with Stripe's receipt for each. Read from Stripe with a read-only key
    //    (CAPESWAP_STRIPE_BILLING_KEY, rk_...); stays off without it. Never charges or changes
    //    anything.
    { number: 8, id: 'membershipBilling', name: 'Membership billing', enabled: false },
    // 9. Photos inside the dispute form (user friction 47): "Report a problem" takes photos.
    //    The buyer adds them in the form (and later, while the order is disputed); only they
    //    and the site's admins (on /admin/review) can see them. Needs the private photo
    //    storage settings (PRIVATE_STORAGE_*), the same as receipts and ship photos.
    //    maxPhotos: how many photos one order can have.
    {
      number: 9,
      id: 'disputePhotos',
      name: 'Photos in the dispute form',
      enabled: false,
      maxPhotos: 6,
    },
    // 10. Buyer pause (user friction Q2, report N13; the Terms, 13.4): a failed deal is an
    //     order CapeSwap cancels because the buyer was at fault, for example a false claim. An
    //     admin marks such an order "buyer at fault" on /admin/review (and can undo a mistaken
    //     mark). The server then refuses every new purchase by that buyer while they are
    //     paused; checkout says until when, with the support email. No email is sent, and no
    //     price, payout or order step changes. The marks are kept on the orders only (their
    //     metadata, which only this site's server can write), never on the member's profile.
    //     rules: the numbers from the Terms (13.4), in one place:
    //       pauseAt         at this many marks, buying is off for pauseDays days from the
    //                       newest mark, then back on by itself
    //       pauseDays       how long that pause lasts
    //       untilContactAt  at this many marks, buying stays off until an admin presses "Turn
    //                       buying back on" on /admin/review (the marks stay)
    {
      number: 10,
      id: 'buyerPause',
      name: 'Buyer pause',
      enabled: false,
      rules: { pauseAt: 3, pauseDays: 30, untilContactAt: 5 },
    },
    // 11. Family Mode in search suggestions (user friction 19): the site had no search
    //     suggestions, so this adds them: up to 5 matching listings under the search box while
    //     someone types. With Family Mode on, mature listings are never suggested.
    { number: 11, id: 'searchSuggestions', name: 'Search suggestions', enabled: false },
    // 12. CapeSwap Rewards (MONEY RULE: stays off until the developer review is done). This is
    //     the one switch for Rewards: while it is off the site says nothing about rewards (the
    //     Premium perk, "You'll earn $2.10 back."), nobody earns and nobody spends.
    //     - Earning: a Premium member earns the rewards percent (configMoney.js) of the item
    //       price of an order once it completes (the buyer can no longer report a problem), up
    //       to the monthly cap (configHeroDropPremium.js), counted by US Pacific months. Gold
    //       members earn nothing. A cancelled or refunded order earns nothing. A server job
    //       writes each earning on the order (its metadata, which only CapeSwap can write).
    //     - Spending: "Use my rewards" at checkout takes money off the order. CapeSwap pays it
    //       out of its own fee, so the seller's payout never changes; never more than
    //       CapeSwap's fee on the order after any other discount.
    //     Needs the Integration API keys (SHARETRIBE_INTEGRATION_CLIENT_ID and _SECRET).
    //     stripeMinimumChargeCents: Stripe's own smallest card charge in US dollars ($0.50).
    //     Rewards never bring an order's total below it.
    {
      number: 12,
      id: 'rewards',
      name: 'Rewards',
      enabled: false,
      stripeMinimumChargeCents: 50,
    },
  ],
};

module.exports = configNew12;
