/**
 * CapeSwap 20 Firsts: private photo storage (receipts for Receipt on File, close-ups for Return
 * Fingerprint). These photos are never public: they are not listing photos, never in a page's
 * HTML, and only ever shown through a link this server makes after checking who is asking.
 * Each link works for 5 minutes.
 *
 * Any S3-compatible bucket works, for example Cloudflare R2 (free up to 10 GB). Four settings in
 * the server's environment (.env on your computer, Render > Environment online):
 *
 *   PRIVATE_STORAGE_ENDPOINT   the bucket service's address, e.g. https://<account>.r2.cloudflarestorage.com
 *   PRIVATE_STORAGE_BUCKET     the bucket's name, e.g. capeswap-private
 *   PRIVATE_STORAGE_KEY_ID     the access key ID of a key that can read and write that bucket
 *   PRIVATE_STORAGE_SECRET     that key's secret
 *
 * Optional: PRIVATE_STORAGE_REGION (default "auto", which is what R2 wants).
 *
 * Without all four, Receipt on File and Return Fingerprint stay off (switches.js).
 *
 * The requests are signed here with Node's own crypto (AWS Signature Version 4), so the site
 * needs no new package. The secret never leaves this server and is never logged.
 */
const crypto = require('crypto');
const { hasPrivateStorage } = require('./switches');
const core = require('../../../src/util/capeswapPhotoCore');

const LINK_SECONDS = 5 * 60;
const MAX_BYTES = 10 * 1024 * 1024;
// 'ship-proof': seller reliability Build 3, the photo taken before shipping an order over $300
// 'dispute-photo': the new 12 features, 9: photos the buyer adds to "Report a problem"
const PURPOSES = [
  'receipt',
  'fingerprint',
  'return-photo',
  'ship-proof',
  'dispute-photo',
  // Sealed item protection: the sealed box before shipping, the seller's photos of a returned
  // package, and a prepaid return label (a PDF or a picture)
  'box-photo',
  'return-check',
  'return-label',
  // Anti-swap round 2: an open or loose item of $150 or more, laid out before shipping
  'packing-photo',
  // Protection suite: the buyer's photo of the factory lot code before a return label is made
  'return-lot',
];

const sha256Hex = data =>
  crypto
    .createHash('sha256')
    .update(data)
    .digest('hex');
const hmac = (key, data) =>
  crypto
    .createHmac('sha256', key)
    .update(data)
    .digest();

// S3 wants every character but A-Z a-z 0-9 - _ . ~ written as %XX (and "/" kept in paths)
const encode = (text, keepSlash = false) =>
  encodeURIComponent(text)
    .replace(
      /[!'()*]/g,
      c =>
        `%${c
          .charCodeAt(0)
          .toString(16)
          .toUpperCase()}`
    )
    .replace(/%2F/g, keepSlash ? '/' : '%2F');

const amzDates = date => {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return { amzDate: iso, day: iso.slice(0, 8) };
};

const signingKey = (secret, day, region, service = 's3') => {
  const kDate = hmac(`AWS4${secret}`, day);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  return hmac(kService, 'aws4_request');
};

const settingsFrom = (env = process.env) => {
  if (!hasPrivateStorage(env)) {
    return null;
  }
  const endpoint = new URL(env.PRIVATE_STORAGE_ENDPOINT.trim());
  return {
    protocol: endpoint.protocol,
    host: endpoint.host,
    bucket: env.PRIVATE_STORAGE_BUCKET.trim(),
    keyId: env.PRIVATE_STORAGE_KEY_ID.trim(),
    secret: env.PRIVATE_STORAGE_SECRET.trim(),
    region: (env.PRIVATE_STORAGE_REGION || 'auto').trim(),
  };
};

/**
 * Where the 5-minute links point, e.g. "https://<account>.r2.cloudflarestorage.com". The site's
 * content policy (server/csp.js) lets pages show pictures from there. Null when the storage isn't
 * set up or its address can't be read.
 */
const privateStorageOrigin = (env = process.env) => {
  try {
    const settings = settingsFrom(env);
    return settings ? `${settings.protocol}//${settings.host}` : null;
  } catch (e) {
    return null;
  }
};

/**
 * A link that opens one stored file for a short time (query-string signing).
 *
 * @param {Object} params
 * @param {string} params.host e.g. "examplebucket.s3.amazonaws.com"
 * @param {string} params.path e.g. "/test.txt" (path-style: "/bucket/key")
 * @param {string} params.keyId
 * @param {string} params.secret
 * @param {string} params.region
 * @param {Date} params.date
 * @param {number} params.expiresSeconds
 * @param {string?} params.protocol default "https:"
 * @returns {string} the link
 */
const presign = ({ host, path, keyId, secret, region, date, expiresSeconds, protocol }) => {
  const { amzDate, day } = amzDates(date);
  const scope = `${day}/${region}/s3/aws4_request`;
  const query = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${keyId}/${scope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': `${expiresSeconds}`,
    'X-Amz-SignedHeaders': 'host',
  };
  const canonicalQuery = Object.keys(query)
    .sort()
    .map(k => `${encode(k)}=${encode(query[k])}`)
    .join('&');
  const canonicalPath = encode(path, true);
  const canonicalRequest = [
    'GET',
    canonicalPath,
    canonicalQuery,
    `host:${host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');
  const signature = crypto
    .createHmac('sha256', signingKey(secret, day, region))
    .update(stringToSign)
    .digest('hex');
  return `${protocol ||
    'https:'}//${host}${canonicalPath}?${canonicalQuery}&X-Amz-Signature=${signature}`;
};

/**
 * The headers of a signed request with a body (PUT) or none (DELETE).
 */
const signedHeaders = ({
  method,
  host,
  path,
  keyId,
  secret,
  region,
  date,
  body,
  contentType,
  // More headers to sign, names in small letters (protection suite: 'if-none-match')
  extra = {},
}) => {
  const { amzDate, day } = amzDates(date);
  const scope = `${day}/${region}/s3/aws4_request`;
  const payloadHash = sha256Hex(body || '');
  const headers = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    ...(contentType ? { 'content-type': contentType } : {}),
    ...extra,
  };
  const names = Object.keys(headers).sort();
  const canonicalRequest = [
    method,
    encode(path, true),
    '',
    names.map(n => `${n}:${headers[n]}\n`).join(''),
    names.join(';'),
    payloadHash,
  ].join('\n');
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');
  const signature = crypto
    .createHmac('sha256', signingKey(secret, day, region))
    .update(stringToSign)
    .digest('hex');
  const { host: _host, ...rest } = headers;
  return {
    ...rest,
    authorization: `AWS4-HMAC-SHA256 Credential=${keyId}/${scope}, SignedHeaders=${names.join(
      ';'
    )}, Signature=${signature}`,
  };
};

/**
 * Checks and cleans a photo before it is stored: JPEG or PNG only, at most 10 MB, and with no
 * location, camera or other details left in it (the same cleaning the listing photos get).
 * HEIC photos are turned into JPEG by the browser before they are sent (capeswapPhotos.js).
 *
 * @param {Buffer|Uint8Array} bytes
 * @returns {{ ok: true, bytes: Uint8Array, contentType: string } | { ok: false, error: string }}
 */
const cleanPrivatePhoto = bytes => {
  if (!bytes || bytes.length === 0) {
    return { ok: false, error: 'bad-request' };
  }
  if (bytes.length > MAX_BYTES) {
    return { ok: false, error: 'too-large' };
  }
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const kind = core.photoKind(data);
  if (kind !== 'jpeg' && kind !== 'png') {
    return { ok: false, error: 'bad-type' };
  }
  const stripped = core.stripPhotoDetails(data);
  if (!stripped || core.detailsLeft(stripped.bytes).length > 0) {
    return { ok: false, error: 'not-clean' };
  }
  return {
    ok: true,
    bytes: stripped.bytes,
    contentType: kind === 'png' ? 'image/png' : 'image/jpeg',
  };
};

/**
 * A new random name for a stored photo, e.g. "receipt/3f0c...e1.jpg". Nothing in it says
 * who sent it.
 */
const extensionOf = contentType =>
  contentType === 'image/png' ? 'png' : contentType === 'application/pdf' ? 'pdf' : 'jpg';
const newKey = (purpose, contentType) =>
  `${purpose}/${crypto.randomBytes(16).toString('hex')}.${extensionOf(contentType)}`;

const isStoredKey = key =>
  typeof key === 'string' &&
  (/^(receipt|fingerprint|return-photo|ship-proof|dispute-photo|box-photo|return-check|return-label|packing-photo|return-lot)\/[0-9a-f]{32}\.(jpg|png)$/.test(
    key
  ) ||
    // Sealed item protection: only a return label can be a PDF
    /^return-label\/[0-9a-f]{32}\.pdf$/.test(key));

/**
 * Sealed item protection: a return label sent as a PDF. Checked by its first bytes ("%PDF-") and
 * its size; PDFs are kept as they came (they are labels made by a carrier, not photos).
 *
 * @param {Buffer|Uint8Array} bytes
 * @returns {{ ok: true, bytes, contentType: 'application/pdf' } | { ok: false, error }}
 */
const checkLabelPdf = bytes => {
  if (!bytes || bytes.length === 0) {
    return { ok: false, error: 'bad-request' };
  }
  if (bytes.length > MAX_BYTES) {
    return { ok: false, error: 'too-large' };
  }
  const head = Buffer.from(bytes.slice(0, 5)).toString('latin1');
  return head === '%PDF-'
    ? { ok: true, bytes, contentType: 'application/pdf' }
    : { ok: false, error: 'bad-type' };
};

/**
 * Stores a cleaned photo. Answers its new name.
 *
 * @param {Object} params
 * @param {Uint8Array} params.bytes already cleaned (cleanPrivatePhoto)
 * @param {string} params.contentType
 * @param {string} params.purpose one of PURPOSES
 * @param {Function?} params.transport tests: (url, options) => Promise<Response>
 * @returns {Promise<string>} the key
 */
const putPrivatePhoto = async ({ bytes, contentType, purpose, env, transport, now }) => {
  const settings = settingsFrom(env);
  if (!settings) {
    throw new Error('setup-needed');
  }
  if (!PURPOSES.includes(purpose)) {
    throw new Error('bad-request');
  }
  const key = newKey(purpose, contentType);
  const path = `/${settings.bucket}/${key}`;
  const body = Buffer.from(bytes);
  const headers = signedHeaders({
    method: 'PUT',
    host: settings.host,
    path,
    keyId: settings.keyId,
    secret: settings.secret,
    region: settings.region,
    date: now ? now() : new Date(),
    body,
    contentType,
  });
  const send = transport || ((url, options) => fetch(url, options));
  const res = await send(`${settings.protocol}//${settings.host}${encode(path, true)}`, {
    method: 'PUT',
    headers,
    body,
  });
  if (!res.ok) {
    // The answer is not logged: it could repeat what was sent
    throw new Error(`storage-${res.status}`);
  }
  return key;
};

/**
 * A 5-minute link to a stored photo. Only call this after checking who is asking.
 *
 * @param {string} key
 * @returns {string|null} null when the storage isn't set up or the name isn't one of ours
 */
const privatePhotoLink = (key, { env, now } = {}) => {
  const settings = settingsFrom(env);
  if (!settings || !isStoredKey(key)) {
    return null;
  }
  return presign({
    host: settings.host,
    path: `/${settings.bucket}/${key}`,
    keyId: settings.keyId,
    secret: settings.secret,
    region: settings.region,
    date: now ? now() : new Date(),
    expiresSeconds: LINK_SECONDS,
    protocol: settings.protocol,
  });
};

/**
 * Deletes a stored photo (a seller who removes their receipt). Errors are ignored.
 */
const deletePrivatePhoto = async (key, { env, transport, now } = {}) => {
  const settings = settingsFrom(env);
  if (!settings || !isStoredKey(key)) {
    return false;
  }
  const path = `/${settings.bucket}/${key}`;
  const headers = signedHeaders({
    method: 'DELETE',
    host: settings.host,
    path,
    keyId: settings.keyId,
    secret: settings.secret,
    region: settings.region,
    date: now ? now() : new Date(),
    body: '',
  });
  const send = transport || ((url, options) => fetch(url, options));
  try {
    const res = await send(`${settings.protocol}//${settings.host}${encode(path, true)}`, {
      method: 'DELETE',
      headers,
    });
    return res.ok;
  } catch (e) {
    return false;
  }
};

// ---------------------------------------------------------------------------------------------
// Anti-scam layers: a few small JSON files only this server reads and writes (the hashed
// identifiers of banned buyers, and checkouts stopped for review). Never linked, never public.

const JSON_NAME = /^[a-z][a-z0-9-]{2,60}$/;
const jsonKeyOf = name => `anti-scam/${name}.json`;

/**
 * Reads one of the server's JSON files. Null when it doesn't exist yet.
 *
 * @param {string} name e.g. 'blocked-identifiers'
 * @returns {Promise<any>}
 */
const getPrivateJson = async (name, { env, transport, now } = {}) => {
  const settings = settingsFrom(env);
  if (!settings) {
    throw new Error('setup-needed');
  }
  if (!JSON_NAME.test(`${name}`)) {
    throw new Error('bad-request');
  }
  const path = `/${settings.bucket}/${jsonKeyOf(name)}`;
  const headers = signedHeaders({
    method: 'GET',
    host: settings.host,
    path,
    keyId: settings.keyId,
    secret: settings.secret,
    region: settings.region,
    date: now ? now() : new Date(),
    body: '',
  });
  const send = transport || ((url, options) => fetch(url, options));
  const res = await send(`${settings.protocol}//${settings.host}${encode(path, true)}`, {
    method: 'GET',
    headers,
  });
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new Error(`storage-${res.status}`);
  }
  return JSON.parse(await res.text());
};

/**
 * Saves one of the server's JSON files (replacing it).
 */
const putPrivateJson = async (name, value, { env, transport, now } = {}) => {
  const settings = settingsFrom(env);
  if (!settings) {
    throw new Error('setup-needed');
  }
  if (!JSON_NAME.test(`${name}`)) {
    throw new Error('bad-request');
  }
  const path = `/${settings.bucket}/${jsonKeyOf(name)}`;
  const body = Buffer.from(JSON.stringify(value));
  const contentType = 'application/json';
  const headers = signedHeaders({
    method: 'PUT',
    host: settings.host,
    path,
    keyId: settings.keyId,
    secret: settings.secret,
    region: settings.region,
    date: now ? now() : new Date(),
    body,
    contentType,
  });
  const send = transport || ((url, options) => fetch(url, options));
  const res = await send(`${settings.protocol}//${settings.host}${encode(path, true)}`, {
    method: 'PUT',
    headers,
    body,
  });
  if (!res.ok) {
    throw new Error(`storage-${res.status}`);
  }
  return true;
};

// ---------------------------------------------------------------------------------------------
// Protection suite: the order vault (server/api-util/capeswapProtection/vault.js). Files here are
// written once and never changed: every write asks the storage to refuse a name that is already
// taken ("If-None-Match: *"), this server has no code that deletes or replaces them, and a
// bucket lock on "order-vault/" (set in the storage's own dashboard) makes the storage refuse it
// for everyone.
//
//   order-vault/<order id>/0001.json          the record, one entry after the other
//   order-vault/<order id>/files/<sha>.jpg    copies of photos, named by their own fingerprint
//   order-vault/payments/<payment id>.json    which order a payment belongs to

const UUID_TEXT = '[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const VAULT_KEYS = [
  new RegExp(`^order-vault/${UUID_TEXT}/\\d{4}\\.json$`),
  new RegExp(`^order-vault/${UUID_TEXT}/files/[0-9a-f]{64}\\.(jpg|png|webp|pdf)$`),
  /^order-vault\/payments\/pi_[A-Za-z0-9]{8,64}\.json$/,
];
const isVaultKey = key => typeof key === 'string' && VAULT_KEYS.some(k => k.test(key));

const sendSigned = async ({ method, key, body, contentType, extra, env, transport, now }) => {
  const settings = settingsFrom(env);
  if (!settings) {
    throw new Error('setup-needed');
  }
  const path = `/${settings.bucket}/${key}`;
  const headers = signedHeaders({
    method,
    host: settings.host,
    path,
    keyId: settings.keyId,
    secret: settings.secret,
    region: settings.region,
    date: now ? now() : new Date(),
    body: body || '',
    contentType,
    extra,
  });
  const send = transport || ((url, options) => fetch(url, options));
  return send(`${settings.protocol}//${settings.host}${encode(path, true)}`, {
    method,
    headers,
    ...(body ? { body } : {}),
  });
};

/**
 * Writes one vault file, unless its name is taken.
 *
 * @returns {Promise<'created'|'exists'>}
 */
const putVaultFile = async (key, bytes, { contentType, env, transport, now } = {}) => {
  if (!isVaultKey(key)) {
    throw new Error('bad-request');
  }
  const res = await sendSigned({
    method: 'PUT',
    key,
    body: Buffer.from(bytes),
    contentType: contentType || 'application/json',
    extra: { 'if-none-match': '*' },
    env,
    transport,
    now,
  });
  // 412: the name is taken. 409: the bucket's own lock refused it, or two writes at once.
  if (res.status === 412 || res.status === 409) {
    return 'exists';
  }
  if (!res.ok) {
    throw new Error(`storage-${res.status}`);
  }
  return 'created';
};

/**
 * The bytes of a vault file, or of a private photo. Null when it isn't there.
 *
 * @returns {Promise<Buffer|null>}
 */
const readStoredBytes = async (key, { env, transport, now } = {}) => {
  if (!isVaultKey(key) && !isStoredKey(key)) {
    throw new Error('bad-request');
  }
  const res = await sendSigned({ method: 'GET', key, env, transport, now });
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new Error(`storage-${res.status}`);
  }
  return Buffer.from(await res.arrayBuffer());
};

/**
 * A 5-minute link to a vault file. Admins only: check who is asking first.
 */
const vaultFileLink = (key, { env, now } = {}) => {
  const settings = settingsFrom(env);
  return settings && isVaultKey(key)
    ? presign({
        host: settings.host,
        path: `/${settings.bucket}/${key}`,
        keyId: settings.keyId,
        secret: settings.secret,
        region: settings.region,
        date: now ? now() : new Date(),
        expiresSeconds: LINK_SECONDS,
        protocol: settings.protocol,
      })
    : null;
};

module.exports = {
  isVaultKey,
  putVaultFile,
  readStoredBytes,
  vaultFileLink,
  checkLabelPdf,
  getPrivateJson,
  putPrivateJson,
  cleanPrivatePhoto,
  deletePrivatePhoto,
  isStoredKey,
  presign,
  privatePhotoLink,
  privateStorageOrigin,
  putPrivatePhoto,
  signedHeaders,
  LINK_SECONDS,
  MAX_BYTES,
  PURPOSES,
};
