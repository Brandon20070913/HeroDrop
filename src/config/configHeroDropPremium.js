// HeroDrop Premium: the one paid membership.
// After changing a value, save the file. On your own computer the page updates by itself.
// The online site needs a new deploy.
//
// Joining and paying happen on Stripe's own pages, through the links below. No card field and
// no payment code is on HeroDrop itself. The links are not secrets: anyone who clicks a join
// button sees them. Never put a Stripe key (sk_..., rk_..., whsec_...) in this file.
const configHeroDropPremium = {
  // The main switch. false: nobody sees anything about Premium, anywhere on the site.
  premiumOn: false,

  // The three links, pasted from Stripe. A button whose link is empty is hidden.
  // While testing, paste Stripe's TEST links here (they contain "test_").
  //
  //   monthlyJoinUrl   the payment link of the monthly membership
  //   yearlyJoinUrl    the payment link of the yearly membership
  //   manageUrl        the customer portal link, where a member changes or cancels
  monthlyJoinUrl: '',
  yearlyJoinUrl: '',
  manageUrl: '',

  // The prices the site SHOWS, in US dollars. What a member really pays is set in Stripe,
  // on the two payment links. Keep these the same as there.
  monthlyPriceUsd: 10,
  yearlyPriceUsd: 100,

  // One switch for every "Join Premium" button on the site. false hides them all and leaves
  // the rest of Premium (the panel, the page, the badge) in place. It is meant for the phone
  // app later, where the app stores have their own rules about buttons that lead to a payment.
  showJoinButtons: true,

  // HeroDrop Rewards. Rewards is not built yet, so this switch is off, and while it is off the
  // site says nothing about rewards. The numbers below are ready for when it is built.
  //
  //   rewardsRatePercent     percent back for a Premium member, and for a free account
  //   rewardsMonthlyCapUsd   the most one member can earn in a month, in US dollars
  rewardsOn: false,
  rewardsRatePercent: { premium: 5, free: 0 },
  rewardsMonthlyCapUsd: 25,

  // The address of the Premium page on this site (the part after the site name).
  pagePath: '/premium',

  // How the site knows who is Premium: a value with this name on the user's "metadata", which
  // only the marketplace owner can set, in Sharetribe Console. A user cannot change it from
  // their browser. The steps are in herodrop-kit/CONSOLE-TODO.md.
  memberMetadataKey: 'premium',
};

export default configHeroDropPremium;
