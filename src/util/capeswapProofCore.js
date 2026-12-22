/**
 * CapeSwap 20 Firsts, Batch 2 (proof): the rules, with nothing that needs a browser, so the
 * website, the server and the tests share them.
 *
 * - Sticker & Seal Check (5): is the listing's brand one that puts a sticker or seal on its
 *   boxes, and which tip goes with it.
 * - Edition Number Guard (6): reading the edition number and size, and whether two listings
 *   look like the same numbered piece.
 * - Photo Request (2): the requests saved on a listing, the note check and the limits.
 * - Receipt on File (7): the store and month the seller types, and what the listing may show.
 * - Return Fingerprint (16): the seller's 2 named close-ups, and where a return stands.
 *
 * It is a plain "module.exports" file with no imports, like capeswapFirstsCore.js, so the
 * server can read it without a build step.
 */

// ================ Names ================ //

/**
 * A name made easy to compare: lower case, letters and digits only. "Good Smile Company",
 * "good-smile-company" and "GoodSmile Company" all become "goodsmilecompany".
 *
 * @param {string} name
 * @returns {string}
 */
const comparableName = name =>
  `${name || ''}`
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');

// ================ Sticker & Seal Check (5) ================ //

/**
 * The entry of the sticker brand list that matches the listing's brand, or null.
 *
 * The brand is a Console field: the listing saves its option ID (like "hot-toys"), and the
 * option has a label (like "Hot Toys"). Either one may match a name on the list.
 *
 * @param {Array<string>} brandNames the listing's brand option ID and its label
 * @param {Array<{ name: string, tip?: string }>} stickerBrands from configFirsts.js
 * @returns {{ name: string, tip: string|null }|null}
 */
const stickerBrandOf = (brandNames, stickerBrands) => {
  const names = (Array.isArray(brandNames) ? brandNames : [brandNames])
    .map(comparableName)
    .filter(Boolean);
  if (names.length === 0) {
    return null;
  }
  const entry = (stickerBrands || []).find(b => names.includes(comparableName(b?.name)));
  if (!entry) {
    return null;
  }
  const tip = typeof entry.tip === 'string' && entry.tip.trim() !== '' ? entry.tip.trim() : null;
  return { name: entry.name, tip };
};

// ================ Edition Number Guard (6) ================ //

const isWholeNumber = n => typeof n === 'number' && Number.isInteger(n) && n > 0;

/**
 * The listing's edition, like 123 of 1,000. Null unless both numbers are there and the number
 * is not larger than the size.
 *
 * @param {Object} publicData the listing's public data
 * @returns {{ number: number, size: number }|null}
 */
const editionOf = publicData => {
  const number = publicData?.editionNumber;
  const size = publicData?.editionSize;
  return isWholeNumber(number) && isWholeNumber(size) && number <= size ? { number, size } : null;
};

/**
 * What the seller typed in the two boxes, checked.
 *
 * @param {string|number} numberText
 * @param {string|number} sizeText
 * @param {number} maxSize the largest edition size accepted
 * @returns {{ ok: true, edition: { number, size }|null } | { ok: false, error: string }}
 *   error: 'whole-number', 'both', 'too-large' (number larger than the size) or 'size-too-large'
 */
const checkEditionInput = (numberText, sizeText, maxSize = 1000000) => {
  const read = value => {
    const text = `${value == null ? '' : value}`.replace(/[,\s]/g, '');
    if (text === '') {
      return null;
    }
    return /^\d+$/.test(text) ? Number(text) : NaN;
  };
  const number = read(numberText);
  const size = read(sizeText);
  if (number === null && size === null) {
    return { ok: true, edition: null };
  }
  if (Number.isNaN(number) || Number.isNaN(size) || number === 0 || size === 0) {
    return { ok: false, error: 'whole-number' };
  }
  if (number === null || size === null) {
    return { ok: false, error: 'both' };
  }
  if (size > maxSize) {
    return { ok: false, error: 'size-too-large' };
  }
  if (number > size) {
    return { ok: false, error: 'too-large' };
  }
  return { ok: true, edition: { number, size } };
};

/**
 * The words of a title that count when two titles are compared: lower case, without
 * punctuation and without the words that say nothing about which piece it is (by default
 * statue, figure, exclusive, edition and scale). Each word once.
 *
 * @param {string} title
 * @param {Array<string>} ignoredWords
 * @returns {Array<string>}
 */
const titleWords = (
  title,
  ignoredWords = ['statue', 'figure', 'exclusive', 'edition', 'scale']
) => {
  const ignored = new Set(ignoredWords.map(w => `${w}`.toLowerCase()));
  const words = `${title || ''}`
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter(w => w && !ignored.has(w));
  return [...new Set(words)];
};

/**
 * How alike two titles are: the share of words they have in common, out of the longer title's
 * words. 1 means the same words, 0 nothing in common.
 *
 * @returns {number} from 0 to 1
 */
const titleLikeness = (titleA, titleB, ignoredWords) => {
  const a = titleWords(titleA, ignoredWords);
  const b = new Set(titleWords(titleB, ignoredWords));
  if (a.length === 0 || b.size === 0) {
    return 0;
  }
  const common = a.filter(w => b.has(w)).length;
  return common / Math.max(a.length, b.size);
};

/**
 * Do two listings look like the same numbered piece? The same edition number and size, the
 * same brand (when both have one), and alike titles (at least `minLikeness` of the words).
 *
 * @param {Object} a { title, publicData }
 * @param {Object} b { title, publicData }
 * @param {Object} rules { minLikeness: 0.6, ignoredWords, anySize: true to match the number
 *   even when the two give a different edition size (the protection suite's edition lock) }
 * @returns {boolean}
 */
const isSameEdition = (a, b, { minLikeness = 0.6, ignoredWords, anySize = false } = {}) => {
  const editionA = editionOf(a?.publicData);
  const editionB = editionOf(b?.publicData);
  if (!editionA || !editionB) {
    return false;
  }
  if (editionA.number !== editionB.number || (!anySize && editionA.size !== editionB.size)) {
    return false;
  }
  const brandA = comparableName(a.publicData?.brand);
  const brandB = comparableName(b.publicData?.brand);
  if (brandA && brandB && brandA !== brandB) {
    return false;
  }
  return titleLikeness(a.title, b.title, ignoredWords) >= minLikeness;
};

/**
 * A short key for the edition, so a saved check is used only for the same numbers.
 */
const editionKeyOf = edition => (edition ? `${edition.number}/${edition.size}` : null);

// ================ Photo Request (2) ================ //

const DAY_MS = 24 * 60 * 60 * 1000;
const REQUEST_STATUSES = ['open', 'answered', 'closed'];

const timeOf = value => {
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
};

// The note is not a chat: no email addresses, phone numbers, links, @handles or other apps
const NOTE_EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const NOTE_LINK = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|net|org|co|io|shop|store|me|ly|uk|ca|gg|tv|app)\b/i;
const NOTE_HANDLE = /(?:^|[^a-z0-9._%+-])@[a-z0-9_.]{2,}/i;
// 7 or more digits in a row (spaces, dots, dashes and brackets between them allowed): a phone
// number. Set numbers (75192) and years stay allowed.
const NOTE_PHONE = /\+?\d(?:[\s().-]*\d){6,}/;
const NOTE_APPS = /\b(?:pay ?pal|venmo|zelle|cash ?app|whats ?app|telegram|wechat|discord|snapchat|instagram|insta|facebook|fb|ig|tiktok|text me|call me|email me|e-mail me|dm me)\b/i;

/**
 * What's wrong with a request note, or null when it is fine (an empty note is fine).
 *
 * @param {string} note
 * @param {number} maxLength
 * @returns {null|'too-long'|'contact'}
 */
const photoNoteError = (note, maxLength = 60) => {
  const value = `${note == null ? '' : note}`.trim();
  if (value.length > maxLength) {
    return 'too-long';
  }
  const found = [NOTE_EMAIL, NOTE_LINK, NOTE_HANDLE, NOTE_PHONE, NOTE_APPS].some(rule =>
    rule.test(value)
  );
  return found ? 'contact' : null;
};

/**
 * The photo requests saved on a listing (metadata.photoRequests), checked, with an open request
 * older than `openDays` shown as closed (the seller didn't add the photo in time).
 *
 * @param {Object} metadata the listing's metadata
 * @param {Object} options { now, openDays: 7, angles }
 * @returns {Array<{ id, angle, note, count, createdAt, status: 'open'|'answered'|'closed' }>}
 */
const photoRequestsOf = (metadata, { now = Date.now(), openDays = 7, angles } = {}) => {
  const list = Array.isArray(metadata?.photoRequests) ? metadata.photoRequests : [];
  return list
    .filter(
      r =>
        r &&
        typeof r.id === 'string' &&
        typeof r.angle === 'string' &&
        (!angles || angles.includes(r.angle)) &&
        timeOf(r.createdAt) !== null &&
        REQUEST_STATUSES.includes(r.status)
    )
    .map(r => {
      const expired = r.status === 'open' && now - timeOf(r.createdAt) >= openDays * DAY_MS;
      return {
        id: r.id,
        angle: r.angle,
        note: typeof r.note === 'string' ? r.note : '',
        count: Number.isInteger(r.count) && r.count > 0 ? r.count : 1,
        createdAt: r.createdAt,
        status: expired ? 'closed' : r.status,
      };
    });
};

/**
 * When an open request closes (the ISO time), `openDays` after it was made.
 */
const photoRequestClosesAt = (request, openDays = 7) => {
  const time = timeOf(request?.createdAt);
  return time === null ? null : new Date(time + openDays * DAY_MS).toISOString();
};

/**
 * The label of a photo added on request (publicData.imageLabels): "request:<angle>:<id>".
 */
const photoRequestLabel = (angle, requestId) => `request:${angle}:${requestId}`;

/**
 * The angle of a photo added on request, from its label, or null for any other label.
 */
const photoRequestAngleOf = label => {
  const match = /^request:([a-z-]+):[a-z0-9]+$/.exec(`${label || ''}`);
  return match ? match[1] : null;
};

/**
 * A buyer's own requests (their privateData.myPhotoRequests), checked.
 *
 * @returns {Array<{ listingId, requestId, angle, createdAt }>}
 */
const myPhotoRequestsOf = privateData =>
  (Array.isArray(privateData?.myPhotoRequests) ? privateData.myPhotoRequests : []).filter(
    r =>
      r &&
      typeof r.listingId === 'string' &&
      typeof r.requestId === 'string' &&
      typeof r.angle === 'string' &&
      timeOf(r.createdAt) !== null
  );

/**
 * A buyer asks for a photo: the rules, with nothing saved. The server saves what this answers.
 *
 * - at most `perDay` requests by one buyer in 24 hours,
 * - one open request per angle per listing: another buyer asking for the same angle adds 1 to
 *   its count (the same buyer asking twice is told they already asked),
 * - at most `maxOpen` open requests per listing.
 *
 * @param {Object} params
 * @param {Array} params.requests the listing's requests (photoRequestsOf)
 * @param {Array} params.mine the buyer's own requests (myPhotoRequestsOf)
 * @param {string} params.listingId
 * @param {string} params.angle
 * @param {string} params.note checked already (photoNoteError)
 * @param {string} params.newId an ID for a new request
 * @param {Object} params.rules { perDay, maxOpen, keepDays }
 * @param {number} params.now
 * @returns {{ ok: true, requests, mine, request, joined: boolean } | { ok: false, error }}
 *   error: 'daily-limit', 'already-asked' or 'listing-full'
 */
const addPhotoRequest = ({ requests, mine, listingId, angle, note, newId, rules = {}, now }) => {
  const { perDay = 3, maxOpen = 10, keepDays = 30 } = rules;
  const at = new Date(now).toISOString();
  const today = mine.filter(r => now - timeOf(r.createdAt) < DAY_MS);
  if (today.length >= perDay) {
    return { ok: false, error: 'daily-limit' };
  }
  const open = requests.filter(r => r.status === 'open');
  const same = open.find(r => r.angle === angle);
  let request;
  let nextRequests;
  if (same) {
    if (mine.some(r => r.listingId === listingId && r.requestId === same.id)) {
      return { ok: false, error: 'already-asked' };
    }
    request = { ...same, count: same.count + 1 };
    nextRequests = requests.map(r => (r.id === same.id ? request : r));
  } else {
    if (open.length >= maxOpen) {
      return { ok: false, error: 'listing-full' };
    }
    request = { id: newId, angle, note, count: 1, createdAt: at, status: 'open' };
    nextRequests = [...requests, request];
  }
  // Keep the open requests, and the others for `keepDays` (buyers who asked see how it went)
  const kept = nextRequests.filter(
    r => r.status === 'open' || now - timeOf(r.createdAt) < keepDays * DAY_MS
  );
  const nextMine = [
    ...mine.filter(r => now - timeOf(r.createdAt) < keepDays * DAY_MS),
    { listingId, requestId: request.id, angle, createdAt: at },
  ];
  return { ok: true, requests: kept, mine: nextMine, request, joined: !!same };
};

// ================ Receipt on File (7) ================ //

const RECEIPT_MONTH = /^(\d{4})-(\d{2})$/;

/**
 * The store and the month the item was bought, as the seller typed them, checked.
 *
 * @param {Object} values { store, month: 1-12 (number or text), year }
 * @param {Object} options { now, storeMax: 60, firstYear: 1950 }
 * @returns {{ ok: true, store, month: 'YYYY-MM' } | { ok: false, error }}
 *   error: 'store' (missing or too long), 'month' (missing or not a real month) or 'future'
 */
const checkReceiptInput = (values, { now = Date.now(), storeMax = 60, firstYear = 1950 } = {}) => {
  const store = `${values?.store == null ? '' : values.store}`.replace(/\s+/g, ' ').trim();
  if (store === '' || store.length > storeMax) {
    return { ok: false, error: 'store' };
  }
  const month = Number(values?.month);
  const year = Number(`${values?.year == null ? '' : values.year}`.trim());
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return { ok: false, error: 'month' };
  }
  if (!Number.isInteger(year) || year < firstYear) {
    return { ok: false, error: 'month' };
  }
  const today = new Date(now);
  const thisMonth = today.getUTCFullYear() * 12 + today.getUTCMonth();
  if (year * 12 + (month - 1) > thisMonth) {
    return { ok: false, error: 'future' };
  }
  return { ok: true, store, month: `${year}-${`${month}`.padStart(2, '0')}` };
};

/**
 * "2021-03" as { year: 2021, month: 3 }, or null.
 */
const receiptMonthOf = value => {
  const match = RECEIPT_MONTH.exec(`${value || ''}`);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? { year, month } : null;
};

/**
 * Where the receipt review stands (metadata.receipt.status), or null without a receipt.
 *
 * @returns {null|'pending'|'approved'|'rejected'}
 */
const receiptStatusOf = metadata => {
  const status = metadata?.receipt?.status;
  return ['pending', 'approved', 'rejected'].includes(status) ? status : null;
};

/**
 * What the listing page shows after the CapeSwap team approved the receipt: the store and the
 * month. Null before that, after a reject, or when something is missing.
 *
 * @returns {{ store: string, year: number, month: number }|null}
 */
const receiptShownOf = metadata => {
  const receipt = metadata?.receipt;
  if (receiptStatusOf(metadata) !== 'approved') {
    return null;
  }
  const store = typeof receipt.store === 'string' ? receipt.store.trim() : '';
  const month = receiptMonthOf(receipt.month);
  return store && month ? { store, ...month } : null;
};

// ================ Return Fingerprint (16) ================ //

const FINGERPRINT_SPOTS = 2;
const FINGERPRINT_KEY = /^fingerprint\/[0-9a-f]{32}\.(jpg|png)$/;
const RETURN_PHOTO_KEY = /^return-photo\/[0-9a-f]{32}\.(jpg|png)$/;
const RETURN_STATUSES = [
  'photos-needed',
  'label-due',
  'same',
  'mismatch',
  'confirmed',
  'cleared',
  'declined',
];

const isFingerprintKey = key => FINGERPRINT_KEY.test(`${key || ''}`);
const isReturnPhotoKey = key => RETURN_PHOTO_KEY.test(`${key || ''}`);

/**
 * The seller's close-ups saved on the listing (privateData.fingerprint), when both are complete:
 * a name and a photo each. Otherwise [].
 *
 * @returns {Array<{ name: string, photoKey: string }>}
 */
const fingerprintSpotsOf = privateData => {
  const spots = Array.isArray(privateData?.fingerprint) ? privateData.fingerprint : [];
  const complete = spots
    .slice(0, FINGERPRINT_SPOTS)
    .filter(
      spot =>
        spot &&
        typeof spot.name === 'string' &&
        spot.name.trim() !== '' &&
        isFingerprintKey(spot.photoKey)
    )
    .map(spot => ({ name: spot.name.trim(), photoKey: spot.photoKey }));
  return complete.length === FINGERPRINT_SPOTS ? complete : [];
};

/**
 * Is the fingerprint required for this price? (From $100 by default; optional below.)
 *
 * @param {Object} price { amount } in cents, as Sharetribe saves it
 * @param {number} fromCents
 */
const isFingerprintRequired = (price, fromCents = 10000) =>
  Number.isFinite(price?.amount) && price.amount >= fromCents;

/**
 * Where an order's return stands (metadata.returnFingerprint), checked. Null without a return.
 *
 *   photos-needed  the team approved the return; the buyer photographs the named spots first
 *   label-due      the seller sends the prepaid return label (by labelDueBy)
 *   same           the seller compared the photos: the same item, the refund goes ahead
 *   mismatch       the seller said it isn't the same item: the refund is paused for the team
 *   confirmed      the team agreed it isn't the same item
 *   cleared        the team let the refund go ahead
 *   declined       the team didn't approve the claim as a return
 *
 * @returns {Object|null} { status, spots: [names], buyerPhotos: [{ photoKey }], labelDueBy, ... }
 */
const returnStateOf = metadata => {
  const value = metadata?.returnFingerprint;
  if (!value || typeof value !== 'object' || !RETURN_STATUSES.includes(value.status)) {
    return null;
  }
  return {
    ...value,
    spots: (Array.isArray(value.spots) ? value.spots : []).filter(n => typeof n === 'string'),
    buyerPhotos: (Array.isArray(value.buyerPhotos) ? value.buyerPhotos : []).filter(p =>
      isReturnPhotoKey(p?.photoKey)
    ),
    labelDueBy: typeof value.labelDueBy === 'string' ? value.labelDueBy : null,
  };
};

/**
 * The date by which the seller sends the return label: `days` after `now`.
 */
const returnLabelDueBy = (now, days = 1) => new Date(now + days * DAY_MS).toISOString();

module.exports = {
  comparableName,
  stickerBrandOf,
  editionOf,
  checkEditionInput,
  titleWords,
  titleLikeness,
  isSameEdition,
  editionKeyOf,
  photoNoteError,
  photoRequestsOf,
  photoRequestClosesAt,
  photoRequestLabel,
  photoRequestAngleOf,
  myPhotoRequestsOf,
  addPhotoRequest,
  checkReceiptInput,
  receiptMonthOf,
  receiptStatusOf,
  receiptShownOf,
  FINGERPRINT_SPOTS,
  isFingerprintKey,
  isReturnPhotoKey,
  fingerprintSpotsOf,
  isFingerprintRequired,
  returnStateOf,
  returnLabelDueBy,
};
