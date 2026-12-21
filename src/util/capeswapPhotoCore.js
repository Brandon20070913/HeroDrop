/**
 * CapeSwap: "Add all your photos at once". The rules, with nothing that needs a browser, so the
 * website, the server and the tests share them.
 *
 * - Reading a photo file: what kind it is, when it was taken, how it is turned, and whether it
 *   holds a location.
 * - Taking out the location and camera details (EXIF, XMP, IPTC, comments) without changing a
 *   single pixel.
 * - Matching a photo's file or folder name to a draft's eBay item number or custom label.
 * - Grouping photos that were taken together.
 * - The sorting board: which photo is in which draft, in what order.
 *
 * It is a plain "module.exports" file with no imports, like heroDropPromoCore.js, so the server
 * can read it without a build step.
 */

// ================ Limits ================ //

// Photos a seller can add in one go
const PHOTOS_PER_BATCH = 300;
// Photos of one group that the AI sees, and their size in pixels on the longest side
const AI_PHOTOS_PER_GROUP = 2;
const AI_PHOTO_LONGEST_SIDE = 512;
// A group of photos taken together is never longer than this
const MAX_GROUP_SIZE = 10;
// Sharetribe takes photos of up to 20 MB
const MAX_UPLOAD_BYTES = 20 * 1000 * 1000;

// ================ Reading bytes ================ //

const u16be = (b, i) => (b[i] << 8) | b[i + 1];
const u32be = (b, i) => b[i] * 0x1000000 + ((b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]);

const ascii = (b, start, length) => {
  let text = '';
  const end = Math.min(b.length, start + length);
  for (let i = start; i < end; i += 1) {
    text += String.fromCharCode(b[i]);
  }
  return text;
};

const hasTextAt = (b, at, text) => ascii(b, at, text.length) === text;

// Where a run of bytes first appears in the file, or -1
const indexOfText = (b, text, from = 0) => {
  const first = text.charCodeAt(0);
  const last = b.length - text.length;
  for (let i = from; i <= last; i += 1) {
    if (b[i] === first) {
      let same = true;
      for (let j = 1; j < text.length; j += 1) {
        if (b[i + j] !== text.charCodeAt(j)) {
          same = false;
          break;
        }
      }
      if (same) {
        return i;
      }
    }
  }
  return -1;
};

/**
 * What kind of image the bytes are, from their first bytes (not the file name).
 *
 * @param {Uint8Array} bytes
 * @returns {'jpeg'|'png'|'gif'|'webp'|'heic'|'avif'|'unknown'}
 */
const photoKind = bytes => {
  if (!bytes || bytes.length < 12) {
    return 'unknown';
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }
  if (bytes[0] === 0x89 && hasTextAt(bytes, 1, 'PNG\r\n\x1a\n')) {
    return 'png';
  }
  if (hasTextAt(bytes, 0, 'GIF8')) {
    return 'gif';
  }
  if (hasTextAt(bytes, 0, 'RIFF') && hasTextAt(bytes, 8, 'WEBP')) {
    return 'webp';
  }
  if (hasTextAt(bytes, 4, 'ftyp')) {
    const brand = ascii(bytes, 8, 4);
    if (/^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(brand)) {
      return 'heic';
    }
    if (/^avi[fs]$/.test(brand)) {
      return 'avif';
    }
  }
  return 'unknown';
};

// ================ JPEG ================ //

/**
 * A JPEG's parts before the image data, and where the image data starts.
 *
 * @returns {{ segments: Array<{ marker, start, end, dataStart }>, scanStart: number }|null}
 *   null when the bytes are not a JPEG that can be read
 */
const jpegSegments = bytes => {
  if (photoKind(bytes) !== 'jpeg') {
    return null;
  }
  const segments = [];
  let i = 2;
  while (i + 1 < bytes.length) {
    if (bytes[i] !== 0xff) {
      return null;
    }
    // Some files put extra 0xFF bytes before a marker
    while (bytes[i + 1] === 0xff && i + 2 < bytes.length) {
      i += 1;
    }
    const marker = bytes[i + 1];
    if (marker === 0xda || marker === 0xd9) {
      // The image data (or the end) starts here: everything from here on is copied as it is
      return { segments, scanStart: i };
    }
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      i += 2;
      continue;
    }
    if (i + 4 > bytes.length) {
      return null;
    }
    const length = u16be(bytes, i + 2);
    if (length < 2 || i + 2 + length > bytes.length) {
      return null;
    }
    segments.push({ marker, start: i, end: i + 2 + length, dataStart: i + 4 });
    i += 2 + length;
  }
  return null;
};

/**
 * What one JPEG part holds.
 *
 * @returns {string} 'image' for the parts the picture needs (tables, size), 'jfif', 'icc'
 *   (colors) and 'adobe' (color mode), which are kept; 'exif', 'xmp', 'iptc', 'comment' or
 *   'app<n>', which are taken out
 */
const jpegSegmentName = (bytes, segment) => {
  const { marker, dataStart } = segment;
  if (marker === 0xe0) {
    return hasTextAt(bytes, dataStart, 'JFIF\0') || hasTextAt(bytes, dataStart, 'JFXX\0')
      ? 'jfif'
      : 'app0';
  }
  if (marker === 0xe1) {
    if (hasTextAt(bytes, dataStart, 'Exif\0')) {
      return 'exif';
    }
    return hasTextAt(bytes, dataStart, 'http://ns.adobe.com/') ? 'xmp' : 'app1';
  }
  if (marker === 0xe2) {
    return hasTextAt(bytes, dataStart, 'ICC_PROFILE\0') ? 'icc' : 'app2';
  }
  if (marker === 0xed) {
    return 'iptc';
  }
  if (marker === 0xee) {
    return hasTextAt(bytes, dataStart, 'Adobe') ? 'adobe' : 'app14';
  }
  if (marker >= 0xe0 && marker <= 0xef) {
    return `app${marker - 0xe0}`;
  }
  if (marker === 0xfe) {
    return 'comment';
  }
  return 'image';
};

const KEPT_JPEG_PARTS = ['image', 'jfif', 'icc', 'adobe'];

// ================ PNG ================ //

const pngChunks = bytes => {
  if (photoKind(bytes) !== 'png') {
    return null;
  }
  const chunks = [];
  let i = 8;
  while (i + 12 <= bytes.length) {
    const length = u32be(bytes, i);
    const type = ascii(bytes, i + 4, 4);
    const end = i + 12 + length;
    if (end > bytes.length) {
      return null;
    }
    chunks.push({ type, start: i, end, dataStart: i + 8, dataEnd: i + 8 + length });
    i = end;
    if (type === 'IEND') {
      return chunks;
    }
  }
  return chunks.length ? chunks : null;
};

// PNG parts that hold camera details, text (which can hold a place or a name) or a date
const PNG_DETAIL_CHUNKS = ['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME'];

// ================ EXIF ================ //

// "2026:11:02 10:14:09" => a time in milliseconds. The camera's clock has no time zone, so the
// number is only used to compare photos with each other.
const parseExifDate = text => {
  const match = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(`${text || ''}`);
  if (!match) {
    return null;
  }
  const [year, month, day, hour, minute, second] = match.slice(1).map(Number);
  if (year < 1990 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  return Date.UTC(year, month - 1, day, hour, minute, second);
};

/**
 * Reads the EXIF block (a TIFF structure) for the three things this feature needs.
 *
 * @param {Uint8Array} b the file
 * @param {number} start where the TIFF header starts
 * @param {number} end where the block ends
 * @returns {{ orientation: number, takenAt: number|null, hasLocation: boolean }|null}
 */
const readTiff = (b, start, end) => {
  const little = b[start] === 0x49 && b[start + 1] === 0x49;
  const big = b[start] === 0x4d && b[start + 1] === 0x4d;
  if (!little && !big) {
    return null;
  }
  const u16 = i => {
    if (i < start || i + 2 > end) {
      return 0;
    }
    return little ? b[i] | (b[i + 1] << 8) : u16be(b, i);
  };
  const u32 = i => {
    if (i < start || i + 4 > end) {
      return 0;
    }
    return little
      ? (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16)) + b[i + 3] * 0x1000000
      : u32be(b, i);
  };
  if (u16(start + 2) !== 42) {
    return null;
  }
  const entriesAt = offset => {
    const at = start + offset;
    if (offset < 8 || at + 2 > end) {
      return [];
    }
    const count = Math.min(u16(at), 1000);
    const entries = [];
    for (let n = 0; n < count; n += 1) {
      const e = at + 2 + n * 12;
      if (e + 12 > end) {
        break;
      }
      entries.push({ tag: u16(e), type: u16(e + 2), count: u32(e + 4), valueAt: e + 8 });
    }
    return entries;
  };
  const find = (entries, tag) => entries.find(e => e.tag === tag);
  const textOf = entry => {
    if (!entry || entry.count > 64) {
      return null;
    }
    const at = entry.count <= 4 ? entry.valueAt : start + u32(entry.valueAt);
    return at + entry.count <= end ? ascii(b, at, entry.count) : null;
  };

  const ifd0 = entriesAt(u32(start + 4));
  const orientationEntry = find(ifd0, 0x0112);
  const orientation = orientationEntry ? u16(orientationEntry.valueAt) : 1;
  const exifPointer = find(ifd0, 0x8769);
  const gpsPointer = find(ifd0, 0x8825);
  const exifIfd = exifPointer ? entriesAt(u32(exifPointer.valueAt)) : [];
  const gpsIfd = gpsPointer ? entriesAt(u32(gpsPointer.valueAt)) : [];
  // When the photo was taken; else when it was saved
  const taken = find(exifIfd, 0x9003) || find(exifIfd, 0x9004) || find(ifd0, 0x0132);

  // Anti-swap round 2 (claim photos): the camera and the program that last saved the file, as
  // the file says them. Only readOriginalDetails uses these.
  const cleanText = entry => {
    const text = textOf(entry);
    return text ? text.replace(/\0+$/, '').trim() || null : null;
  };

  return {
    orientation: orientation >= 1 && orientation <= 8 ? orientation : 1,
    takenAt: parseExifDate(textOf(taken)),
    // Latitude or longitude (GPS tags 1 to 4), or any GPS block at all
    hasLocation: !!gpsPointer || gpsIfd.some(e => e.tag >= 1 && e.tag <= 4),
    make: cleanText(find(ifd0, 0x010f)),
    model: cleanText(find(ifd0, 0x0110)),
    software: cleanText(find(ifd0, 0x0131)),
    takenText: cleanText(find(exifIfd, 0x9003)),
    savedText: cleanText(find(ifd0, 0x0132)),
  };
};

/**
 * What a photo file says about itself. Only the start of a file is needed for JPEG (the camera
 * details are always near the start).
 *
 * @param {Uint8Array} bytes the file, or its first 256 KB
 * @returns {{ kind, orientation: number, takenAt: number|null, hasLocation: boolean|null,
 *   details: Array<string> }} hasLocation is null when the kind can't be read here. details
 *   lists the kinds of details found (exif, xmp, iptc, comment, text ...)
 */
const readPhotoInfo = bytes => {
  const kind = photoKind(bytes);
  const info = { kind, orientation: 1, takenAt: null, hasLocation: null, details: [] };
  if (kind === 'jpeg') {
    // A start of a file can end in the middle of the image data: read what is there
    const read = jpegSegments(bytes) || jpegSegmentsSoFar(bytes);
    info.hasLocation = false;
    read.segments.forEach(segment => {
      const name = jpegSegmentName(bytes, segment);
      if (!KEPT_JPEG_PARTS.includes(name)) {
        info.details.push(name);
      }
      if (name === 'exif') {
        const tiff = readTiff(bytes, segment.dataStart + 6, segment.end);
        if (tiff) {
          info.orientation = tiff.orientation;
          info.takenAt = tiff.takenAt;
          info.hasLocation = info.hasLocation || tiff.hasLocation;
        }
      }
      if (name === 'xmp' && indexOfText(bytes.subarray(segment.start, segment.end), 'GPS') >= 0) {
        info.hasLocation = true;
      }
    });
  } else if (kind === 'png') {
    const chunks = pngChunks(bytes) || [];
    info.hasLocation = false;
    chunks.forEach(chunk => {
      if (PNG_DETAIL_CHUNKS.includes(chunk.type)) {
        info.details.push(chunk.type === 'eXIf' ? 'exif' : 'text');
      }
      if (chunk.type === 'eXIf') {
        const tiff = readTiff(bytes, chunk.dataStart, chunk.dataEnd);
        if (tiff) {
          info.orientation = tiff.orientation;
          info.takenAt = tiff.takenAt;
          info.hasLocation = info.hasLocation || tiff.hasLocation;
        }
      }
    });
  }
  return info;
};

// ================ Anti-swap round 2: what an original claim photo says about itself ================ //

const XMP_TOOL = /<?xmp:CreatorTool(?:="([^"]{1,80})"|>([^<]{1,80})<)/;
// IPTC's "digital source type" for pictures made or changed by an AI
const AI_SOURCE = /trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia|algorithmicMedia/;
const short = text => (typeof text === 'string' && text ? text.slice(0, 80) : null);

const readXmpText = text => {
  const tool = XMP_TOOL.exec(text);
  return {
    editedBy: tool ? short(tool[1] || tool[2]) : null,
    aiSource: AI_SOURCE.test(text),
    c2pa: /c2pa/i.test(text),
  };
};

/**
 * What a photo file says about the camera and any program that changed it: kept with a claim
 * photo so CapeSwap can look at it if the photo is questioned. Nothing here decides anything.
 *
 *   make, model     the camera, as the file says it
 *   software        the program that last saved it (a phone's camera app, or an editor)
 *   editedBy        the XMP "creator tool", when there is one
 *   takenText       when it was taken, the camera's clock, as written in the file
 *   savedText       when it was last saved, as written in the file
 *   hasLocation     whether it holds a place (the place itself is never kept)
 *   aiSource        it says it was made or changed by an AI (IPTC digital source type)
 *   c2pa            it carries a content credentials record (C2PA), which AI tools and some
 *                   cameras add
 *   details         the kinds of details found (exif, xmp, iptc ...)
 *
 * @param {Uint8Array} bytes the file, or its first 256 KB
 * @returns {Object} the fields above; null where the file doesn't say, or can't be read here
 *   (HEIC and other kinds)
 */
const readOriginalDetails = bytes => {
  const info = readPhotoInfo(bytes);
  const out = {
    kind: info.kind,
    make: null,
    model: null,
    software: null,
    editedBy: null,
    takenText: null,
    savedText: null,
    hasLocation: info.hasLocation,
    aiSource: false,
    c2pa: false,
    details: info.details,
  };
  const fromTiff = tiff => {
    if (tiff) {
      out.make = short(tiff.make);
      out.model = short(tiff.model);
      out.software = short(tiff.software);
      out.takenText = short(tiff.takenText);
      out.savedText = short(tiff.savedText);
    }
  };
  const fromXmp = text => {
    const xmp = readXmpText(text);
    out.editedBy = out.editedBy || xmp.editedBy;
    out.aiSource = out.aiSource || xmp.aiSource;
    out.c2pa = out.c2pa || xmp.c2pa;
  };
  if (info.kind === 'jpeg') {
    const read = jpegSegments(bytes) || jpegSegmentsSoFar(bytes);
    read.segments.forEach(segment => {
      const name = jpegSegmentName(bytes, segment);
      if (name === 'exif') {
        fromTiff(readTiff(bytes, segment.dataStart + 6, segment.end));
      } else if (name === 'xmp') {
        fromXmp(ascii(bytes, segment.dataStart, segment.end - segment.dataStart));
      } else if (name === 'app11') {
        // Content credentials (C2PA) travel in APP11 "JUMBF" boxes
        const text = ascii(
          bytes,
          segment.dataStart,
          Math.min(256, segment.end - segment.dataStart)
        );
        out.c2pa = out.c2pa || /jumb|c2pa/i.test(text);
      }
    });
  } else if (info.kind === 'png') {
    (pngChunks(bytes) || []).forEach(chunk => {
      if (chunk.type === 'eXIf') {
        fromTiff(readTiff(bytes, chunk.dataStart, chunk.dataEnd));
      } else if (chunk.type === 'iTXt' || chunk.type === 'tEXt') {
        fromXmp(ascii(bytes, chunk.dataStart, Math.min(65536, chunk.dataEnd - chunk.dataStart)));
      } else if (chunk.type === 'caBX') {
        out.c2pa = true;
      }
    });
  }
  return out;
};

// For the start of a file only: the parts read before the bytes ran out
const jpegSegmentsSoFar = bytes => {
  const segments = [];
  let i = 2;
  while (i + 4 <= bytes.length && bytes[i] === 0xff) {
    const marker = bytes[i + 1];
    if (marker === 0xda || marker === 0xd9) {
      break;
    }
    const length = u16be(bytes, i + 2);
    if (length < 2 || i + 2 + length > bytes.length) {
      break;
    }
    segments.push({ marker, start: i, end: i + 2 + length, dataStart: i + 4 });
    i += 2 + length;
  }
  return { segments, scanStart: i };
};

/**
 * Takes the camera details out of a JPEG or PNG without touching the picture: for JPEG the EXIF
 * (camera, date, location, the small preview), XMP, IPTC and comments; for PNG the EXIF and
 * text parts. The colors (ICC profile) are kept.
 *
 * It does not turn the picture. A photo whose EXIF says "turn me" (orientation 2 to 8) would
 * show the wrong way round without it, so such photos are redrawn by the browser instead (see
 * src/util/capeswapPhotos.js).
 *
 * @param {Uint8Array} bytes the whole file
 * @returns {{ bytes: Uint8Array, removed: Array<string> }|null} null when the file can't be read
 */
const stripPhotoDetails = bytes => {
  const kind = photoKind(bytes);
  if (kind === 'jpeg') {
    const read = jpegSegments(bytes);
    if (!read) {
      return null;
    }
    const kept = [];
    const removed = [];
    read.segments.forEach(segment => {
      const name = jpegSegmentName(bytes, segment);
      if (KEPT_JPEG_PARTS.includes(name)) {
        kept.push(segment);
      } else {
        removed.push(name);
      }
    });
    const size =
      2 + kept.reduce((n, s) => n + s.end - s.start, 0) + (bytes.length - read.scanStart);
    const out = new Uint8Array(size);
    out[0] = 0xff;
    out[1] = 0xd8;
    let at = 2;
    kept.forEach(s => {
      out.set(bytes.subarray(s.start, s.end), at);
      at += s.end - s.start;
    });
    out.set(bytes.subarray(read.scanStart), at);
    return { bytes: out, removed };
  }
  if (kind === 'png') {
    const chunks = pngChunks(bytes);
    if (!chunks) {
      return null;
    }
    const kept = chunks.filter(c => !PNG_DETAIL_CHUNKS.includes(c.type));
    const removed = chunks.filter(c => PNG_DETAIL_CHUNKS.includes(c.type)).map(c => c.type);
    const size = 8 + kept.reduce((n, c) => n + c.end - c.start, 0);
    const out = new Uint8Array(size);
    out.set(bytes.subarray(0, 8), 0);
    let at = 8;
    kept.forEach(c => {
      out.set(bytes.subarray(c.start, c.end), at);
      at += c.end - c.start;
    });
    return { bytes: out, removed };
  }
  return null;
};

/**
 * The details still in a file, checked over the whole file. An empty list means it is clean.
 * A kind that can't be checked here (HEIC, WebP ...) answers ['unchecked'].
 *
 * @param {Uint8Array} bytes the whole file
 * @returns {Array<string>}
 */
const detailsLeft = bytes => {
  const kind = photoKind(bytes);
  if (kind === 'jpeg') {
    const read = jpegSegments(bytes);
    if (!read) {
      return ['unchecked'];
    }
    const found = read.segments
      .map(segment => jpegSegmentName(bytes, segment))
      .filter(name => !KEPT_JPEG_PARTS.includes(name));
    // Belt and braces: no EXIF or XMP block anywhere, even after the image data starts
    if (indexOfText(bytes, 'Exif\0\0') >= 0) {
      found.push('exif');
    }
    if (indexOfText(bytes, 'http://ns.adobe.com/xap') >= 0) {
      found.push('xmp');
    }
    return [...new Set(found)];
  }
  if (kind === 'png') {
    const chunks = pngChunks(bytes);
    if (!chunks) {
      return ['unchecked'];
    }
    return [...new Set(chunks.filter(c => PNG_DETAIL_CHUNKS.includes(c.type)).map(c => c.type))];
  }
  return ['unchecked'];
};

/**
 * A JPEG's width and height, from its frame header.
 *
 * @returns {{ width: number, height: number }|null}
 */
const jpegSize = bytes => {
  const read = jpegSegments(bytes);
  if (!read) {
    return null;
  }
  const frame = read.segments.find(
    s =>
      s.marker >= 0xc0 &&
      s.marker <= 0xcf &&
      s.marker !== 0xc4 &&
      s.marker !== 0xc8 &&
      s.marker !== 0xcc
  );
  if (!frame || frame.dataStart + 5 > frame.end) {
    return null;
  }
  return { height: u16be(bytes, frame.dataStart + 1), width: u16be(bytes, frame.dataStart + 3) };
};

// ================ Matching by name ================ //

// "ML Spidey_01 front.JPG" => "ml-spidey-01-front"
const nameToken = text =>
  `${text || ''}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const withoutExtension = name => `${name || ''}`.replace(/\.[a-z0-9]{2,5}$/i, '');

/**
 * The names a draft can be found by in a file or folder name: its eBay item number, and its
 * custom label (SKU) when that is distinctive enough. A label shared by two drafts is left out.
 *
 * @param {Array<{ id, itemNumber?, customLabel? }>} drafts
 * @returns {Array<{ draftId, kind: 'number'|'label', key: string }>}
 */
const draftNameKeys = drafts => {
  const keys = [];
  (drafts || []).forEach(draft => {
    const number = `${draft.itemNumber || ''}`.trim();
    if (/^\d{9,15}$/.test(number)) {
      keys.push({ draftId: draft.id, kind: 'number', key: number });
    }
    const label = nameToken(draft.customLabel);
    const hasDigit = /\d/.test(label);
    const allDigits = /^[0-9-]+$/.test(label);
    // "1" or "LEGO" would match far too many photos; "ML-SPIDEY-01" or "HP-WAND-HG" will not
    const distinctive =
      label.length >= 5 &&
      (allDigits
        ? label.replace(/-/g, '').length >= 6
        : hasDigit || label.includes('-') || label.length >= 8);
    if (distinctive) {
      keys.push({ draftId: draft.id, kind: 'label', key: label });
    }
  });
  // A key that points to more than one draft can't decide anything
  const owners = new Map();
  keys.forEach(k => {
    const id = `${k.kind}:${k.key}`;
    owners.set(id, new Set([...(owners.get(id) || []), k.draftId]));
  });
  return keys.filter(k => owners.get(`${k.kind}:${k.key}`).size === 1);
};

const nameHasKey = (rawName, token, key) => {
  if (key.kind === 'number') {
    return new RegExp(`(^|[^0-9])${key.key}([^0-9]|$)`).test(`${rawName}`);
  }
  return new RegExp(`(^|-)${key.key}(-|$)`).test(token);
};

/**
 * The draft a photo's file name (or the folder it is in) names, or null. The file name is looked
 * at first, then the folders from the nearest one out. A name that fits two drafts decides
 * nothing.
 *
 * @param {string} path the file name, or its path inside the folder that was added
 *   ("ML-SPIDEY-01/IMG_2041.jpg")
 * @param {Array} keys from draftNameKeys
 * @returns {string|null} the draft's ID
 */
const matchByName = (path, keys) => {
  if (!keys || keys.length === 0) {
    return null;
  }
  const parts = `${path || ''}`.split(/[\\/]/).filter(Boolean);
  const fileName = withoutExtension(parts.pop() || '');
  const places = [fileName, ...parts.reverse()];
  for (let i = 0; i < places.length; i += 1) {
    const raw = places[i].toLowerCase();
    const token = nameToken(raw);
    const found = [...new Set(keys.filter(k => nameHasKey(raw, token, k)).map(k => k.draftId))];
    if (found.length === 1) {
      return found[0];
    }
    if (found.length > 1) {
      return null;
    }
  }
  return null;
};

// ================ Grouping ================ //

// Bits that differ between two 64-bit look prints ("0101...")
const hashDistance = (a, b) => {
  if (!a || !b || a.length !== b.length) {
    return 64;
  }
  let d = 0;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      d += 1;
    }
  }
  return d;
};

// How much two color mixes overlap: 1 is the same mix, 0 nothing in common
const colorMatch = (a, b) => {
  if (!a || !b || a.length !== b.length) {
    return 0;
  }
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    sum += Math.min(a[i], b[i]);
  }
  return sum;
};

/**
 * How alike two photos look, from their small prints (see capeswapPhotos.js).
 *
 * @returns {'same'|'alike'|'different'|'unknown'}
 */
const lookAlike = (a, b) => {
  if (!a?.look || !b?.look) {
    return 'unknown';
  }
  const distance = hashDistance(a.look.hash, b.look.hash);
  const colors = colorMatch(a.look.colors, b.look.colors);
  if (distance <= 6 && colors >= 0.85) {
    return 'same';
  }
  if (distance <= 18 || (colors >= 0.8 && distance <= 26)) {
    return 'alike';
  }
  if (colors < 0.45 && distance > 26) {
    return 'different';
  }
  return 'unknown';
};

// Seconds between two photos when their times can be compared, else null
const secondsApart = (a, b) => {
  if (a.takenAt == null || b.takenAt == null || a.timeSource !== b.timeSource) {
    return null;
  }
  return Math.abs(b.takenAt - a.takenAt) / 1000;
};

// The longest pause between two shots of one item when the photos only look alike. (In a test
// run, a seller's next item shot on the same backdrop 111 seconds later looked alike enough.)
const ALIKE_WITHIN_SECONDS = 60;

/**
 * Were these two photos, side by side in time, taken of the same item? Cautious on purpose: a
 * group that wrongly holds two items would put photos in the wrong draft, while a group split in
 * two only costs one more look.
 */
const takenTogether = (a, b) => {
  const seconds = secondsApart(a, b);
  const look = lookAlike(a, b);
  const alike = look === 'alike' || look === 'same';
  // No usable time: only near copies of each other go together. (With a time, looks alone are
  // not enough: a seller who shoots every item on the same backdrop gets photos that look alike
  // across items.)
  if (seconds == null) {
    return look === 'same';
  }
  // The camera's own clock: close in time is enough, unless they look nothing alike
  if (a.timeSource === 'camera') {
    return (seconds <= 20 && look !== 'different') || (seconds <= ALIKE_WITHIN_SECONDS && alike);
  }
  // The file's date can be the day it was copied, so it must look alike as well
  return seconds <= ALIKE_WITHIN_SECONDS && alike;
};

const byTimeThenName = (a, b) => {
  const ta = a.takenAt == null ? Infinity : a.takenAt;
  const tb = b.takenAt == null ? Infinity : b.takenAt;
  if (ta !== tb) {
    return ta - tb;
  }
  return `${a.path || a.name || ''}`.localeCompare(`${b.path || b.name || ''}`, 'en', {
    numeric: true,
    sensitivity: 'base',
  });
};

/**
 * File dates are no use when the photos were all copied at once: then most of them are within a
 * second of each other. In that case they are not used at all (the camera's own dates still are).
 */
const ignoreCopiedFileDates = photos => {
  const fileTimes = photos
    .filter(p => p.timeSource === 'file' && p.takenAt != null)
    .map(p => p.takenAt)
    .sort((a, b) => a - b);
  if (fileTimes.length < 4) {
    return photos;
  }
  const gaps = fileTimes.slice(1).map((t, i) => t - fileTimes[i]);
  const tiny = gaps.filter(g => g < 1000).length;
  if (tiny / gaps.length < 0.5) {
    return photos;
  }
  return photos.map(p => (p.timeSource === 'file' ? { ...p, takenAt: null, timeSource: null } : p));
};

// Splits a run longer than MAX_GROUP_SIZE where the photos are furthest apart
const splitLongRun = run => {
  if (run.length <= MAX_GROUP_SIZE) {
    return [run];
  }
  let cut = Math.floor(run.length / 2);
  let widest = -1;
  for (let i = 1; i < run.length; i += 1) {
    const seconds = secondsApart(run[i - 1], run[i]);
    const distance =
      run[i - 1].look && run[i].look ? hashDistance(run[i - 1].look.hash, run[i].look.hash) : 0;
    // A time gap counts most; when there is none, how different they look
    const width = (seconds == null ? 0 : seconds * 100) + distance;
    if (width > widest) {
      widest = width;
      cut = i;
    }
  }
  return [...splitLongRun(run.slice(0, cut)), ...splitLongRun(run.slice(cut))];
};

/**
 * Puts photos taken together (close in time, or looking alike) into groups, in the order they
 * were taken.
 *
 * @param {Array<{ id, name?, path?, takenAt?: number, timeSource?: 'camera'|'file'|null,
 *   look?: { hash: string, colors: Array<number> } }>} photos
 * @returns {Array<{ id: string, photoIds: Array<string> }>}
 */
const groupPhotos = photos => {
  const sorted = ignoreCopiedFileDates(photos || []).sort(byTimeThenName);
  const runs = [];
  sorted.forEach((photo, i) => {
    if (i > 0 && takenTogether(sorted[i - 1], photo)) {
      runs[runs.length - 1].push(photo);
    } else {
      runs.push([photo]);
    }
  });
  return runs
    .reduce((all, run) => [...all, ...splitLongRun(run)], [])
    .map((run, i) => ({ id: `g${i + 1}`, photoIds: run.map(p => p.id) }));
};

/**
 * The photos of a group the AI looks at: the first and the last one taken. If a group wrongly
 * holds two items, these two are the most likely to show both, and the AI then says so.
 */
const photosForAi = photoIds =>
  photoIds.length <= 1 ? [...photoIds] : [photoIds[0], photoIds[photoIds.length - 1]];

/**
 * Splits a group in two, for a second look when the AI said its first and last photo show
 * different items. It splits at the longest pause between two shots, where the seller most
 * likely moved to the next item; without the camera's times, at the middle.
 *
 * @param {Object} group { id, photoIds } in the order taken
 * @param {Object} cameraTimes photo id => time taken by the camera (ms), when known
 */
const splitGroup = (group, cameraTimes = {}) => {
  const ids = group.photoIds;
  const middle = ids.length / 2;
  let cut = Math.ceil(middle);
  const times = ids.map(id => cameraTimes[id]);
  if (ids.length > 2 && times.every(t => typeof t === 'number')) {
    let longest = -1;
    for (let i = 1; i < ids.length; i += 1) {
      const pause = times[i] - times[i - 1];
      const nearerMiddle = Math.abs(i - middle) < Math.abs(cut - middle);
      if (pause > longest || (pause === longest && nearerMiddle)) {
        longest = pause;
        cut = i;
      }
    }
  }
  return [
    { id: `${group.id}a`, photoIds: ids.slice(0, cut), split: true },
    { id: `${group.id}b`, photoIds: ids.slice(cut), split: true },
  ].filter(g => g.photoIds.length > 0);
};

/**
 * How good a photo is as a main photo, from 0 to 1: sharp, well lit, and taken first in its
 * group (sellers usually start with the front of the item or the box). Worked out on the
 * seller's own device: this is not sent to the AI.
 *
 * @param {Object} quality { sharpness: 0..1, brightness: 0..255, firstInGroup: boolean }
 */
const mainPhotoScore = ({ sharpness = 0, brightness = 128, firstInGroup = false } = {}) => {
  const light = 1 - Math.min(1, Math.abs(brightness - 140) / 110);
  return Math.round((0.55 * sharpness + 0.3 * light + (firstInGroup ? 0.15 : 0)) * 1000) / 1000;
};

// ================ The sorting board ================ //
//
// board = {
//   order: [draftId ...]                        the drafts, in the order they are shown
//   drafts: { [draftId]: [photoId ...] }        the first photo is the main photo
//   unsorted: [photoId ...]
//   photos: { [photoId]: { how, hint, note } }
// }
// how: 'name' (file name), 'group' (taken with a photo named for the draft), 'ai-high',
//   'ai-medium', 'hand' (moved by the seller), or null in Unsorted
// hint: a draft the AI thought it might be, with low confidence (Unsorted only)
// note: why a photo is in Unsorted: 'unreadable', 'full', 'ai-failed', 'ai-off', 'ai-limit',
//   'not-sure', 'no-match'

const UNSORTED = 'unsorted';

/**
 * A new board.
 *
 * @param {Array<string>} draftIds
 * @param {Array<string>} photoIds all in Unsorted to start with
 */
const createBoard = (draftIds = [], photoIds = []) => ({
  order: [...draftIds],
  drafts: draftIds.reduce((all, id) => ({ ...all, [id]: [] }), {}),
  unsorted: [...photoIds],
  photos: photoIds.reduce((all, id) => ({ ...all, [id]: { how: null } }), {}),
});

const placeOf = (board, photoId) => {
  if (board.unsorted.includes(photoId)) {
    return UNSORTED;
  }
  return board.order.find(d => board.drafts[d].includes(photoId)) || null;
};

const without = (list, ids) => list.filter(id => !ids.includes(id));

/**
 * Room left in a draft.
 *
 * @param {Object} board
 * @param {string} draftId
 * @param {Object?} room { [draftId]: photos it can still take }, from the site's photo limit
 *   (in Console) minus the photos the draft has. A draft not in it has no limit.
 */
const roomIn = (board, draftId, room) =>
  room && Number.isFinite(room[draftId])
    ? Math.max(0, room[draftId] - board.drafts[draftId].length)
    : Infinity;

/**
 * Puts photos into a draft (at the end, or at a place in its row), or back into Unsorted.
 * Photos that don't fit (the draft is full) stay where they were, or go to Unsorted marked
 * 'full'. Nothing is ever dropped.
 *
 * @param {Object} board
 * @param {Array<string>} photoIds
 * @param {string} target a draft ID or 'unsorted'
 * @param {Object?} options { how, index, room, hint, note }
 * @returns {Object} the new board
 */
const movePhotos = (board, photoIds, target, options = {}) => {
  const { how = 'hand', index, room, note = null } = options;
  const ids = (photoIds || []).filter(id => board.photos[id] && placeOf(board, id) !== null);
  if (ids.length === 0 || (target !== UNSORTED && !board.drafts[target])) {
    return board;
  }
  const next = {
    ...board,
    drafts: { ...board.drafts },
    unsorted: [...board.unsorted],
    photos: { ...board.photos },
  };
  // Take them out of wherever they are
  board.order.forEach(d => {
    if (board.drafts[d].some(id => ids.includes(id))) {
      next.drafts[d] = without(board.drafts[d], ids);
    }
  });
  next.unsorted = without(next.unsorted, ids);

  if (target === UNSORTED) {
    const at = Number.isInteger(index)
      ? Math.max(0, Math.min(index, next.unsorted.length))
      : next.unsorted.length;
    next.unsorted.splice(at, 0, ...ids);
    ids.forEach(id => {
      next.photos[id] = { how: null, hint: board.photos[id].hint || null, note };
    });
    return next;
  }

  const fits = Math.min(ids.length, roomIn(next, target, room));
  const going = ids.slice(0, fits);
  const staying = ids.slice(fits);
  const row = [...next.drafts[target]];
  const at = Number.isInteger(index) ? Math.max(0, Math.min(index, row.length)) : row.length;
  row.splice(at, 0, ...going);
  next.drafts[target] = row;
  going.forEach(id => {
    next.photos[id] = { how };
  });
  // Photos that don't fit go to Unsorted (from a draft they were already in, as well)
  staying.forEach(id => {
    next.unsorted.push(id);
    next.photos[id] = { how: null, note: 'full' };
  });
  return next;
};

/**
 * Moves one photo to a new place in its own draft's row (0 is the main photo).
 */
const reorderPhoto = (board, photoId, newIndex) => {
  const draftId = placeOf(board, photoId);
  if (!draftId || draftId === UNSORTED) {
    return board;
  }
  const row = without(board.drafts[draftId], [photoId]);
  const at = Math.max(0, Math.min(newIndex, row.length));
  row.splice(at, 0, photoId);
  return { ...board, drafts: { ...board.drafts, [draftId]: row } };
};

/**
 * Makes a photo its draft's main photo (the first one).
 */
const setMainPhoto = (board, photoId) => reorderPhoto(board, photoId, 0);

/**
 * Takes photos off the board: the seller doesn't want them. Only from Unsorted, so a photo in a
 * draft is never removed by mistake. The seller's own files are not touched.
 */
const removePhotos = (board, photoIds) => {
  const ids = (photoIds || []).filter(id => board.unsorted.includes(id));
  if (ids.length === 0) {
    return board;
  }
  const photos = { ...board.photos };
  ids.forEach(id => {
    delete photos[id];
  });
  return { ...board, unsorted: without(board.unsorted, ids), photos };
};

/**
 * Takes photos off the board once they have been added to their drafts on Sharetribe.
 */
const clearAddedPhotos = (board, photoIds) => {
  const ids = photoIds || [];
  const drafts = { ...board.drafts };
  board.order.forEach(d => {
    drafts[d] = without(board.drafts[d], ids);
  });
  const photos = { ...board.photos };
  ids.forEach(id => {
    delete photos[id];
  });
  return { ...board, drafts, unsorted: without(board.unsorted, ids), photos };
};

/**
 * Marks photos in Unsorted with why they are there, and the draft the AI thought it might be.
 */
const noteUnsorted = (board, photoIds, note, hint = null) => {
  const photos = { ...board.photos };
  (photoIds || []).forEach(id => {
    if (board.unsorted.includes(id)) {
      photos[id] = { how: null, note, hint };
    }
  });
  return { ...board, photos };
};

/**
 * Puts the best photo first in each draft the seller hasn't arranged yet.
 *
 * @param {Object} board
 * @param {Object} scores { [photoId]: mainPhotoScore }
 * @param {Array<string>} draftIds the drafts to arrange (those with no photos of their own yet)
 */
const suggestMainPhotos = (board, scores, draftIds) => {
  let next = board;
  (draftIds || []).forEach(draftId => {
    const row = next.drafts[draftId] || [];
    if (row.length < 2 || row.some(id => next.photos[id]?.how === 'hand')) {
      return;
    }
    const best = row.reduce((a, b) => ((scores[b] || 0) > (scores[a] || 0) ? b : a), row[0]);
    next = setMainPhoto(next, best);
  });
  return next;
};

const HOW_RANK = { 'ai-medium': 1, group: 2, 'ai-high': 3, name: 4, hand: 5 };

/**
 * How sure the board is about a draft's photos: the least sure of them, so a draft with one
 * "likely" photo says "check these".
 *
 * @returns {'ai-medium'|'group'|'ai-high'|'name'|'hand'|null}
 */
const draftSureness = (board, draftId) => {
  const hows = (board.drafts[draftId] || []).map(id => board.photos[id]?.how).filter(Boolean);
  if (hows.length === 0) {
    return null;
  }
  return hows.reduce((a, b) => ((HOW_RANK[b] || 0) < (HOW_RANK[a] || 0) ? b : a));
};

/**
 * Counts for the summary line.
 */
const boardCounts = board => {
  const withPhotos = board.order.filter(d => board.drafts[d].length > 0);
  return {
    placed: withPhotos.reduce((n, d) => n + board.drafts[d].length, 0),
    drafts: withPhotos.length,
    unsorted: board.unsorted.length,
  };
};

module.exports = {
  PHOTOS_PER_BATCH,
  AI_PHOTOS_PER_GROUP,
  AI_PHOTO_LONGEST_SIDE,
  MAX_GROUP_SIZE,
  MAX_UPLOAD_BYTES,
  UNSORTED,
  photoKind,
  readPhotoInfo,
  readOriginalDetails,
  stripPhotoDetails,
  detailsLeft,
  jpegSize,
  parseExifDate,
  nameToken,
  draftNameKeys,
  matchByName,
  hashDistance,
  colorMatch,
  lookAlike,
  takenTogether,
  groupPhotos,
  photosForAi,
  splitGroup,
  mainPhotoScore,
  createBoard,
  placeOf,
  movePhotos,
  reorderPhoto,
  setMainPhoto,
  removePhotos,
  clearAddedPhotos,
  noteUnsorted,
  suggestMainPhotos,
  draftSureness,
  boardCounts,
};
