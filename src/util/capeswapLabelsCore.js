/**
 * CapeSwap labels: the rules the server and the website share. Plain CommonJS, so the server
 * can read it too.
 *
 * Build 2, "Ship from": the seller's private return address for labels. It is kept in the
 * seller's account, privateData.capeswapShipFrom, which only the seller and this site's server
 * can read; buyers don't see it on the site, but labels print it as the sender (return)
 * address, and UPS labels also print the phone. Inside the United States only:
 *   { name, street1, street2, city, state, zip, phone, checkedAt }
 * The phone is required since Dec 15, 2026: USPS refuses a label whose sender has no phone and
 * email (labels send the seller's account email with it). An address saved before then can
 * still have no phone; shipFromOf reads it with phone '', and labels ask for one first.
 *
 * Build 3, the label: saved on the order's metadata (only this site's server can write it),
 * metadata.capeswapLabel:
 *   { labelId, carrier: 'usps'|'ups', service, trackingNumber, costCents, currency,
 *     boughtAt, test, extras, account }
 * account (Build 6) is the id of the seller's hidden label account it was bought in.
 * extras (Build 4, item price over $500) is null, or
 *   { signature: 'STANDARD', insuredCents, signatureCents, insuranceCents }
 * : the signature asked for, the amount insured (the full item price) and what the signature
 * and the insurance each added to costCents.
 * The label file itself is never saved: the server fetches it fresh for the seller (or an
 * admin) each time. Nothing here ever starts an order step or moves money.
 */
var configLabels = require('../config/configCapeSwapLabels');
var configShipping = require('../config/configCapeSwapShipping');

// The seller's ship-from address, in their account's private data
var SHIP_FROM_KEY = 'capeswapShipFrom';

// The 50 states, the District of Columbia and Puerto Rico (USPS codes), the same places as
// "Ships from" (src/util/capeswapShipsFrom.js)
var US_STATE_CODES = [
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN',
  'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH',
  'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'PR', 'RI', 'SC', 'SD', 'TN', 'TX',
  'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
]; // prettier-ignore

// The longest text each field takes
var LIMITS = { name: 50, street1: 100, street2: 100, city: 50 };

var ZIP_PATTERN = /^\d{5}(-\d{4})?$/;

/**
 * Text a person typed, with the spaces tidied, or '' when it isn't text.
 */
function cleanText(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

/**
 * A US phone number as 10 digits, '' when none was typed, or null when it isn't one.
 * (The "Ship from" rule below requires one: '' isn't fine there.)
 */
function cleanPhone(value) {
  var text = cleanText(value);
  if (!text) {
    return '';
  }
  var digits = text.replace(/[^\d]/g, '');
  if (digits.length === 11 && digits.charAt(0) === '1') {
    digits = digits.slice(1);
  }
  return digits.length === 10 ? digits : null;
}

// Each field's own rule: value (already tidied) -> true when it is fine
var FIELD_RULES = {
  name: function(v) {
    return v.length >= 2 && v.length <= LIMITS.name;
  },
  street1: function(v) {
    return v.length >= 3 && v.length <= LIMITS.street1;
  },
  street2: function(v) {
    return v.length <= LIMITS.street2;
  },
  city: function(v) {
    return v.length >= 2 && v.length <= LIMITS.city;
  },
  state: function(v) {
    return US_STATE_CODES.indexOf(v.toUpperCase()) >= 0;
  },
  zip: function(v) {
    return ZIP_PATTERN.test(v);
  },
  phone: function(v) {
    var phone = cleanPhone(v);
    return phone !== null && phone !== '';
  },
};
var SHIP_FROM_FIELDS = ['name', 'street1', 'street2', 'city', 'state', 'zip', 'phone'];

/**
 * Is one field of the "Ship from" form fine? (The form shows a message under it if not.)
 *
 * @param {string} field e.g. 'zip'
 * @param {*} value as typed
 * @returns {boolean}
 */
function isShipFromFieldOk(field, value) {
  var rule = FIELD_RULES[field];
  return !!rule && rule(cleanText(value));
}

/**
 * Checks the "Ship from" form. Only the shape: whether the address is real is the label
 * company's check, on the server.
 *
 * @param {Object} values { name, street1, street2, city, state, zip, phone }
 * @param {Object?} options { phoneOptional: true to accept an address with no phone (only for
 *   reading one saved before the phone was required) }
 * @returns {{ ok: true, address: Object }|{ ok: false, field: string }} field: the first field
 *   that is missing or wrong
 */
function checkShipFrom(values, options) {
  var v = values || {};
  var phoneOptional = !!(options && options.phoneOptional);
  for (var i = 0; i < SHIP_FROM_FIELDS.length; i += 1) {
    var field = SHIP_FROM_FIELDS[i];
    if (phoneOptional && field === 'phone' && cleanPhone(v.phone) === '') {
      continue;
    }
    if (!isShipFromFieldOk(field, v[field])) {
      return { ok: false, field: field };
    }
  }
  return {
    ok: true,
    address: {
      name: cleanText(v.name),
      street1: cleanText(v.street1),
      street2: cleanText(v.street2),
      city: cleanText(v.city),
      state: cleanText(v.state).toUpperCase(),
      zip: cleanText(v.zip),
      phone: cleanPhone(v.phone),
    },
  };
}

/**
 * The seller's saved ship-from address, or null when there is none (or it is unusable). One
 * saved before the phone was required comes back with phone '' (see hasShipFromPhone).
 *
 * @param {Object?} privateData the seller's account private data
 * @returns {Object|null}
 */
function shipFromOf(privateData) {
  var saved = privateData && privateData[SHIP_FROM_KEY];
  if (!saved || typeof saved !== 'object') {
    return null;
  }
  var checked = checkShipFrom(saved, { phoneOptional: true });
  return checked.ok
    ? Object.assign({}, checked.address, {
        checkedAt: typeof saved.checkedAt === 'string' ? saved.checkedAt : null,
      })
    : null;
}

/**
 * Can labels use this saved address? They need its phone (USPS refuses a sender with none).
 *
 * @param {Object?} shipFrom from shipFromOf
 * @returns {boolean}
 */
function hasShipFromPhone(shipFrom) {
  return !!(shipFrom && typeof shipFrom.phone === 'string' && shipFrom.phone);
}

// ---------------------------------------------------------------------------------------
// Build 3: the label on the order

var LABEL_KEY = 'capeswapLabel';
// The order is paid and the seller hasn't marked it shipped yet (its last step)
var PAID_TRANSITION = 'transition/confirm-payment';
// (CapeSwap offers, Build 6: the payment of an accepted offer is a paid step too; Build 6B:
// so is the same payment made with the buyer's saved card)
// (Klarna at checkout, CHECKOUT_KLARNA: a Klarna payment is a paid step too, whether the
// buyer came back from Klarna or CapeSwap's server finished the order)
var PAID_TRANSITIONS = [
  PAID_TRANSITION,
  'transition/confirm-offer-payment',
  'transition/autopay-offer',
  'transition/confirm-klarna-payment',
  'transition/operator-confirm-klarna-payment',
];
var LABEL_CARRIERS = Object.keys(configLabels.carriers);

/**
 * The label saved on an order, or null.
 *
 * @param {Object?} metadata the order's metadata
 * @returns {Object|null}
 */
function labelOf(metadata) {
  var saved = metadata && metadata[LABEL_KEY];
  if (!saved || typeof saved !== 'object') {
    return null;
  }
  if (
    typeof saved.labelId !== 'string' ||
    LABEL_CARRIERS.indexOf(saved.carrier) < 0 ||
    typeof saved.trackingNumber !== 'string' ||
    !saved.trackingNumber
  ) {
    return null;
  }
  return {
    labelId: saved.labelId,
    carrier: saved.carrier,
    service: typeof saved.service === 'string' ? saved.service : '',
    trackingNumber: saved.trackingNumber,
    costCents: Number.isInteger(saved.costCents) ? saved.costCents : null,
    currency: typeof saved.currency === 'string' ? saved.currency : 'USD',
    boughtAt: typeof saved.boughtAt === 'string' ? saved.boughtAt : null,
    test: saved.test === true,
    extras: extrasOf(saved.extras),
    // Build 6: the seller's label account it was bought in (null: CapeSwap's own)
    account:
      typeof saved.account === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(saved.account)
        ? saved.account
        : null,
  };
}

// ---------------------------------------------------------------------------------------
// Build 5: tracking

// The order's metadata key with the label's latest tracking (only this site's server writes it):
//   { status, statusDate, deliveredAt, updatedAt, testNumber }
// status is one of TRACKING_STATUSES. deliveredAt is the first time it showed as delivered.
// testNumber is set only by the admin's test tracking (the label company's test numbers).
// Saving it never starts an order step or a payout.
var TRACKING_KEY = 'capeswapLabelTracking';
var TRACKING_STATUSES = ['PRE_TRANSIT', 'TRANSIT', 'DELIVERED', 'RETURNED', 'FAILURE', 'UNKNOWN'];
var TEST_NUMBER_PATTERN = /^SHIPPO_(PRE_TRANSIT|TRANSIT|DELIVERED|RETURNED|FAILURE|UNKNOWN)$/;

var isoOrNull = function(value) {
  return typeof value === 'string' && !isNaN(Date.parse(value)) ? value : null;
};

/**
 * The label's saved tracking, or null.
 *
 * @param {Object?} metadata the order's metadata
 * @returns {{ status: string, statusDate: string|null, deliveredAt: string|null,
 *   updatedAt: string|null, testNumber: string|null }|null}
 */
function labelTrackingOf(metadata) {
  var saved = metadata && metadata[TRACKING_KEY];
  if (!saved || typeof saved !== 'object' || TRACKING_STATUSES.indexOf(saved.status) < 0) {
    return null;
  }
  return {
    status: saved.status,
    statusDate: isoOrNull(saved.statusDate),
    deliveredAt: isoOrNull(saved.deliveredAt),
    updatedAt: isoOrNull(saved.updatedAt),
    testNumber:
      typeof saved.testNumber === 'string' && TEST_NUMBER_PATTERN.test(saved.testNumber)
        ? saved.testNumber
        : null,
  };
}

// ---------------------------------------------------------------------------------------
// Seller pays (December 16, 2026): a cancelled label

// The order's metadata key for a label that was cancelled (only this site's server writes it):
//   { refundId, status, askedAt, checkedAt, by }
// The seller cancels a label they didn't use, or the server does it when the order is cancelled
// before it was marked shipped (by: 'seller' or 'auto'). status is the label company's:
// QUEUED or PENDING (asked, the carrier hasn't decided yet), SUCCESS (refunded) or ERROR (turned
// down: the carrier found the label was used). A cancelled label can't be used to mail anything.
var REFUND_KEY = 'capeswapLabelRefund';
var REFUND_STATUSES = ['QUEUED', 'PENDING', 'SUCCESS', 'ERROR'];

/**
 * The order's cancelled label, or null when it wasn't cancelled.
 *
 * @param {Object?} metadata the order's metadata
 * @returns {{ refundId: string|null, status: string, askedAt: string|null,
 *   checkedAt: string|null, by: 'seller'|'auto' }|null}
 */
function refundOf(metadata) {
  var saved = metadata && metadata[REFUND_KEY];
  if (!saved || typeof saved !== 'object' || REFUND_STATUSES.indexOf(saved.status) < 0) {
    return null;
  }
  return {
    refundId:
      typeof saved.refundId === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(saved.refundId)
        ? saved.refundId
        : null,
    status: saved.status,
    askedAt: isoOrNull(saved.askedAt),
    checkedAt: isoOrNull(saved.checkedAt),
    by: saved.by === 'auto' ? 'auto' : 'seller',
  };
}

/**
 * The label the order is mailed with: its CapeSwap label, unless that label was cancelled (a
 * cancel the carrier turned down means the label was used, so it still counts).
 *
 * @param {Object?} metadata the order's metadata
 * @returns {Object|null} like labelOf
 */
function usableLabelOf(metadata) {
  var refund = refundOf(metadata);
  return refund && refund.status !== 'ERROR' ? null : labelOf(metadata);
}

// Seller pays: what the carrier charged after the label was bought (an "adjustment", for
// example when the box was bigger or heavier than typed). The label company's bill shows it;
// CapeSwap types it in on the admin page. The seller owes it (Brandon, December 16, 2026).
// The order's metadata key (only this site's server writes it): [{ id, cents, note, at }]. The
// note is for CapeSwap only.
var EXTRA_KEY = 'capeswapLabelExtraCharges';
// The most one extra charge can be, in US cents: a guard against a typing mistake
var EXTRA_MAX_CENTS = 100000;
var EXTRA_MAX_COUNT = 20;
var EXTRA_NOTE_MAX = 200;

/**
 * The order's extra carrier charges (wrong entries left out).
 *
 * @param {Object?} metadata the order's metadata
 * @returns {Array<{ id: string, cents: number, note: string, at: string|null }>}
 */
function extraChargesOf(metadata) {
  var saved = metadata && metadata[EXTRA_KEY];
  if (!Array.isArray(saved)) {
    return [];
  }
  return saved
    .filter(function(e) {
      return (
        !!e &&
        typeof e.id === 'string' &&
        /^[a-z0-9]{6,32}$/.test(e.id) &&
        Number.isInteger(e.cents) &&
        e.cents > 0 &&
        e.cents <= EXTRA_MAX_CENTS
      );
    })
    .slice(0, EXTRA_MAX_COUNT)
    .map(function(e) {
      return {
        id: e.id,
        cents: e.cents,
        note: typeof e.note === 'string' ? e.note.slice(0, EXTRA_NOTE_MAX) : '',
        at: isoOrNull(e.at),
      };
    });
}

/**
 * All the order's extra carrier charges, in US cents.
 */
function extraCentsOf(metadata) {
  return extraChargesOf(metadata).reduce(function(sum, e) {
    return sum + e.cents;
  }, 0);
}

// ---------------------------------------------------------------------------------------
// Build 4: signature and insurance (item price over $500)

var centsOrNull = function(value) {
  return Number.isInteger(value) && value >= 0 ? value : null;
};

/**
 * A label's signature and insurance, or null.
 */
function extrasOf(saved) {
  if (!saved || typeof saved !== 'object' || typeof saved.signature !== 'string') {
    return null;
  }
  return {
    signature: saved.signature,
    insuredCents: centsOrNull(saved.insuredCents),
    signatureCents: centsOrNull(saved.signatureCents),
    insuranceCents: centsOrNull(saved.insuranceCents),
  };
}

/**
 * Does an order with this item price need signature confirmation and insurance for the full
 * price? Over $500 (configCapeSwapShipping.signatureAndInsuranceOverUSD), the same rule the
 * shipping helper and the listing page use.
 *
 * @param {number} itemPriceCents the item price, before discounts, without shipping
 * @returns {boolean}
 */
function needsSignatureAndInsurance(itemPriceCents) {
  var limit = configShipping.signatureAndInsuranceOverUSD;
  return (
    typeof itemPriceCents === 'number' && typeof limit === 'number' && itemPriceCents > limit * 100
  );
}

/**
 * Is the item worth more than the label company's insurance can cover? Then CapeSwap labels
 * don't offer a label for it (it couldn't be insured for the full price).
 *
 * @param {number} itemPriceCents
 * @returns {boolean}
 */
function isTooValuableToInsure(itemPriceCents) {
  return (
    needsSignatureAndInsurance(itemPriceCents) &&
    itemPriceCents > configLabels.insuranceMaxUSD * 100
  );
}

/**
 * Can this order still get a label? Paid, shipped (not local pickup), not marked shipped yet,
 * and going to a US address.
 *
 * @param {Object?} attributes the order's attributes
 * @returns {null|'not-shipping'|'not-open'|'not-us'} null when it can
 */
function labelOrderProblem(attributes) {
  var a = attributes || {};
  var protectedData = a.protectedData || {};
  if (protectedData.deliveryMethod !== 'shipping') {
    return 'not-shipping';
  }
  if (PAID_TRANSITIONS.indexOf(a.lastTransition) === -1) {
    return 'not-open';
  }
  var address = (protectedData.shippingDetails && protectedData.shippingDetails.address) || {};
  var country = typeof address.country === 'string' ? address.country.trim().toUpperCase() : '';
  if (country !== 'US') {
    return 'not-us';
  }
  return null;
}

// The box: the field name -> the largest number it takes
var PARCEL_FIELDS = [
  { name: 'lengthIn', max: configLabels.maxSideInches },
  { name: 'widthIn', max: configLabels.maxSideInches },
  { name: 'heightIn', max: configLabels.maxSideInches },
  { name: 'weightLb', max: configLabels.maxWeightPounds },
];

// "12.5" -> 12.5 (one decimal), anything else -> null
function numberOf(value) {
  if (value == null || ('' + value).trim() === '') {
    return null;
  }
  var n = Number(('' + value).trim().replace(',', '.'));
  return isFinite(n) ? Math.round(n * 10) / 10 : null;
}

/**
 * Is one box field fine? A number from 0.1 to its largest.
 */
function isParcelFieldOk(field, value) {
  var spec = null;
  for (var i = 0; i < PARCEL_FIELDS.length; i += 1) {
    if (PARCEL_FIELDS[i].name === field) {
      spec = PARCEL_FIELDS[i];
    }
  }
  var n = numberOf(value);
  return !!spec && n !== null && n >= 0.1 && n <= spec.max;
}

/**
 * Checks the box the seller typed.
 *
 * @param {Object} values { lengthIn, widthIn, heightIn, weightLb }
 * @returns {{ ok: true, parcel: Object }|{ ok: false, field: string }}
 */
function checkParcel(values) {
  var v = values || {};
  var parcel = {};
  for (var i = 0; i < PARCEL_FIELDS.length; i += 1) {
    var name = PARCEL_FIELDS[i].name;
    if (!isParcelFieldOk(name, v[name])) {
      return { ok: false, field: name };
    }
    parcel[name] = numberOf(v[name]);
  }
  return { ok: true, parcel: parcel };
}

// "12 x 9 x 2" -> [12, 9, 2]
function insidesOf(text) {
  var parts = ('' + (text || '')).split('x').map(function(p) {
    return numberOf(p);
  });
  return parts.length === 3 &&
    parts.every(function(n) {
      return n !== null && n > 0;
    })
    ? parts
    : null;
}

// The box and weight the seller used in the Shipping price helper for this listing ("Use this
// price"), saved in the listing's public data with the Delivery step
var HELPER_BOX_KEY = 'capeswapHelperBox';

/**
 * The listing's box from the Shipping price helper, checked, or null.
 *
 * @param {Object?} listingPublicData
 * @returns {Object|null} { lengthIn, widthIn, heightIn, weightLb } numbers
 */
function helperBoxOf(listingPublicData) {
  var saved = listingPublicData && listingPublicData[HELPER_BOX_KEY];
  var checked = saved ? checkParcel(saved) : null;
  return checked && checked.ok ? checked.parcel : null;
}

/**
 * Are two boxes the same size and weight?
 */
function sameParcel(a, b) {
  return (
    !!a &&
    !!b &&
    PARCEL_FIELDS.every(function(f) {
      var x = numberOf(a[f.name]);
      return x !== null && x === numberOf(b[f.name]);
    })
  );
}

/**
 * The box to start with: the listing's box size and weight (Delivery Heads-Up), or else the
 * box and weight from the Shipping price helper for this listing (both used without asking),
 * or else the seller's last box and weight from the helper (only to fill in the form), or else
 * empty fields. The seller can change every number.
 *
 * @param {Object?} listingPublicData
 * @param {Object?} sellerPrivateData
 * @returns {{ lengthIn: string, widthIn: string, heightIn: string, weightLb: string,
 *   from: 'listing'|'helper'|'lastBox'|null }}
 */
function startingParcel(listingPublicData, sellerPrivateData) {
  var p = listingPublicData || {};
  var fromListing = {
    lengthIn: p.boxLengthIn,
    widthIn: p.boxWidthIn,
    heightIn: p.boxHeightIn,
    weightLb: p.boxWeightLb,
  };
  if (checkParcel(fromListing).ok) {
    return {
      lengthIn: '' + numberOf(p.boxLengthIn),
      widthIn: '' + numberOf(p.boxWidthIn),
      heightIn: '' + numberOf(p.boxHeightIn),
      weightLb: '' + numberOf(p.boxWeightLb),
      from: 'listing',
    };
  }
  var helper = helperBoxOf(p);
  if (helper) {
    return {
      lengthIn: '' + helper.lengthIn,
      widthIn: '' + helper.widthIn,
      heightIn: '' + helper.heightIn,
      weightLb: '' + helper.weightLb,
      from: 'helper',
    };
  }
  var last = sellerPrivateData && sellerPrivateData.capeswapShipping;
  var boxes = configShipping.boxes || [];
  var box = null;
  for (var i = 0; i < boxes.length; i += 1) {
    if (last && boxes[i].id === last.box) {
      box = boxes[i];
    }
  }
  var sides = box ? insidesOf(box.inches) : null;
  // The seller's own box size from the Shipping price helper
  if (last && last.box === 'custom') {
    var own = [numberOf(last.lengthIn), numberOf(last.widthIn), numberOf(last.heightIn)];
    sides = own.every(function(n) {
      return n !== null && n > 0;
    })
      ? own
      : null;
  }
  var weight = last ? numberOf(last.weightPounds) : null;
  if (sides && weight !== null && weight > 0) {
    return {
      lengthIn: '' + sides[0],
      widthIn: '' + sides[1],
      heightIn: '' + sides[2],
      weightLb: '' + weight,
      from: 'lastBox',
    };
  }
  return { lengthIn: '', widthIn: '', heightIn: '', weightLb: '', from: null };
}

/**
 * Does the listing have its own box size and weight (Delivery Heads-Up)?
 *
 * @param {Object?} listingPublicData
 * @returns {boolean}
 */
function listingHasBox(listingPublicData) {
  return startingParcel(listingPublicData, null).from === 'listing';
}

/**
 * The listing's public data for a box (the same keys and numbers as the sell form's
 * "Shipping box size and weight").
 *
 * @param {Object} parcel from checkParcel
 * @returns {{ boxLengthIn: number, boxWidthIn: number, boxHeightIn: number, boxWeightLb: number }}
 */
function listingBoxData(parcel) {
  return {
    boxLengthIn: parcel.lengthIn,
    boxWidthIn: parcel.widthIn,
    boxHeightIn: parcel.heightIn,
    boxWeightLb: parcel.weightLb,
  };
}

// ---------------------------------------------------------------------------------------
// Build 3: "Our pick" and what the buyer paid for shipping

var SHIPPING_LINE_CODE = 'line-item/shipping-fee';

/**
 * What the buyer paid for shipping on this order, in cents: its shipping lines (none means $0),
 * or null when the order's lines can't be read.
 *
 * @param {Array?} lineItems the order's line items
 * @returns {number|null}
 */
function buyerPaidShippingCents(lineItems) {
  if (!Array.isArray(lineItems)) {
    return null;
  }
  var total = 0;
  for (var i = 0; i < lineItems.length; i += 1) {
    var line = lineItems[i];
    var forBuyer =
      !line || !Array.isArray(line.includeFor) || line.includeFor.indexOf('customer') >= 0;
    if (line && !line.reversal && line.code === SHIPPING_LINE_CODE && forBuyer) {
      var amount = line.lineTotal && line.lineTotal.amount;
      var currency = line.lineTotal && line.lineTotal.currency;
      if (!Number.isFinite(amount) || (currency && currency !== 'USD')) {
        return null;
      }
      total += amount;
    }
  }
  return total;
}

/**
 * "Our pick": the cheapest of the prices shown (they all fit the label rules already); when
 * two cost the same, the one with fewer days (a price with no days counts as the slowest), then
 * the first. Services in configCapeSwapLabels.pickSkipsServices are never picked.
 *
 * @param {Array} rates [{ rateId, amountCents, days, serviceToken }]
 * @returns {Object|null} the rate
 */
function pickRate(rates) {
  var skip = configLabels.pickSkipsServices || [];
  var best = null;
  var list = Array.isArray(rates) ? rates : [];
  for (var i = 0; i < list.length; i += 1) {
    var rate = list[i];
    var usable =
      rate &&
      typeof rate.rateId === 'string' &&
      Number.isInteger(rate.amountCents) &&
      skip.indexOf(rate.serviceToken) < 0;
    if (usable) {
      var days = Number.isInteger(rate.days) ? rate.days : Infinity;
      var bestDays = best && Number.isInteger(best.days) ? best.days : Infinity;
      if (
        !best ||
        rate.amountCents < best.amountCents ||
        (rate.amountCents === best.amountCents && days < bestDays)
      ) {
        best = rate;
      }
    }
  }
  return best;
}

/**
 * The label price against what the buyer paid for shipping.
 *
 * @param {number|null} buyerPaidCents
 * @param {number} labelCents
 * @returns {{ kind: 'less'|'same'|'more', cents: number }|null} cents: the difference (never
 *   below 0); null when what the buyer paid isn't known
 */
function compareToBuyerPaid(buyerPaidCents, labelCents) {
  if (!Number.isInteger(buyerPaidCents) || !Number.isInteger(labelCents)) {
    return null;
  }
  var difference = labelCents - buyerPaidCents;
  return {
    kind: difference > 0 ? 'more' : difference < 0 ? 'less' : 'same',
    cents: Math.abs(difference),
  };
}

// ---------------------------------------------------------------------------------------
// Shipping price helper: a CapeSwap label price on the listing's Delivery step

// Saved in the listing's private data, so the same box isn't priced twice
var ESTIMATE_KEY = 'capeswapShippingEstimate';

/**
 * Where the helper prices a box to: the far side of the lower 48 states from the seller.
 *
 * @param {string} zip the seller's Ship from ZIP
 * @returns {'maine'|'washington'}
 */
function estimatePlaceFor(zip) {
  var starts = (configLabels.estimateTo && configLabels.estimateTo.westZipStarts) || [];
  var first = ('' + (zip || '')).trim().charAt(0);
  return starts.indexOf(first) >= 0 ? 'maine' : 'washington';
}

/**
 * What a price depends on, as one string: the box, the weight, signature and insurance (and
 * for how much), and the seller's ZIP. A saved price is used again only for the same string.
 *
 * @param {Object} params
 * @param {Object} params.parcel { lengthIn, widthIn, heightIn, weightLb } (numbers or text)
 * @param {number?} params.insuredCents the item price when it needs signature and insurance
 * @param {string} params.zip the seller's Ship from ZIP
 * @returns {string|null} null when the box isn't complete
 */
function estimateKeyOf(params) {
  var p = (params && params.parcel) || {};
  var sides = [numberOf(p.lengthIn), numberOf(p.widthIn), numberOf(p.heightIn)];
  var weight = numberOf(p.weightLb);
  var zip = ('' + ((params && params.zip) || '')).trim().slice(0, 5);
  if (
    sides.some(function(n) {
      return n === null;
    }) ||
    weight === null ||
    !zip
  ) {
    return null;
  }
  var insured = params && Number.isInteger(params.insuredCents) ? params.insuredCents : 0;
  return [sides.join('x'), weight, insured, zip].join('|');
}

/**
 * The price saved on the listing for this key, or null.
 *
 * @param {Object?} listingPrivateData
 * @param {string?} key from estimateKeyOf
 * @returns {Object|null} { cents, carrier, service, days, place, extras, key, at }
 */
function savedEstimate(listingPrivateData, key) {
  var saved = listingPrivateData && listingPrivateData[ESTIMATE_KEY];
  return key && saved && saved.key === key && Number.isInteger(saved.cents) ? saved : null;
}

module.exports = {
  SHIP_FROM_KEY: SHIP_FROM_KEY,
  US_STATE_CODES: US_STATE_CODES,
  LIMITS: LIMITS,
  SHIP_FROM_FIELDS: SHIP_FROM_FIELDS,
  checkShipFrom: checkShipFrom,
  isShipFromFieldOk: isShipFromFieldOk,
  cleanPhone: cleanPhone,
  shipFromOf: shipFromOf,
  hasShipFromPhone: hasShipFromPhone,
  LABEL_KEY: LABEL_KEY,
  LABEL_CARRIERS: LABEL_CARRIERS,
  PAID_TRANSITION: PAID_TRANSITION,
  PAID_TRANSITIONS: PAID_TRANSITIONS,
  PARCEL_FIELDS: PARCEL_FIELDS,
  labelOf: labelOf,
  TRACKING_KEY: TRACKING_KEY,
  TRACKING_STATUSES: TRACKING_STATUSES,
  TEST_NUMBER_PATTERN: TEST_NUMBER_PATTERN,
  labelTrackingOf: labelTrackingOf,
  REFUND_KEY: REFUND_KEY,
  REFUND_STATUSES: REFUND_STATUSES,
  refundOf: refundOf,
  usableLabelOf: usableLabelOf,
  EXTRA_KEY: EXTRA_KEY,
  EXTRA_MAX_CENTS: EXTRA_MAX_CENTS,
  EXTRA_MAX_COUNT: EXTRA_MAX_COUNT,
  EXTRA_NOTE_MAX: EXTRA_NOTE_MAX,
  extraChargesOf: extraChargesOf,
  extraCentsOf: extraCentsOf,
  needsSignatureAndInsurance: needsSignatureAndInsurance,
  SIGNATURE_OVER_CENTS: Math.round(configShipping.signatureAndInsuranceOverUSD * 100),
  INSURANCE_MAX_CENTS: Math.round(configLabels.insuranceMaxUSD * 100),
  isTooValuableToInsure: isTooValuableToInsure,
  labelOrderProblem: labelOrderProblem,
  isParcelFieldOk: isParcelFieldOk,
  checkParcel: checkParcel,
  startingParcel: startingParcel,
  listingHasBox: listingHasBox,
  listingBoxData: listingBoxData,
  buyerPaidShippingCents: buyerPaidShippingCents,
  pickRate: pickRate,
  compareToBuyerPaid: compareToBuyerPaid,
  insidesOf: insidesOf,
  HELPER_BOX_KEY: HELPER_BOX_KEY,
  helperBoxOf: helperBoxOf,
  sameParcel: sameParcel,
  ESTIMATE_KEY: ESTIMATE_KEY,
  estimatePlaceFor: estimatePlaceFor,
  estimateKeyOf: estimateKeyOf,
  savedEstimate: savedEstimate,
};
