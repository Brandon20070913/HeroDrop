// CapeSwap launch basics, Build 5: payout and report window after delivery (MONEY RULE).
//
// While Build 5 is on (configLaunchBasics.js, id "payoutAfterDelivery"):
// - a seller types the tracking number when they mark an order shipped;
// - CapeSwap's server asks the carrier (through Shippo) when it was delivered;
// - the buyer then has afterDeliveryDays to report a problem, and the payout is sent at the end
//   of those days (sooner if the buyer marks the order received);
// - if tracking never shows "delivered", today's timer stays: the payout is sent 14 days after
//   the seller marked it shipped (configCapeSwapPayouts.js, autoReceivedDays).
//
// When money moves is set by the order process, not by this file. The new process is prepared
// in ext/launch-basics/default-purchase/ and is NOT live. Its "P3D" must stay the same as
// afterDeliveryDays (a test checks it), and so must configCapeSwapGuarantee.js reportDays.
//
// (The file ends with "module.exports" on purpose: the server reads it too.)
const configPayoutAfterDelivery = {
  // Brandon's two numbers (December 13, 2026): 3 days for both, counted from delivery.
  afterDeliveryDays: 3,

  // The server's environment setting that names the first order process version with the
  // "carrier delivered" step, for example LAUNCH_PAYOUT_FROM_PROCESS_VERSION=3. Each Sharetribe
  // environment numbers its versions itself (Dev, Test and Live), so this is set per Render
  // service after the process is pushed. Orders on older versions keep today's rules and
  // texts. Build 5 counts as off until this is set.
  fromVersionSetting: 'LAUNCH_PAYOUT_FROM_PROCESS_VERSION',

  // The carriers whose tracking the server can follow, with Shippo's name for each.
  // "other" is accepted on the form, but can't be followed: those orders use the 14-day timer.
  carriers: {
    usps: 'usps',
    ups: 'ups',
    fedex: 'fedex',
    dhl: 'dhl_express',
  },

  // How often the server asks Shippo about orders on their way (minutes)
  checkEveryMinutes: 60,
  // The first look after the server starts (minutes)
  firstCheckAfterMinutes: 2,
  // Orders read in one look, at most (100 a page)
  maxPages: 20,
};

module.exports = configPayoutAfterDelivery;
