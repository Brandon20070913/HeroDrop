/**
 * Tests only: tiny photo files with made-up camera and location details in them, for the tests
 * of "Add all your photos at once" (the website's and the server's). No real photo, no real
 * place: the location is a made-up point.
 */

// A 16 by 16 pixel JPEG with no details in it (made with the Mac's own sips)
const BASE_JPEG_BASE64 =
  '/9j/4AAQSkZJRgABAQAASABIAAD/wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL' +
  '/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0' +
  'NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5' +
  'usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL' +
  '/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygp' +
  'KjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3' +
  'uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9sAQwAEBAQEBAQGBAQGCQYGBgkMCQkJCQwPDAwMDAwP' +
  'Eg8PDw8PDxISEhISEhISFRUVFRUVGRkZGRkcHBwcHBwcHBwc/9sAQwEEBQUHBwcMBwcMHRQQFB0dHR0dHR0dHR0dHR0dHR0d' +
  'HR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0d/90ABAAB/9oADAMBAAIRAxEAPwD5/wBJ8Kfd+SvTdJ8KdPkr0rSf' +
  'Cn3fkr0zSfCn3fkrozTiff3g4F4x+D3j/9k=';

// A 16 by 16 pixel PNG with no details in it
const BASE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAABlklEQVR4nBXRURVEIQhFUSMYgQhGMAIRiGCEE8EIRiACEYhA' +
  'BCLMG7/ZrMt1jMEcyGAN9kAHNjgDBnfwBj6IQQ5q0IMxJnMikzXZE53Y5EyY3Mmb+CQmOalJzw8IUxBhCVtQwYQjIFzhCS6E' +
  'kEIJLR9YzIUs1mIvdGGLs2BxF2/hi1jkoha9PrCZG9mszd7oxjZnw+Zu3sY3sclNbXp/QJmKKEvZiiqmHAXlKk9xJZRUSmn9' +
  'gDENMZaxDTXMOAbGNZ7hRhhplNH2gcM8yGEd9kEPdjgHDvfwDn6IQx7q0OcD/wK/Sr4jv9hfkG/1N/x/Fx44BCQU9Pc94zIv' +
  'clmXfdGLXc79j9/Lu/glLnmpS98PPOZDHuuxH/qwx3n/5ffxHv6IRz7q0e8DznTEWc521DHn+D/KdZ7jTjjplNP+gWAGEqxg' +
  'BxpYcOIf/AYv8CCCDCro+EAyE0lWshNNLDn5P/MmL/Ekkkwq6fxAMQspVrELLaw49S/lFq/wIoosquj6QDMbaVazG22sOf2v' +
  '8Dav8SaabKrp5geIAnAQEbP2+wAAAABJRU5ErkJggg==';

const fromBase64 = text => Uint8Array.from(Buffer.from(text, 'base64'));
const ascii = text => Array.from(text).map(c => c.charCodeAt(0) & 255);

/**
 * An EXIF block (TIFF) with a camera model, the orientation, the time taken and, unless
 * gps: false, a made-up latitude and longitude.
 */
const makeTiff = ({
  little = false,
  orientation = 1,
  takenAt = '2026:11:02 10:14:09',
  gps = true,
  model = 'Test Camera 9',
} = {}) => {
  const out = [];
  const u16 = v => (little ? out.push(v & 255, (v >> 8) & 255) : out.push((v >> 8) & 255, v & 255));
  const u32 = v =>
    little
      ? out.push(v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255)
      : out.push((v >>> 24) & 255, (v >> 16) & 255, (v >> 8) & 255, v & 255);
  const entry = (tag, type, count, value) => {
    u16(tag);
    u16(type);
    u32(count);
    if (typeof value === 'function') {
      value();
    } else {
      u32(value);
    }
  };
  const inlineShort = v => () => {
    u16(v);
    u16(0);
  };
  const inlineText = text => () => {
    const bytes = ascii(text);
    for (let i = 0; i < 4; i += 1) {
      out.push(bytes[i] || 0);
    }
  };

  const modelText = `${model}\0`;
  const dateText = `${takenAt}\0`;
  const ifd0Count = gps ? 4 : 3;
  const ifd0Size = 2 + 12 * ifd0Count + 4;
  const offModel = 8 + ifd0Size;
  const offExif = offModel + modelText.length;
  const offDate = offExif + 18;
  const offGps = offDate + dateText.length;
  const offLat = offGps + 54;
  const offLon = offLat + 24;

  out.push(...ascii(little ? 'II' : 'MM'));
  u16(42);
  u32(8);
  // IFD0
  u16(ifd0Count);
  entry(0x0110, 2, modelText.length, offModel);
  entry(0x0112, 3, 1, inlineShort(orientation));
  entry(0x8769, 4, 1, offExif);
  if (gps) {
    entry(0x8825, 4, 1, offGps);
  }
  u32(0);
  out.push(...ascii(modelText));
  // The Exif block: when it was taken
  u16(1);
  entry(0x9003, 2, dateText.length, offDate);
  u32(0);
  out.push(...ascii(dateText));
  if (gps) {
    // The GPS block: 37° 46' 30" N, 122° 25' 10" W (made up)
    u16(4);
    entry(1, 2, 2, inlineText('N'));
    entry(2, 5, 3, offLat);
    entry(3, 2, 2, inlineText('W'));
    entry(4, 5, 3, offLon);
    u32(0);
    [37, 1, 46, 1, 30, 1].forEach(u32);
    [122, 1, 25, 1, 10, 1].forEach(u32);
  }
  return Uint8Array.from(out);
};

const segment = (marker, payload) => {
  const length = payload.length + 2;
  return Uint8Array.from([0xff, marker, (length >> 8) & 255, length & 255, ...payload]);
};

const join = parts => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  parts.forEach(p => {
    out.set(p, at);
    at += p.length;
  });
  return out;
};

/**
 * A JPEG with the details asked for.
 *
 * @param {Object} options
 * @param {Object|false} options.exif makeTiff's options, or false for none
 * @param {boolean} options.xmp an XMP block with a location
 * @param {boolean} options.comment a comment with a street address
 * @param {boolean} options.iptc a Photoshop/IPTC block
 * @param {boolean} options.icc a color profile (kept by the cleaning)
 * @param {string} options.xmpText an XMP block with this text instead (anti-swap round 2 tests)
 * @param {boolean} options.app11 a content credentials (C2PA "JUMBF") block
 * @param {number} options.width written into the frame header (the picture stays 16 by 16)
 * @param {number} options.height
 */
const makeJpeg = (options = {}) => {
  const {
    exif = {},
    xmp = false,
    xmpText = null,
    app11 = false,
    comment = false,
    iptc = false,
    icc = false,
    width,
    height,
  } = options;
  const base = fromBase64(BASE_JPEG_BASE64);
  // The base is: FF D8, the JFIF part (20 bytes), then tables, frame and image data
  const app0End = 2 + 2 + ((base[4] << 8) | base[5]);
  const added = [];
  if (exif) {
    added.push(segment(0xe1, [...ascii('Exif\0\0'), ...makeTiff(exif)]));
  }
  if (xmp) {
    added.push(
      segment(0xe1, [
        ...ascii('http://ns.adobe.com/xap/1.0/\0'),
        ...ascii('<x:xmpmeta><rdf:Description exif:GPSLatitude="37,46.5N"/></x:xmpmeta>'),
      ])
    );
  }
  if (xmpText) {
    added.push(segment(0xe1, [...ascii('http://ns.adobe.com/xap/1.0/\0'), ...ascii(xmpText)]));
  }
  if (app11) {
    added.push(segment(0xeb, [...ascii('JP'), 0, 1, 0, 0, 0, 1, ...ascii('jumbc2pa')]));
  }
  if (icc) {
    added.push(segment(0xe2, [...ascii('ICC_PROFILE\0'), 1, 1, ...ascii('fake profile bytes')]));
  }
  if (iptc) {
    added.push(segment(0xed, ascii('Photoshop 3.0\0 8BIM city: Springfield')));
  }
  if (comment) {
    added.push(segment(0xfe, ascii('Shot at 12 Example Street')));
  }
  const out = join([base.subarray(0, app0End), ...added, base.subarray(app0End)]);
  if (width || height) {
    // Find the frame header (FF C0) and write the size into it
    for (let i = 2; i < out.length - 9; i += 1) {
      if (out[i] === 0xff && out[i + 1] === 0xc0) {
        const h = height || 16;
        const w = width || 16;
        out[i + 5] = (h >> 8) & 255;
        out[i + 6] = h & 255;
        out[i + 7] = (w >> 8) & 255;
        out[i + 8] = w & 255;
        break;
      }
    }
  }
  return out;
};

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return c >>> 0;
});
const crc32 = bytes => {
  let c = 0xffffffff;
  bytes.forEach(b => {
    c = CRC_TABLE[(c ^ b) & 255] ^ (c >>> 8);
  });
  return (c ^ 0xffffffff) >>> 0;
};

const pngChunk = (type, data) => {
  const body = [...ascii(type), ...data];
  const crc = crc32(body);
  const n = data.length;
  return Uint8Array.from([
    (n >>> 24) & 255,
    (n >> 16) & 255,
    (n >> 8) & 255,
    n & 255,
    ...body,
    (crc >>> 24) & 255,
    (crc >> 16) & 255,
    (crc >> 8) & 255,
    crc & 255,
  ]);
};

/**
 * A PNG with an EXIF part (with a location) and a text part, unless switched off.
 */
const makePng = ({ exif = {}, text = true } = {}) => {
  const base = fromBase64(BASE_PNG_BASE64);
  // Signature (8) and the IHDR part (25) come first
  const headEnd = 8 + 25;
  const added = [];
  if (exif) {
    added.push(pngChunk('eXIf', Array.from(makeTiff(exif))));
  }
  if (text) {
    added.push(pngChunk('tEXt', ascii('Comment\0Taken at 12 Example Street')));
  }
  return join([base.subarray(0, headEnd), ...added, base.subarray(headEnd)]);
};

module.exports = {
  makeJpeg,
  makePng,
  makeTiff,
  BASE_JPEG_BASE64,
  BASE_PNG_BASE64,
};
