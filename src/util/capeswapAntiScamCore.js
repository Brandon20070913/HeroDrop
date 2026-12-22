/**
 * CapeSwap anti-scam layers: the rules, with no Sharetribe or Stripe calls so they can be
 * tested. Shared by the server and the website. The numbers are in src/config/configAntiScam.js.
 *
 *   1. Weights        parseWeightOz, ozFromParcel, withWeightReading, weightsStateOf,
 *                     isWeightMismatch, weightText
 *   2. Numbers        cleanSerial, lockedNumbersOf, lockedSnapshotOf, lockedNumbersStateOf,
 *                     editionText
 *   3. Identifiers    normalizedAddressOf, normalizedPhoneOf, normalizedEmailOf, cleanFingerprint
 *   5. ID check       buyerIdCheckNeeded
 *
 * TODO: Brandon + lawyer review before prod (all six layers are new policy).
 */
const settings = require('../config/configAntiScam');

const W = settings.weight;
const N = settings.lockedNumbers;

const round1 = n => Math.round(n * 10) / 10;
const isNum = n => typeof n === 'number' && Number.isFinite(n);
const textOf = v => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

// ------------------------------------------------------------------ 1. weights

const OZ_PER = { oz: 1, lb: 16, g: 1 / 28.349523125, kg: 35.27396195 };

/**
 * A weight a person typed, in ounces (one decimal), or null. "35", "35 oz", "2.2 lb",
 * "2 lb 3 oz" and "2lbs 3oz" all work; a bare number is ounces.
 *
 * @param {string|number} value
 * @returns {number|null}
 */
const parseWeightOz = value => {
  if (isNum(value)) {
    return value > 0 && value <= W.maxOz ? round1(value) : null;
  }
  const text = textOf(value).toLowerCase();
  if (!text) {
    return null;
  }
  const unitOf = u =>
    /^(lb|lbs|pound|pounds|#)$/.test(u)
      ? 'lb'
      : /^(oz|ozs|ounce|ounces)?$/.test(u)
      ? 'oz'
      : /^(g|gram|grams)$/.test(u)
      ? 'g'
      : /^(kg|kgs|kilo|kilos|kilogram|kilograms)$/.test(u)
      ? 'kg'
      : null;
  const parts = text.match(/(\d+(?:\.\d+)?)\s*([a-z#]*)/g);
  if (!parts || parts.join('').replace(/\s/g, '') !== text.replace(/[\s,]/g, '')) {
    return null;
  }
  let oz = 0;
  for (const part of parts) {
    const [, num, unit] = part.match(/(\d+(?:\.\d+)?)\s*([a-z#]*)/);
    const u = unitOf(unit);
    if (!u) {
      return null;
    }
    oz += Number(num) * OZ_PER[u];
  }
  return oz > 0 && oz <= W.maxOz ? round1(oz) : null;
};

/**
 * The weight of a label company's parcel ({ weight, mass_unit }) in ounces, or null.
 */
const ozFromParcel = parcel => {
  const n = Number(parcel?.weight);
  const unit = `${parcel?.mass_unit || 'lb'}`.toLowerCase();
  return Number.isFinite(n) && n > 0 && OZ_PER[unit] ? round1(n * OZ_PER[unit]) : null;
};

// Where a weight came from, best first: the carrier's own weight (protection suite), then its
// receipt, then what was typed into a label
const OUTBOUND_SOURCES = ['carrier', 'seller-receipt', 'label'];
const RETURN_SOURCES = ['carrier', 'seller-arrival', 'buyer-receipt'];
const SOURCES = { outbound: OUTBOUND_SOURCES, return: RETURN_SOURCES };

/**
 * Is the return's weight too far from the outbound weight? More than BOTH mismatchOz and
 * mismatchPercent apart.
 */
const isWeightMismatch = (outboundOz, returnOz, rule = W) => {
  if (!isNum(outboundOz) || !isNum(returnOz) || outboundOz <= 0) {
    return false;
  }
  const diff = Math.abs(returnOz - outboundOz);
  return diff > rule.mismatchOz && (diff / outboundOz) * 100 > rule.mismatchPercent;
};

const readingsOf = saved =>
  (Array.isArray(saved?.readings) ? saved.readings : []).filter(
    r =>
      r &&
      SOURCES[r.side] &&
      SOURCES[r.side].includes(r.source) &&
      isNum(r.oz) &&
      r.oz > 0 &&
      r.oz <= W.maxOz
  );

const bestOf = (readings, sources) => {
  for (const source of sources) {
    const found = readings.filter(r => r.source === source);
    if (found.length) {
      return found[found.length - 1];
    }
  }
  return null;
};

/**
 * The order's weights: { outboundWeightOz, outboundSource, returnWeightOz, returnSource,
 * weightMismatchFlag, diffOz, diffPercent, readings }. The outbound weight is the drop-off
 * receipt's when the seller typed one, else the CapeSwap label's. Every return weight is
 * compared; the one shown is the one furthest from the outbound weight.
 *
 * @param {Object?} saved the order's metadata[capeswapWeights]
 * @returns {Object}
 */
const weightsStateOf = (saved, rule = W) => {
  const readings = readingsOf(saved);
  const outbound = bestOf(readings.filter(r => r.side === 'outbound'), OUTBOUND_SOURCES);
  const returns = readings.filter(r => r.side === 'return');
  const furthest = outbound
    ? returns.reduce(
        (best, r) =>
          !best || Math.abs(r.oz - outbound.oz) > Math.abs(best.oz - outbound.oz) ? r : best,
        null
      )
    : bestOf(returns, RETURN_SOURCES);
  const shown = furthest || null;
  const flag = !!(outbound && shown && isWeightMismatch(outbound.oz, shown.oz, rule));
  const diffOz = outbound && shown ? round1(shown.oz - outbound.oz) : null;
  return {
    outboundWeightOz: outbound ? outbound.oz : null,
    outboundSource: outbound ? outbound.source : null,
    returnWeightOz: shown ? shown.oz : null,
    returnSource: shown ? shown.source : null,
    weightMismatchFlag: flag,
    diffOz,
    diffPercent:
      outbound && shown ? Math.round((Math.abs(shown.oz - outbound.oz) / outbound.oz) * 100) : null,
    readings,
  };
};

/**
 * The saved weights after one more reading: one reading per side and source (a new one
 * replaces the old), and the worked-out fields beside them so admins and tests can read them.
 *
 * @param {Object?} saved
 * @param {{ side: 'outbound'|'return', source: string, oz: number, at: string, by: string }} reading
 * @returns {Object} the new metadata value
 */
const withWeightReading = (saved, reading, rule = W) => {
  const kept = readingsOf(saved).filter(
    r => !(r.side === reading.side && r.source === reading.source)
  );
  const readings = [...kept, { ...reading, oz: round1(reading.oz) }];
  const state = weightsStateOf({ readings }, rule);
  return {
    readings,
    outboundWeightOz: state.outboundWeightOz,
    returnWeightOz: state.returnWeightOz,
    weightMismatchFlag: state.weightMismatchFlag,
  };
};

/**
 * "2 lb 3 oz" or "9.5 oz".
 */
const weightText = oz => {
  if (!isNum(oz)) {
    return '';
  }
  const lb = Math.floor(oz / 16);
  const rest = round1(oz - lb * 16);
  if (lb === 0) {
    return `${rest} oz`;
  }
  return rest > 0 ? `${lb} lb ${rest} oz` : `${lb} lb`;
};

// ------------------------------------------------------------------ 2. locked numbers

/**
 * A serial number or barcode as the seller typed it: letters, digits, spaces and - / # . only,
 * up to 40 characters. '' for empty, null when it can't be used.
 */
const cleanSerial = value => {
  const text = textOf(value);
  if (!text) {
    return '';
  }
  if (text.length > N.serialMax || !/^[A-Za-z0-9][A-Za-z0-9 \-/#.]*$/.test(text)) {
    return null;
  }
  return text;
};

const certCompanyOf = value => {
  const text = textOf(value).toUpperCase();
  // ("other" says nothing about the company)
  return N.certCompanies.includes(text)
    ? text
    : text && text !== 'OTHER'
    ? text.slice(0, 20)
    : null;
};

/**
 * "142/500", "142" or ''.
 */
const editionText = (number, size) =>
  Number.isFinite(number)
    ? Number.isFinite(size) && size > 0
      ? `${number}/${size}`
      : `${number}`
    : '';

/**
 * The numbers on a listing: { certCompany, certNumber, editionNumber, editionSize,
 * serialOrBarcode }, only those it has, or null when it has none. The cert is the graded item
 * fields (gradingCompany, certNumber); the edition the Firsts fields (editionNumber,
 * editionSize).
 *
 * @param {Object?} publicData the listing's public data
 * @returns {Object|null}
 */
const lockedNumbersOf = publicData => {
  const p = publicData || {};
  const certNumber = textOf(p.certNumber).slice(0, 30);
  const serial = cleanSerial(p[N.serialKey]);
  const out = {
    ...(certNumber
      ? {
          certNumber,
          ...(certCompanyOf(p.gradingCompany)
            ? { certCompany: certCompanyOf(p.gradingCompany) }
            : {}),
        }
      : {}),
    ...(Number.isFinite(p.editionNumber) ? { editionNumber: p.editionNumber } : {}),
    ...(Number.isFinite(p.editionNumber) && Number.isFinite(p.editionSize)
      ? { editionSize: p.editionSize }
      : {}),
    ...(serial ? { serialOrBarcode: serial } : {}),
  };
  return Object.keys(out).length ? out : null;
};

/**
 * The frozen copy saved on an order at checkout, or null when the listing has no numbers.
 *
 * @param {Object?} publicData the listing's public data at checkout
 * @param {{ listingId: string, at: string }} details
 */
const lockedSnapshotOf = (publicData, { listingId, at }) => {
  const numbers = lockedNumbersOf(publicData);
  return numbers ? { ...numbers, listingId: listingId || null, lockedAt: at } : null;
};

/**
 * The frozen numbers saved on an order, cleaned, or null.
 */
const lockedNumbersStateOf = saved => {
  if (!saved || typeof saved !== 'object') {
    return null;
  }
  const numbers = lockedNumbersOf({
    certNumber: saved.certNumber,
    gradingCompany: saved.certCompany,
    editionNumber: saved.editionNumber,
    editionSize: saved.editionSize,
    [N.serialKey]: saved.serialOrBarcode,
  });
  return numbers
    ? { ...numbers, lockedAt: typeof saved.lockedAt === 'string' ? saved.lockedAt : null }
    : null;
};

// ------------------------------------------------------------------ 3. identifiers

// Words people write different ways in an address
const ADDRESS_WORDS = {
  street: 'st',
  str: 'st',
  avenue: 'ave',
  av: 'ave',
  road: 'rd',
  drive: 'dr',
  boulevard: 'blvd',
  lane: 'ln',
  court: 'ct',
  place: 'pl',
  circle: 'cir',
  terrace: 'ter',
  parkway: 'pkwy',
  highway: 'hwy',
  square: 'sq',
  trail: 'trl',
  way: 'way',
  apartment: 'apt',
  unit: 'apt',
  suite: 'apt',
  ste: 'apt',
  number: 'apt',
  no: 'apt',
  north: 'n',
  south: 's',
  east: 'e',
  west: 'w',
  northeast: 'ne',
  northwest: 'nw',
  southeast: 'se',
  southwest: 'sw',
};

/**
 * An address written one way only: lower case, no punctuation, the usual short words ("street"
 * is "st", "#", "unit" and "suite" are "apt"), no spaces, and the 5-digit ZIP. Null without a
 * street and a ZIP. "1092 Indian Summer Court, #5" and "1092 indian summer ct apt 5" match.
 *
 * @param {{ line1, line2, postalCode }} address
 * @returns {string|null}
 */
const normalizedAddressOf = address => {
  const zip = textOf(address?.postalCode).match(/^\d{5}/)?.[0];
  const street = `${textOf(address?.line1)} ${textOf(address?.line2)}`
    .toLowerCase()
    .replace(/#/g, ' apt ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map(w => ADDRESS_WORDS[w] || w);
  // "apt apt 5" (a "#" after "Apt") is "apt 5"
  const words = street.filter((w, i) => !(w === 'apt' && street[i + 1] === 'apt'));
  const joined = words.join('');
  return zip && joined.length >= 3 ? `${joined}|${zip}` : null;
};

/**
 * A phone number as digits only, without the US country code. Null for fewer than 7 digits.
 */
const normalizedPhoneOf = value => {
  let digits = `${value == null ? '' : value}`.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) {
    digits = digits.slice(1);
  }
  return digits.length >= 7 && digits.length <= 15 ? digits : null;
};

/**
 * An email address as one text: small letters, without a "+label", and without dots for Gmail
 * (Gmail ignores them, so sam.b@ and samb@ are one inbox). Null when it isn't an address.
 */
const normalizedEmailOf = value => {
  const match = textOf(value)
    .toLowerCase()
    .match(/^([^@\s]+)@([^@\s]+\.[a-z0-9-]{2,})$/);
  if (!match) {
    return null;
  }
  const domain = match[2] === 'googlemail.com' ? 'gmail.com' : match[2];
  const name = match[1].replace(/\+.*$/, '');
  const inbox = domain === 'gmail.com' ? name.replace(/\./g, '') : name;
  return inbox ? `${inbox}@${domain}` : null;
};

/**
 * Stripe's card fingerprint (Stripe's own code for a card number; never the number itself).
 */
const cleanFingerprint = value => {
  const text = textOf(value);
  return /^[A-Za-z0-9]{8,64}$/.test(text) ? text : null;
};

// ------------------------------------------------------------------ 5. ID check

/**
 * Must this buyer check their ID before this checkout? A first-time buyer (no completed
 * purchase) of an item of minCents or more who hasn't passed the check.
 *
 * @param {{ on: boolean, itemCents: number, completedPurchases: number, verified: boolean, minCents: number }} params
 * @returns {boolean}
 */
const buyerIdCheckNeeded = ({ on, itemCents, completedPurchases, verified, minCents }) =>
  !!on &&
  !verified &&
  Number.isFinite(itemCents) &&
  itemCents >= (Number.isFinite(minCents) ? minCents : settings.buyerId.minCents) &&
  !(completedPurchases > 0);

module.exports = {
  parseWeightOz,
  ozFromParcel,
  isWeightMismatch,
  weightsStateOf,
  withWeightReading,
  weightText,
  OUTBOUND_SOURCES,
  RETURN_SOURCES,
  cleanSerial,
  editionText,
  lockedNumbersOf,
  lockedSnapshotOf,
  lockedNumbersStateOf,
  normalizedAddressOf,
  normalizedPhoneOf,
  normalizedEmailOf,
  cleanFingerprint,
  buyerIdCheckNeeded,
};
