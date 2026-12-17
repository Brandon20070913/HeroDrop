// CapeSwap "best checkout, price check, offers, alerts" (December 2026): the settings of that job.
//
// Every build of the job has ONE switch, a server setting on Render. A build is on only when its
// setting is the word "true". Without the setting, or with anything else in it, the build is off
// and the site looks and works as it did before.
//
//   CHECKOUT_FAST=true    Build 1: the faster checkout (address book, review screen, sticky
//                         summary, the "Pay $65.00" button, each error under its own field)
//   CHECKOUT_WALLETS=true Build 2: the Apple Pay and Google Pay button at checkout, above the
//                         card form (it shows once a complete shipping address is chosen)
//
// (The file ends with "module.exports" on purpose: the server reads it too.)
const configCapeSwapBuying = {
  // The builds' switches: the name the code uses -> the server setting
  flags: [
    { id: 'checkoutFast', setting: 'CHECKOUT_FAST' },
    { id: 'checkoutWallets', setting: 'CHECKOUT_WALLETS' },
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
};

module.exports = configCapeSwapBuying;
