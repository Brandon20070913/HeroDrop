/**
 * CapeSwap "best checkout, price check, offers, alerts", Build 8: the owner's switches page
 * (/admin/switches). For each build: its server setting, whether it is on, and whether what it
 * needs is in place.
 *
 * It only ever says "set" or "not set". A setting's value is never read out, so no key, address
 * or account can leave the server through this page. Nothing here changes a setting: switches
 * are changed on Render.
 */
const configBuying = require('../../../src/config/configCapeSwapBuying');
const offersCore = require('../../../src/util/capeswapOffersCore');
const { hasIntegrationKeys } = require('../capeswapIntegration');
const { createSender, emailSettings } = require('../capeswapEmail/sender');
const { keyStatus } = require('../capeswapLabels/settings');
const { isBuyingOn } = require('./switches');

// The order to switch the builds on. The ones that touch payments come last: the two that
// change what a buyer pays, then Klarna (a new way to pay the same total).
const ORDER = [
  'checkoutFast',
  'checkoutWallets',
  'checkoutWalletsExpress',
  'buyerPriceCheck',
  'alerts',
  'followSellers',
  'offers',
  'offersAutopay',
  'checkoutKlarna',
];

// What a build needs, by the name the page has a sentence for.
//   switch:     another build that has to be on
//   keys:       the Sharetribe Integration API keys
//   optional:   the build works without it, with less
//   byHand:     something this server cannot see (a setting at Stripe or on Sharetribe)
//   money:      the build changes what a buyer pays or when, or how they can pay
const NEEDS = {
  checkoutFast: { optional: ['addressCheckKey'] },
  checkoutWallets: { byHand: ['stripeDomain', 'applePayLiveTest'] },
  // The wallet button on Stripe's Express Checkout Element: it is a kind of wallet button, so
  // it does nothing without the wallet button's own switch
  checkoutWalletsExpress: {
    switches: ['checkoutWallets'],
    // (with this button Google Pay needs the site's address at Stripe too, not only Apple Pay)
    byHand: ['stripeDomainExpress', 'applePayLiveTest'],
  },
  buyerPriceCheck: { keys: true },
  alerts: { keys: true, optional: ['emailService', 'postalAddress'] },
  // Follow a seller: the keys are for saving who a member follows and counting followers. It
  // sends no email of its own (its finds join the alert emails while Alerts is on).
  followSellers: { keys: true },
  offers: { keys: true, byHand: ['offersProcess'], money: true },
  offersAutopay: {
    switches: ['offers', 'checkoutFast'],
    keys: true,
    byHand: ['autopayProcess'],
    money: true,
  },
  // Klarna at checkout: the keys are for the job that finishes a paid order when the buyer
  // never comes back from Klarna's page
  checkoutKlarna: {
    keys: true,
    byHand: ['klarnaProcess', 'klarnaStripe', 'klarnaSharetribe'],
    money: true,
  },
};

const flagOf = id => configBuying.flags.find(f => f.id === id) || null;

// Is an optional part in place?
const optionalMet = (id, env) => {
  if (id === 'addressCheckKey') {
    return keyStatus(env) === 'ok';
  }
  if (id === 'emailService') {
    const sender = createSender(env);
    return !!sender && !sender.dryRun;
  }
  if (id === 'postalAddress') {
    return !!emailSettings(env).postalAddress;
  }
  return false;
};

/**
 * @param {Object?} env the server's settings (tests)
 * @returns {{ switches: Array<Object>, lowestOfferPercent: number, emailPracticeRun: boolean }}
 *   switches, in the order to switch them on:
 *   { id, setting, on, money, needs: [{ id, kind: 'switch'|'keys'|'optional', met }],
 *     byHand: [id], working }
 *   working: on, and every need that is not optional is met
 */
const switchesReport = (env = process.env) => {
  const keys = hasIntegrationKeys(env);
  const switches = ORDER.map(id => {
    const flag = flagOf(id);
    const wants = NEEDS[id] || {};
    const on = isBuyingOn(id, env);
    const needs = [
      ...(wants.switches || []).map(other => ({
        id: other,
        kind: 'switch',
        met: isBuyingOn(other, env),
      })),
      ...(wants.keys ? [{ id: 'integrationKeys', kind: 'keys', met: keys }] : []),
      ...(wants.optional || []).map(part => ({
        id: part,
        kind: 'optional',
        met: optionalMet(part, env),
      })),
    ];
    return {
      id,
      setting: flag ? flag.setting : null,
      on,
      money: wants.money === true,
      needs,
      byHand: wants.byHand || [],
      working: on && needs.every(need => need.kind === 'optional' || need.met),
    };
  }).filter(entry => entry.setting);
  const sender = createSender(env);
  return {
    switches,
    lowestOfferPercent: offersCore.minPercentOf(env),
    emailPracticeRun: !!sender?.dryRun,
  };
};

module.exports = { switchesReport, ORDER };
