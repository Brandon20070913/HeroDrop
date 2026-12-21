import * as photoCore from './capeswapPhotoCore';
import settings from '../config/configAntiSwap';

/**
 * CapeSwap anti-swap round 2, gap 3: what the browser can tell about the photo a member picked
 * for a claim, before it is made smaller and loses its camera details (prepareProofPhoto). Sent
 * with the photo in the X-CapeSwap-Original header; the server cleans it again and keeps it next
 * to the stored photo, so CapeSwap can check a questioned photo later.
 *
 * Sent: the file's SHA-256 fingerprint, size, type and date, the camera, the program that last
 * saved it, and any AI or content-credentials marks. Never sent: the place the photo was taken
 * (only whether it has one) or the file's name.
 */

const READ_DETAILS_BYTES = 256 * 1024;
const PRINTABLE = /^[\x20-\x7e]{1,80}$/;

const hexOf = buffer =>
  Array.from(new Uint8Array(buffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');

const printableOrNull = text => (typeof text === 'string' && PRINTABLE.test(text) ? text : null);

const readAll = file =>
  typeof file.arrayBuffer === 'function'
    ? file.arrayBuffer()
    : new Promise((resolve, reject) => {
        const reader = new window.FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsArrayBuffer(file);
      });

/**
 * The header's value for this file, or null when the browser can't work it out (then the photo
 * is still sent, without it).
 *
 * @param {File} file the photo as the member picked it
 * @returns {Promise<string|null>} JSON
 */
export const originalDetailsHeaderOf = async file => {
  try {
    if (!file || typeof window === 'undefined' || !window.crypto?.subtle) {
      return null;
    }
    const buffer = await readAll(file);
    const digest = await window.crypto.subtle.digest('SHA-256', buffer);
    const head = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, READ_DETAILS_BYTES));
    const details = photoCore.readOriginalDetails(head);
    const value = {
      sha256: hexOf(digest),
      bytes: buffer.byteLength,
      type: typeof file.type === 'string' ? file.type.toLowerCase().slice(0, 40) : null,
      kind: details.kind,
      lastModified: Number.isFinite(file.lastModified)
        ? new Date(file.lastModified).toISOString()
        : null,
      make: printableOrNull(details.make),
      model: printableOrNull(details.model),
      software: printableOrNull(details.software),
      editedBy: printableOrNull(details.editedBy),
      takenText: printableOrNull(details.takenText),
      savedText: printableOrNull(details.savedText),
      hasLocation: details.hasLocation,
      aiSource: details.aiSource === true,
      c2pa: details.c2pa === true,
      details: details.details,
    };
    const json = JSON.stringify(value);
    if (json.length <= settings.originalHeaderMax) {
      return json;
    }
    // Too long (unusual camera texts): the fingerprint and the marks are what matter most
    return JSON.stringify({
      sha256: value.sha256,
      bytes: value.bytes,
      type: value.type,
      kind: value.kind,
      aiSource: value.aiSource,
      c2pa: value.c2pa,
    });
  } catch (e) {
    return null;
  }
};

/**
 * The request headers that carry it, or none.
 *
 * @param {string|null} headerValue originalDetailsHeaderOf's answer
 * @returns {Object}
 */
export const originalHeaders = headerValue =>
  headerValue ? { [settings.originalHeader]: headerValue } : {};
