// HeroDrop grand opening offer: every setting of the offer is in this one file.
// The website and the server both read it, so the price a buyer sees and the price
// the server charges always follow the same numbers.
//
// After changing a value, save the file. On your own computer the page updates by itself.
// The online site needs a new deploy.
//
// The offer's numbers (percent, most per order, last day) are in config/configMoney.js, with
// every other money number. Change them there.
//
// (The file ends with "module.exports" on purpose: that is the form the server can read.
// Keep it a plain list of settings.)
const money = require('./configMoney');

const heroDropPromo = {
  // true switches the offer on. false switches all of it off at once: the code stops working,
  // and the bar, the home page block and the line on item pages are hidden.
  on: true,

  // the code buyers type at checkout. Capital letters do not matter when they type it.
  code: 'GRANDOPENING',

  // percent taken off the item price, the most one order can save (in cents) and the last day
  // ('YYYY-MM-DD'). Read from config/configMoney.js: change them there.
  // An empty or mistyped last day keeps the whole offer off.
  percentOff: money.grandOpeningPercentOff,
  maxDiscountInCents: money.grandOpeningMaxDiscountInCents,
  endDate: money.grandOpeningEndDate,

  // the clock the last day goes by: the offer ends when the last day is over in this
  // time zone. 'America/Los_Angeles' is US Pacific time, the last of the mainland US
  // time zones to finish a day.
  timeZone: 'America/Los_Angeles',
};

module.exports = heroDropPromo;
