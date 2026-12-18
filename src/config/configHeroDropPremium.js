// HeroDrop Premium: the paid membership for fans who buy and sell. Gold is the other one
// (configHeroDropGold.js).
// After changing a value, save the file. On your own computer the page updates by itself.
// The online site needs a new deploy.
//
// Joining and paying happen on Stripe's own pages, through the links below. No card field and
// no payment code is on HeroDrop itself. The links are not secrets: anyone who clicks a join
// button sees them. Never put a Stripe key (sk_..., rk_..., whsec_...) in this file.
const money = require('./configMoney');
const { pickPaymentLink } = require('./capeswapPaymentLinks');

// Stripe's TEST links for Premium. They are used only while the site has a TEST Stripe key
// (pk_test_), as staging does, and only when the settings below are not set
// (capeswapPaymentLinks.js). The live site never shows them.
const TEST_MONTHLY_JOIN_URL = 'https://buy.stripe.com/test_28E9ASfSJgdb5WT1AG3VC00';
const TEST_YEARLY_JOIN_URL = 'https://buy.stripe.com/test_eVq6oG9ulbWV1GD2EK3VC01';

const configHeroDropPremium = {
  // The main switch. false: nobody sees anything about Premium, anywhere on the site.
  premiumOn: true,

  // The three links, from Stripe. A button whose link is empty is hidden.
  // They are build-time settings on Render (capeswapPaymentLinks.js has the rules):
  //
  //   monthlyJoinUrl   the payment link of the monthly membership: REACT_APP_PREMIUM_MONTHLY_URL
  //   yearlyJoinUrl    the payment link of the yearly membership: REACT_APP_PREMIUM_YEARLY_URL
  //                    (without them: the test links above, only while the Stripe key is a
  //                    test key)
  //   manageUrl        the customer portal link, where a member changes or cancels:
  //                    REACT_APP_MEMBERSHIP_MANAGE_URL (the same link as Gold's)
  monthlyJoinUrl: pickPaymentLink({
    setting: process.env.REACT_APP_PREMIUM_MONTHLY_URL,
    testFallback: TEST_MONTHLY_JOIN_URL,
    publishableKey: process.env.REACT_APP_STRIPE_PUBLISHABLE_KEY,
  }),
  yearlyJoinUrl: pickPaymentLink({
    setting: process.env.REACT_APP_PREMIUM_YEARLY_URL,
    testFallback: TEST_YEARLY_JOIN_URL,
    publishableKey: process.env.REACT_APP_STRIPE_PUBLISHABLE_KEY,
  }),
  manageUrl: pickPaymentLink({
    setting: process.env.REACT_APP_MEMBERSHIP_MANAGE_URL,
    testFallback: '',
    publishableKey: process.env.REACT_APP_STRIPE_PUBLISHABLE_KEY,
  }),

  // The prices the site SHOWS, in US dollars. What a member really pays is set in Stripe,
  // on the two payment links. Keep these the same as there.
  monthlyPriceUsd: 10,
  yearlyPriceUsd: 100,

  // One switch for every "Join Premium" button on the site. false hides them all and leaves
  // the rest of Premium (the panel, the page, the badge) in place. It is meant for the phone
  // app later, where the app stores have their own rules about buttons that lead to a payment.
  showJoinButtons: true,

  // CapeSwap Rewards. Its on/off switch is not in this file: Rewards is "the new 12 features"
  // number 12, switched on and off in config/configNew12.js ("rewards"; on Render the setting
  // NEW12_REWARDS_ENABLED). While it is off the site says nothing about rewards. These are its
  // numbers:
  //
  //   rewardsRatePercent     percent back for a Premium member, and for a free account. Read
  //                          from config/configMoney.js: change them there.
  //   rewardsMonthlyCapUsd   the most one member can earn in a month, in US dollars
  rewardsRatePercent: {
    premium: money.premiumRewardsPercent,
    free: money.freeAccountRewardsPercent,
  },
  rewardsMonthlyCapUsd: 25,

  // "First look at new listings": an email to members with the newest listings. The email isn't
  // sent yet, so this switch is off, and while it is off the site doesn't name the perk
  // (Brandon's answer to user friction Q8, December 15). Turn it on once members get the email.
  // The New listings menu's promo then goes back to "a first look" (configMegaMenu.js).
  firstLookEmailOn: false,

  // When a signed-in user clicks a join button, the site adds their HeroDrop user ID and their
  // email address to the Stripe link, so you can match the payment to the account.
  // true: the email is filled in on Stripe's page and cannot be changed there, so the payment
  //       always carries the same email as the HeroDrop account.
  // false: the email is filled in, and the buyer may change it on Stripe's page.
  lockEmailAtStripe: true,

  // The address of the Premium page on this site (the part after the site name).
  pagePath: '/premium',

  // The address of the "thank you" page. In Stripe, on each payment link, set "After payment"
  // to "Don't show confirmation page" and type your site's address followed by this, for
  // example https://www.your-site.com/premium/welcome
  welcomePath: '/premium/welcome',

  // How the site knows who is Premium: a value with this name on the user's "metadata", which
  // only the marketplace owner can set, in Sharetribe Console. A user cannot change it from
  // their browser. The steps are in herodrop-kit/CONSOLE-TODO.md.
  memberMetadataKey: 'premium',
};

// (The file ends with "module.exports" on purpose: the server reads it too, for the Ask
// CapeSwap help assistant. Keep it free of imports.)
module.exports = configHeroDropPremium;
