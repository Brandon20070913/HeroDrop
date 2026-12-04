// HeroDrop display currency: every setting of the currency picker is in this one file.
//
// The picker only changes how prices LOOK on listing cards, the browse page, the item page
// and seller pages. HeroDrop's real currency stays US dollars: checkout, payments, orders and
// the prices saved in Sharetribe are never changed by anything in this file.
//
// After changing a value, save the file. On your own computer the page updates by itself.
// The online site needs a new deploy.
//
// (The file ends with "module.exports" on purpose: that is the form the server can read.
// Keep it a plain list of settings.)
const displayCurrency = {
  // true shows the currency button in the header. false hides the button and the pop-up,
  // and every price shows in US dollars again.
  on: true,

  // the currency of the real prices. Do not change this: it must be the marketplace's own
  // currency, and the exchange rates are fetched against it.
  baseCurrency: 'USD',

  // these come first in the pop-up, in this order. Every code here must also be in the
  // "currencies" list below.
  pinned: ['USD', 'CAD', 'GBP', 'EUR', 'AUD', 'MXN'],

  // every currency a visitor can pick. The pop-up shows the pinned ones first and the rest
  // from A to Z by name, so the order of this list does not matter.
  //   code: the 3-letter currency code. The exchange rate source must know it, otherwise
  //         the currency is left out of the pop-up by itself.
  //   name: the name shown in the pop-up. Reword it freely.
  //   flag: the 2-letter name of a flag picture in public/static/flags/ (for example 'us'
  //         is public/static/flags/us.svg). To add a currency, add its flag picture there too.
  // To remove a currency, delete its line.
  currencies: [
    { code: 'USD', name: 'US Dollar', flag: 'us' },
    { code: 'CAD', name: 'Canadian Dollar', flag: 'ca' },
    { code: 'GBP', name: 'Pound Sterling', flag: 'gb' },
    { code: 'EUR', name: 'Euro', flag: 'eu' },
    { code: 'AUD', name: 'Australian Dollar', flag: 'au' },
    { code: 'MXN', name: 'Mexican Peso', flag: 'mx' },
    { code: 'ARS', name: 'Argentine Peso', flag: 'ar' },
    { code: 'BRL', name: 'Brazilian Real', flag: 'br' },
    { code: 'CLP', name: 'Chilean Peso', flag: 'cl' },
    { code: 'CNY', name: 'Chinese Yuan', flag: 'cn' },
    { code: 'COP', name: 'Colombian Peso', flag: 'co' },
    { code: 'CZK', name: 'Czech Koruna', flag: 'cz' },
    { code: 'DKK', name: 'Danish Krone', flag: 'dk' },
    { code: 'EGP', name: 'Egyptian Pound', flag: 'eg' },
    { code: 'HKD', name: 'Hong Kong Dollar', flag: 'hk' },
    { code: 'HUF', name: 'Hungarian Forint', flag: 'hu' },
    { code: 'ISK', name: 'Icelandic Krona', flag: 'is' },
    { code: 'INR', name: 'Indian Rupee', flag: 'in' },
    { code: 'IDR', name: 'Indonesian Rupiah', flag: 'id' },
    { code: 'ILS', name: 'Israeli New Shekel', flag: 'il' },
    { code: 'JPY', name: 'Japanese Yen', flag: 'jp' },
    { code: 'MYR', name: 'Malaysian Ringgit', flag: 'my' },
    { code: 'TWD', name: 'New Taiwan Dollar', flag: 'tw' },
    { code: 'NZD', name: 'New Zealand Dollar', flag: 'nz' },
    { code: 'NGN', name: 'Nigerian Naira', flag: 'ng' },
    { code: 'NOK', name: 'Norwegian Krone', flag: 'no' },
    { code: 'PEN', name: 'Peruvian Sol', flag: 'pe' },
    { code: 'PHP', name: 'Philippine Peso', flag: 'ph' },
    { code: 'PLN', name: 'Polish Zloty', flag: 'pl' },
    { code: 'QAR', name: 'Qatari Riyal', flag: 'qa' },
    { code: 'RON', name: 'Romanian Leu', flag: 'ro' },
    { code: 'SAR', name: 'Saudi Riyal', flag: 'sa' },
    { code: 'SGD', name: 'Singapore Dollar', flag: 'sg' },
    { code: 'ZAR', name: 'South African Rand', flag: 'za' },
    { code: 'KRW', name: 'South Korean Won', flag: 'kr' },
    { code: 'SEK', name: 'Swedish Krona', flag: 'se' },
    { code: 'CHF', name: 'Swiss Franc', flag: 'ch' },
    { code: 'THB', name: 'Thai Baht', flag: 'th' },
    { code: 'TRY', name: 'Turkish Lira', flag: 'tr' },
    { code: 'UAH', name: 'Ukrainian Hryvnia', flag: 'ua' },
    { code: 'AED', name: 'United Arab Emirates Dirham', flag: 'ae' },
    { code: 'VND', name: 'Vietnamese Dong', flag: 'vn' },
  ],

  // where the exchange rates come from. Only the server asks this address, about once a day.
  // Frankfurter (frankfurter.dev) is free and needs no key. The address must answer with rates
  // against the base currency above.
  // Never put a key or password in this file: the website's pages can read everything in it.
  ratesUrl: 'https://api.frankfurter.dev/v2/rates?base=USD',

  // how long the server keeps one set of rates before it asks for new ones, in hours.
  ratesFreshForHours: 24,

  // if asking for new rates fails, the server keeps using the last good set for this many
  // hours (counted from when that set was fetched). After that, prices show in US dollars only.
  ratesUsableForHours: 72,

  // the name under which a visitor's choice is remembered in their own browser.
  storageKey: 'heroDropDisplayCurrency',
};

module.exports = displayCurrency;
