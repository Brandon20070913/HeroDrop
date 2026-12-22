/**
 * CapeSwap protection suite: the rules only, shared by the server and the website. The numbers
 * and names are in src/config/configProtectionSuite.js.
 *
 * Phase 1, before a listing goes live:
 *   proof           a photo of the item next to a code handwritten on paper (CS-84K2)
 *   edition-number  a numbered statue's edition number and size, and edition-photo, its close-up
 *   parts-answer    "Complete" or "Missing parts" for an opened 1/6 figure or LEGO set,
 *   parts-note      what is missing, in words, and flat-lay, one photo of everything laid out
 *   cert-number     a graded item's certificate number, cert-company, and cert-photo, its label
 *
 * A listing's needs are worked out from its own data every time, so nothing can go stale: the
 * sell form shows them before publishing, and the server (capeswapProtection/listingGuard.js)
 * closes a live listing that still misses one.
 *
 * A listing that was already for sale when a check was switched on is left alone by that check
 * until its seller changes the price or the photos.
 *
 * (Plain CommonJS on purpose: the server reads it too.)
 */
const config = require('../config/configProtectionSuite');
const { isFactorySealed } = require('./capeswapSealedCore');
const { gradedFactsOf, isGradingCompany } = require('./capeswapGradesCore');
const { cleanCodeRead } = require('./capeswapProofCodeCore');

const HOLD_KEY = config.holdKey;
const EXISTING_KEY = config.existingKey;
const PHOTOS_KEY = config.photos.key;
const NOT_NUMBERED_KEY = config.edition.notNumberedKey;
const MISSING_PARTS_KEY = config.parts.key;
const PHOTO_SLOTS = config.photos.slots;
const COLLECTION_LISTING_TYPE = 'capeswap-collection';

const idString = id => (typeof id === 'string' ? id : (id && (id.uuid || id.id)) || null);
const isText = value => typeof value === 'string' && value.trim().length > 0;

// ================ The code on paper ================ //

/**
 * A listing's code as the seller writes it: "CS-" and the first 4 characters of the code the
 * server made for the listing.
 */
const paperCodeOf = code =>
  isText(code) ? `${config.proof.codePrefix}-${code.slice(0, config.proof.codeLength)}` : null;

/**
 * What the AI read, with the "CS" put right: a handwritten S is easily read as a 5, and the code
 * itself never has either.
 */
const cleanPaperCodeRead = text => cleanCodeRead(text).replace(/C5(?=[A-Z0-9]{3,4})/, 'CS');

// ================ What an item is ================ //

// Words only, with single spaces: "Prime-1 Studio's" => "prime 1 studio s"
const wordsOf = text =>
  `${text == null ? '' : text}`
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const MAKERS = config.edition.makers.map(wordsOf);

/**
 * Does a text name one of the makers of numbered statues? "Iron Studios Hulk 1/10" does; whole
 * words only.
 */
const namesNumberedMaker = text => {
  const words = ` ${wordsOf(text)} `;
  return MAKERS.some(maker => words.includes(` ${maker} `));
};

const hasEditionNumber = publicData =>
  Number.isInteger(publicData?.editionNumber) && Number.isInteger(publicData?.editionSize);

const isStatue = publicData => publicData?.categoryLevel1 === 'statues';

/**
 * Should this statue have an edition number? Yes when the seller says it is a numbered edition,
 * or when its title (or its brand, for listings that have one) names a maker of numbered statues.
 */
const isNumberedStatue = (publicData, title) => {
  const pub = publicData || {};
  if (!isStatue(pub)) {
    return false;
  }
  const types = Array.isArray(pub[config.edition.typeKey]) ? pub[config.edition.typeKey] : [];
  return (
    types.includes(config.edition.numberedType) ||
    namesNumberedMaker(title) ||
    namesNumberedMaker(pub.brand)
  );
};

/**
 * Does this item need the flat-lay photo and the parts answer: an opened LEGO set or 1/6 figure
 * (not sealed, and not sealed in a grading case)?
 */
const needsFlatLay = publicData => {
  const pub = publicData || {};
  const rules = config.flatLay;
  if (!rules.categories.includes(pub.categoryLevel1)) {
    return false;
  }
  if (
    pub.categoryLevel1 === rules.figureCategory &&
    !rules.figureScales.includes(pub.figureScale)
  ) {
    return false;
  }
  return !isFactorySealed(pub) && !gradedFactsOf(pub);
};

// ================ Photos ================ //

const imageIdsOfListing = listing =>
  (listing?.images || []).map(img => idString(img?.id)).filter(Boolean);

/**
 * The listing photo that shows the edition number, the flat lay or the grading label: the one
 * the seller picked, or else the photo they put in the matching photo slot. A photo that is no
 * longer on the listing doesn't count.
 *
 * @param {Object} publicData
 * @param {Array<string>} imageIds the listing's photo ids now
 * @param {'edition'|'flatLay'|'certLabel'} slot
 * @returns {string|null} the photo's id
 */
const protectionPhotoId = (publicData, imageIds, slot) => {
  const picked = publicData?.[PHOTOS_KEY]?.[slot];
  if (typeof picked === 'string' && imageIds.includes(picked)) {
    return picked;
  }
  const slotMap = publicData?.photoSlots;
  const names = config.photos.fromSlots[slot] || [];
  if (!slotMap || typeof slotMap !== 'object' || names.length === 0) {
    return null;
  }
  return imageIds.find(id => names.includes(slotMap[id])) || null;
};

// ================ Listings that were for sale before ================ //

/**
 * The server's note on a listing that was already for sale when a check was switched on, or null.
 *
 * @returns {{ price: number|null, images: Array<string>, rules: Array<string> }|null}
 */
const existingNoteOf = metadata => {
  const note = metadata && metadata[EXISTING_KEY];
  if (!note || typeof note !== 'object' || !Array.isArray(note.images)) {
    return null;
  }
  const rules = (Array.isArray(note.rules) ? note.rules : []).filter(rule =>
    config.listingParts.includes(rule)
  );
  return rules.length > 0
    ? { price: Number.isInteger(note.price) ? note.price : null, images: note.images, rules }
    : null;
};

/**
 * The checks that leave this listing alone: it was for sale before they were switched on, and it
 * still has the price and the photos it had then. The order of the photos doesn't matter, and
 * neither does a photo with the code on paper that was added since: it is what the checks ask for.
 *
 * @param {Object} params { metadata, imageIds, priceCents }
 * @returns {Array<string>} e.g. ['proofCode', 'flatLay']; [] for every other listing
 */
const leftAloneRulesOf = ({ metadata, imageIds = [], priceCents }) => {
  const note = existingNoteOf(metadata);
  if (!note || note.price !== (Number.isInteger(priceCents) ? priceCents : null)) {
    return [];
  }
  const codePhotos = [metadata.photoProof?.imageId, metadata.photoProofPending?.imageId];
  const isSame =
    note.images.every(id => imageIds.includes(id)) &&
    imageIds.every(id => note.images.includes(id) || codePhotos.includes(id));
  return isSame ? note.rules : [];
};

// ================ Needs ================ //

const cleanMissingParts = text =>
  `${text == null ? '' : text}`
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, config.parts.missingMax);

const isMissingPartsOk = text => cleanMissingParts(text).length >= config.parts.missingMin;

const isOn = (rules, name) => !!rules && !!rules.on && rules.on[name] === true;

/**
 * Which parts of the "Buyer protection" step this listing has.
 *
 * @param {Object} params
 * @param {Object} params.publicData
 * @param {number|null} params.priceCents
 * @param {number} params.sales the seller's completed sales
 * @param {string?} params.title
 * @param {Object} rules { on: { proofCode, editionLock, flatLay, certPhoto }, numbers }
 * @returns {{ proof: boolean, edition: 'required'|'optional'|null, flatLay: boolean, cert: boolean }}
 */
const protectionPartsOf = ({ publicData, priceCents, sales = 0, title }, rules) => {
  const pub = publicData || {};
  if (pub.listingType === COLLECTION_LISTING_TYPE || pub.capeswapHolder) {
    return { proof: false, edition: null, flatLay: false, cert: false };
  }
  const numbers = (rules && rules.numbers) || {};
  const proof =
    isOn(rules, 'proofCode') &&
    ((Number.isFinite(priceCents) && priceCents >= numbers.proofCodeMinCents) ||
      sales < numbers.proofCodeSalesBelow);
  const edition =
    isOn(rules, 'editionLock') && isStatue(pub)
      ? isNumberedStatue(pub, title)
        ? 'required'
        : 'optional'
      : null;
  return {
    proof,
    edition,
    flatLay: isOn(rules, 'flatLay') && needsFlatLay(pub),
    cert: isOn(rules, 'certPhoto') && !!gradedFactsOf(pub),
  };
};

/**
 * What the listing still misses, in the order the seller is asked for it. [] when it is ready,
 * or when the checks leave it alone.
 *
 * 'proof-waiting' means the code photo is there and waits for the CapeSwap team: the seller has
 * nothing more to do, and the listing is held until the team approves the photo.
 *
 * @param {Object} params { publicData, metadata, imageIds, priceCents, sales, title }
 * @param {Object} rules
 * @returns {Array<string>}
 */
const protectionNeedsOf = (
  { publicData, metadata, imageIds = [], priceCents, sales, title },
  rules
) => {
  const pub = publicData || {};
  const leftAlone = leftAloneRulesOf({ metadata, imageIds, priceCents });
  const parts = protectionPartsOf(
    { publicData: pub, priceCents, sales, title },
    {
      ...rules,
      on: leftAlone.reduce((on, rule) => ({ ...on, [rule]: false }), (rules && rules.on) || {}),
    }
  );
  const needs = [];
  if (parts.proof) {
    const passed = metadata?.photoProof?.imageId;
    const pending = metadata?.photoProofPending?.imageId;
    if (!passed || !imageIds.includes(passed)) {
      needs.push(pending && imageIds.includes(pending) ? 'proof-waiting' : 'proof');
    }
  }
  if (parts.edition) {
    const numbered = hasEditionNumber(pub);
    if (parts.edition === 'required' && !numbered && pub[NOT_NUMBERED_KEY] !== true) {
      needs.push('edition-number');
    }
    if (numbered && !protectionPhotoId(pub, imageIds, 'edition')) {
      needs.push('edition-photo');
    }
  }
  if (parts.flatLay) {
    if (!['complete', 'missing'].includes(pub.contents)) {
      needs.push('parts-answer');
    }
    if (pub.contents === 'missing' && !isMissingPartsOk(pub[MISSING_PARTS_KEY])) {
      needs.push('parts-note');
    }
    if (!protectionPhotoId(pub, imageIds, 'flatLay')) {
      needs.push('flat-lay');
    }
  }
  if (parts.cert) {
    const facts = gradedFactsOf(pub);
    if (!isGradingCompany(facts.company)) {
      needs.push('cert-company');
    }
    if (!facts.certNumber) {
      needs.push('cert-number');
    }
    if (!protectionPhotoId(pub, imageIds, 'certLabel')) {
      needs.push('cert-photo');
    }
  }
  return needs;
};

const hasAnyPart = parts => !!(parts.proof || parts.edition || parts.flatLay || parts.cert);

const KNOWN_NEEDS = [
  'proof',
  'proof-waiting',
  'edition-number',
  'edition-photo',
  'parts-answer',
  'parts-note',
  'flat-lay',
  'cert-company',
  'cert-number',
  'cert-photo',
];

/**
 * The server's note on a listing it holds back, cleaned, or null.
 *
 * @returns {{ needs: Array<string>, at: string|null, closed: boolean }|null}
 */
const protectionHoldOf = metadata => {
  const hold = metadata && metadata[HOLD_KEY];
  if (!hold || typeof hold !== 'object') {
    return null;
  }
  const needs = (Array.isArray(hold.needs) ? hold.needs : []).filter(n => KNOWN_NEEDS.includes(n));
  return needs.length > 0
    ? { needs, at: typeof hold.at === 'string' ? hold.at : null, closed: hold.closed === true }
    : null;
};

module.exports = {
  HOLD_KEY,
  EXISTING_KEY,
  PHOTOS_KEY,
  NOT_NUMBERED_KEY,
  MISSING_PARTS_KEY,
  PHOTO_SLOTS,
  KNOWN_NEEDS,
  paperCodeOf,
  cleanPaperCodeRead,
  namesNumberedMaker,
  isNumberedStatue,
  hasEditionNumber,
  isStatue,
  needsFlatLay,
  imageIdsOfListing,
  protectionPhotoId,
  cleanMissingParts,
  isMissingPartsOk,
  existingNoteOf,
  leftAloneRulesOf,
  protectionPartsOf,
  protectionNeedsOf,
  hasAnyPart,
  protectionHoldOf,
};
