// CapeSwap shipping: the rate table for the Shipping price helper (AI feature 10) and the
// shipping rules the packing steps (feature 11) and "Shipping and returns at a glance"
// (feature 14) follow. Every number is in this file, so you can change them without code.
//
// These are rough estimates for the seller, never a carrier's exact price. The site always
// labels the result "Estimate". Check them against your carrier's prices now and then.
//
// After changing a value, save the file. On your own computer the page updates by itself.
// The online site needs a new deploy.
//
// (The file ends with "module.exports" on purpose: that is the form the server can read.
// Keep it a plain list of settings.)
const configCapeSwapShipping = {
  // The box sizes the helper can suggest. "inches" is shown to the seller as a guide. The two
  // flat boxes (Brandon, 2026-12-15) keep a LEGO set or a boxed figure lying flat, so a flat
  // item isn't put in a tall box.
  boxes: [
    { id: 'mailer', label: 'Comic or card mailer', inches: '12 x 9 x 2' },
    { id: 'small', label: 'Small box', inches: '9 x 6 x 4' },
    { id: 'flatFigure', label: 'Flat boxed figure box', inches: '14 x 10 x 4' },
    { id: 'medium', label: 'Medium box', inches: '12 x 10 x 8' },
    { id: 'flatLego', label: 'Flat LEGO set box', inches: '20 x 16 x 6' },
    { id: 'large', label: 'Large box', inches: '18 x 14 x 12' },
    { id: 'xl', label: 'Extra-large box', inches: '24 x 18 x 18' },
  ],

  // US dollars for each box: the price up to 1 pound, plus this much for each pound over that.
  // (The flat boxes are priced like the Medium and the Large box.) While CapeSwap labels are on
  // and the seller has a Ship from address, the helper shows a CapeSwap label price instead.
  rates: {
    mailer: { firstPound: 6, eachExtraPound: 1 },
    small: { firstPound: 9, eachExtraPound: 1.5 },
    flatFigure: { firstPound: 14, eachExtraPound: 2 },
    medium: { firstPound: 14, eachExtraPound: 2 },
    flatLego: { firstPound: 22, eachExtraPound: 2.5 },
    large: { firstPound: 22, eachExtraPound: 2.5 },
    xl: { firstPound: 35, eachExtraPound: 3 },
  },

  // The heaviest weight, in pounds, the helper will price.
  maxWeightPounds: 70,

  // Over this item price (US dollars), CapeSwap's rules require signature confirmation and
  // insurance. The helper reminds the seller and adds both to the estimate.
  signatureAndInsuranceOverUSD: 500,
  signatureFeeUSD: 3.5,
  insurancePer100USD: 1,

  // How fast a seller ships when they never said (in business days). Their own answer from
  // "Set up your shop" wins.
  defaultShipDays: 3,

  // "Arrives about Dec 15 to 18" on the listing and at checkout: the business days a parcel
  // takes inside the United States, counted from the ship-by date. Always shown as an
  // estimate, and never for addresses outside the United States.
  domesticTransitDays: { min: 2, max: 5 },

  // "Time to ship" on the seller's order page: the carriers' own pages for buying a label.
  // CapeSwap doesn't sell labels yet; the seller buys one on the carrier's site.
  labelPages: [
    { id: 'usps', name: 'USPS', url: 'https://cns.usps.com/' },
    { id: 'ups', name: 'UPS', url: 'https://www.ups.com/ship' },
    {
      id: 'fedex',
      name: 'FedEx',
      url: 'https://www.fedex.com/en-us/shipping/create-shipping-label.html',
    },
  ],

  // Shipping presets on the shipping step (fix #38): one tap puts the amount in "Shipping fee",
  // and the seller can still change it. Amounts are US dollars; change them here. The names
  // shown are in src/translations/en.json under "HeroDrop.shippingPresets.<id>", so a new id
  // also needs a name there.
  presets: [
    { id: 'comicCard', usd: 5 },
    { id: 'smallFigure', usd: 8 },
    { id: 'boxedFigure', usd: 12 },
    { id: 'statue', usd: 25 },
    { id: 'largeStatue', usd: 45 },
  ],
};

module.exports = configCapeSwapShipping;
