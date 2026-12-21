/**
 * CapeSwap anti-swap round 2, gap 3: what the server keeps next to a claim photo, so CapeSwap
 * can check a questioned photo later (src/util/capeswapAntiSwapCore.js, photoRecordOf).
 *
 *   original        the browser's report on the file the member picked, before it was made
 *                   smaller: its SHA-256, size, type, camera, editing program, AI marks
 *                   (header X-CapeSwap-Original). What the device said, not proof.
 *   received        the SHA-256 and size of the bytes this server got
 *   storedSha256    the SHA-256 of the file stored (after the server took the details out)
 *   at              when it was stored
 *
 * Kept only while ANTI_SWAP_PLUS is on. Never the place a photo was taken or the file's name.
 */
const crypto = require('crypto');
const core = require('../../../src/util/capeswapAntiSwapCore');
const settings = require('../../../src/config/configAntiSwap');
const { isAntiSwapOn } = require('./switches');

const sha256Of = bytes =>
  crypto
    .createHash('sha256')
    .update(Buffer.from(bytes))
    .digest('hex');

const headerOf = req => {
  const name = settings.originalHeader;
  const value = typeof req?.get === 'function' ? req.get(name) : req?.headers?.[name.toLowerCase()];
  return typeof value === 'string' ? value : null;
};

/**
 * The record to keep with one stored photo, or null while the switch is off.
 *
 * @param {Object} req the upload request
 * @param {Buffer|Uint8Array} received the bytes the server got
 * @param {Buffer|Uint8Array} stored the bytes it stored
 * @param {string} at ISO time
 * @returns {Object|null}
 */
const photoRecordFor = (req, received, stored, at, env = process.env) => {
  if (!isAntiSwapOn(env)) {
    return null;
  }
  return core.photoRecordOf({
    reported: core.originalDetailsOf(headerOf(req)),
    receivedSha256: sha256Of(received),
    receivedBytes: received.length,
    storedSha256: sha256Of(stored),
    at,
  });
};

module.exports = { photoRecordFor, sha256Of };
