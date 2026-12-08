/**
 * CapeSwap Reused photo catcher (feature 8): a visual fingerprint of a photo.
 *
 * The fingerprint is a "difference hash": the photo shrunk to 9 by 8 gray squares, and for
 * each row, whether each square is clearly brighter than the one to its left. 64 yes-or-no answers,
 * written as 16 hexadecimal characters. Two copies of the same photo give the same or nearly
 * the same fingerprint even when one was resized or saved again at another quality; different
 * photos differ in many of the 64 answers.
 *
 * Sharetribe serves listing photos as JPEG files. To shrink one without an image library, this
 * reads only the average brightness of each 8 by 8 block of pixels, which a JPEG file stores
 * directly (the "DC" value of the brightness channel). Nothing else is read: no colors, and
 * none of the information in the file's header, such as where the photo was taken.
 *
 * Works with baseline and progressive JPEG files. Anything else gives null (no fingerprint).
 */

const HASH_WIDTH = 9;
const HASH_HEIGHT = 8;

// A square counts as brighter than the one to its left only when it is brighter by more than
// this (on the 0 to 255 scale), so the small noise of a plain background never decides.
const TOLERANCE = 2;

// Photos with fewer clear differences than this (almost one flat color, or a tiny item on a
// plain background) give no fingerprint: they would look like each other.
const MIN_DIFFERENCES = 8;

// Two fingerprints this close or closer are the same photo (resized, saved again, a little
// brighter or cropped a little). Tried on Sharetribe's own photos: a smaller copy saved again
// at low quality was 1 to 5 apart; different photos are 20 or more apart.
const MATCH_DISTANCE = 8;

class JpegError extends Error {}

/**
 * A Huffman table for decoding, built as in the JPEG standard (annex F.2.2.3).
 */
const buildHuffman = (counts, symbols) => {
  const maxcode = new Int32Array(18).fill(-1);
  const valptr = new Int32Array(17);
  const mincode = new Int32Array(17);
  let code = 0;
  let k = 0;
  for (let l = 1; l <= 16; l += 1) {
    const n = counts[l - 1];
    if (n > 0) {
      valptr[l] = k;
      mincode[l] = code;
      code += n;
      k += n;
      maxcode[l] = code - 1;
    } else {
      maxcode[l] = -1;
    }
    code <<= 1;
  }
  maxcode[17] = 0x7fffffff;
  return { maxcode, valptr, mincode, symbols };
};

/**
 * Reads the bits of one scan, skipping stuffed bytes and stopping at a marker.
 */
const createBitReader = (data, start) => {
  let pos = start;
  let bitBuffer = 0;
  let bitCount = 0;
  let hitMarker = false;

  const readByte = () => {
    if (hitMarker || pos >= data.length) {
      return 0;
    }
    const byte = data[pos];
    if (byte === 0xff) {
      const next = data[pos + 1];
      if (next === 0x00) {
        pos += 2;
        return 0xff;
      }
      hitMarker = true;
      return 0;
    }
    pos += 1;
    return byte;
  };

  const readBit = () => {
    if (bitCount === 0) {
      bitBuffer = readByte();
      bitCount = 8;
    }
    bitCount -= 1;
    return (bitBuffer >> bitCount) & 1;
  };

  const receive = length => {
    let value = 0;
    for (let i = 0; i < length; i += 1) {
      value = (value << 1) | readBit();
    }
    return value;
  };

  const receiveExtend = length => {
    if (length === 0) {
      return 0;
    }
    if (length > 16) {
      throw new JpegError('bad length');
    }
    const value = receive(length);
    return value < 1 << (length - 1) ? value - (1 << length) + 1 : value;
  };

  const decode = table => {
    if (!table) {
      throw new JpegError('missing Huffman table');
    }
    let code = readBit();
    let l = 1;
    while (code > table.maxcode[l]) {
      code = (code << 1) | readBit();
      l += 1;
      if (l > 16) {
        throw new JpegError('bad Huffman code');
      }
    }
    return table.symbols[table.valptr[l] + code - table.mincode[l]];
  };

  // After a restart interval: drop the rest of the byte and step over the RSTn marker
  const restart = () => {
    bitCount = 0;
    hitMarker = false;
    while (pos < data.length - 1) {
      if (data[pos] === 0xff && data[pos + 1] >= 0xd0 && data[pos + 1] <= 0xd7) {
        pos += 2;
        return;
      }
      if (data[pos] === 0xff && data[pos + 1] !== 0x00 && data[pos + 1] !== 0xff) {
        return;
      }
      pos += 1;
    }
  };

  // Where the next marker starts, once the scan is read
  const end = () => {
    let p = pos;
    while (p < data.length - 1) {
      if (
        data[p] === 0xff &&
        data[p + 1] !== 0x00 &&
        !(data[p + 1] >= 0xd0 && data[p + 1] <= 0xd7)
      ) {
        if (data[p + 1] !== 0xff) {
          return p;
        }
      }
      p += 1;
    }
    return data.length;
  };

  return { decode, receive, receiveExtend, restart, end };
};

/**
 * The average brightness of each 8 by 8 block of a JPEG photo, from the file alone.
 *
 * @param {Buffer|Uint8Array} data the JPEG file
 * @returns {{ width: number, height: number, values: Float64Array }} blocks across and down,
 *   each value the block's average brightness, 0 (black) to 255 (white)
 */
const readBlockBrightness = data => {
  if (!data || data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) {
    throw new JpegError('not a JPEG');
  }
  const dcTables = [];
  const acTables = [];
  // The first number of each quantization table: what one step of a block's average is worth
  const dcSteps = [];
  let frame = null;
  let restartInterval = 0;
  let pos = 2;

  const u16 = p => (data[p] << 8) | data[p + 1];

  while (pos < data.length) {
    if (data[pos] !== 0xff) {
      pos += 1;
      continue;
    }
    const marker = data[pos + 1];
    if (marker === 0xff) {
      pos += 1;
      continue;
    }
    pos += 2;
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      continue;
    }
    if (marker === 0xd9) {
      break;
    }
    const length = u16(pos);
    const segmentEnd = pos + length;
    if (length < 2 || segmentEnd > data.length) {
      throw new JpegError('bad segment');
    }

    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const height = u16(pos + 3);
      const width = u16(pos + 5);
      const count = data[pos + 7];
      if (!width || !height || count < 1 || count > 4) {
        throw new JpegError('bad frame');
      }
      const components = [];
      for (let i = 0; i < count; i += 1) {
        const p = pos + 8 + i * 3;
        components.push({ id: data[p], h: data[p + 1] >> 4, v: data[p + 1] & 15, tq: data[p + 2] });
      }
      const hMax = Math.max(...components.map(c => c.h));
      const vMax = Math.max(...components.map(c => c.v));
      const mcusX = Math.ceil(width / (8 * hMax));
      const mcusY = Math.ceil(height / (8 * vMax));
      components.forEach(c => {
        c.blocksX = Math.ceil(Math.ceil((width * c.h) / hMax) / 8);
        c.blocksY = Math.ceil(Math.ceil((height * c.v) / vMax) / 8);
        c.pred = 0;
      });
      const luma = components[0];
      frame = {
        progressive: marker === 0xc2,
        width,
        height,
        components,
        hMax,
        vMax,
        mcusX,
        mcusY,
        luma,
        values: new Float64Array(luma.blocksX * luma.blocksY),
      };
    } else if (
      marker >= 0xc3 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc
    ) {
      throw new JpegError('unsupported JPEG kind');
    } else if (marker === 0xc4) {
      let p = pos + 2;
      while (p < segmentEnd) {
        const tableClass = data[p] >> 4;
        const tableId = data[p] & 15;
        const counts = data.subarray(p + 1, p + 17);
        const total = counts.reduce((sum, n) => sum + n, 0);
        const symbols = data.subarray(p + 17, p + 17 + total);
        (tableClass === 0 ? dcTables : acTables)[tableId] = buildHuffman(
          Array.from(counts),
          Array.from(symbols)
        );
        p += 17 + total;
      }
    } else if (marker === 0xdb) {
      let p = pos + 2;
      while (p < segmentEnd) {
        const precision = data[p] >> 4;
        const tableId = data[p] & 15;
        dcSteps[tableId] = precision ? u16(p + 1) : data[p + 1];
        p += 1 + (precision ? 128 : 64);
      }
    } else if (marker === 0xdd) {
      restartInterval = u16(pos + 2);
    } else if (marker === 0xda) {
      if (!frame) {
        throw new JpegError('scan before frame');
      }
      const count = data[pos + 2];
      const scanComponents = [];
      for (let i = 0; i < count; i += 1) {
        const p = pos + 3 + i * 2;
        const component = frame.components.find(c => c.id === data[p]);
        if (!component) {
          throw new JpegError('unknown component');
        }
        scanComponents.push({
          component,
          dc: dcTables[data[p + 1] >> 4],
          ac: acTables[data[p + 1] & 15],
        });
      }
      const p = pos + 3 + count * 2;
      const ss = data[p];
      const se = data[p + 1];
      const ah = data[p + 2] >> 4;
      const al = data[p + 2] & 15;
      const hasLuma = scanComponents.some(s => s.component === frame.luma);
      const isDcFirst = ss === 0 && ah === 0;
      if (hasLuma && isDcFirst && (frame.progressive ? se === 0 : se === 63)) {
        const step = dcSteps[frame.luma.tq] || 1;
        readScanDc({ data, start: segmentEnd, frame, scanComponents, restartInterval, al, step });
        return {
          width: frame.luma.blocksX,
          height: frame.luma.blocksY,
          values: frame.values,
        };
      }
      // Any other scan (colors only, or a later part of a progressive photo): skip it
      const reader = createBitReader(data, segmentEnd);
      pos = reader.end();
      continue;
    }
    pos = segmentEnd;
  }
  throw new JpegError('no brightness found');
};

/**
 * Reads one scan and keeps the DC value of every brightness block.
 */
const readScanDc = ({ data, start, frame, scanComponents, restartInterval, al, step }) => {
  const reader = createBitReader(data, start);
  const { luma } = frame;
  const progressiveDc = frame.progressive;
  scanComponents.forEach(s => {
    s.component.pred = 0;
  });

  const readBlock = (s, blockX, blockY) => {
    const t = reader.decode(s.dc);
    const diff = reader.receiveExtend(t);
    s.component.pred += diff;
    if (!progressiveDc) {
      // Step over the 63 other numbers of the block
      let k = 1;
      while (k < 64) {
        const rs = reader.decode(s.ac);
        const r = rs >> 4;
        const size = rs & 15;
        if (size === 0) {
          if (r === 15) {
            k += 16;
            continue;
          }
          break;
        }
        k += r;
        reader.receive(size);
        k += 1;
      }
    }
    if (s.component === luma && blockX < luma.blocksX && blockY < luma.blocksY) {
      // DC is 8 times the block's average brightness, less 128 times 8
      frame.values[blockY * luma.blocksX + blockX] =
        (s.component.pred * (1 << al) * step) / 8 + 128;
    }
  };

  const resetIfDue = done => {
    if (restartInterval > 0 && done > 0 && done % restartInterval === 0) {
      reader.restart();
      scanComponents.forEach(s => {
        s.component.pred = 0;
      });
    }
  };

  if (scanComponents.length === 1) {
    // One component on its own: its blocks in rows, without the padding of interleaved scans
    const s = scanComponents[0];
    const c = s.component;
    let done = 0;
    for (let y = 0; y < c.blocksY; y += 1) {
      for (let x = 0; x < c.blocksX; x += 1) {
        resetIfDue(done);
        readBlock(s, x, y);
        done += 1;
      }
    }
    return;
  }
  let done = 0;
  for (let my = 0; my < frame.mcusY; my += 1) {
    for (let mx = 0; mx < frame.mcusX; mx += 1) {
      resetIfDue(done);
      scanComponents.forEach(s => {
        const c = s.component;
        for (let v = 0; v < c.v; v += 1) {
          for (let h = 0; h < c.h; h += 1) {
            readBlock(s, mx * c.h + h, my * c.v + v);
          }
        }
      });
      done += 1;
    }
  }
};

/**
 * Shrinks a grid of values to width by height, each new square the average of the area it
 * covers.
 */
const shrink = ({ width, height, values }, toWidth, toHeight) => {
  const out = new Float64Array(toWidth * toHeight);
  for (let ty = 0; ty < toHeight; ty += 1) {
    const y0 = (ty * height) / toHeight;
    const y1 = ((ty + 1) * height) / toHeight;
    for (let tx = 0; tx < toWidth; tx += 1) {
      const x0 = (tx * width) / toWidth;
      const x1 = ((tx + 1) * width) / toWidth;
      let sum = 0;
      let weight = 0;
      for (let y = Math.floor(y0); y < Math.min(height, Math.ceil(y1)); y += 1) {
        const wy = Math.min(y + 1, y1) - Math.max(y, y0);
        for (let x = Math.floor(x0); x < Math.min(width, Math.ceil(x1)); x += 1) {
          const wx = Math.min(x + 1, x1) - Math.max(x, x0);
          const w = wx * wy;
          if (w > 0) {
            sum += values[y * width + x] * w;
            weight += w;
          }
        }
      }
      out[ty * toWidth + tx] = weight > 0 ? sum / weight : 0;
    }
  }
  return out;
};

/**
 * The fingerprint of a JPEG photo.
 *
 * @param {Buffer|Uint8Array} data the JPEG file
 * @returns {string|null} 16 hexadecimal characters, or null when the photo can't be read or
 *   has too little in it to compare
 */
const fingerprintJpeg = data => {
  let blocks;
  try {
    blocks = readBlockBrightness(data);
  } catch (e) {
    return null;
  }
  const grid = shrink(blocks, HASH_WIDTH, HASH_HEIGHT);
  let hex = '';
  let differences = 0;
  for (let y = 0; y < HASH_HEIGHT; y += 1) {
    let byte = 0;
    for (let x = 0; x < HASH_WIDTH - 1; x += 1) {
      const change = grid[y * HASH_WIDTH + x + 1] - grid[y * HASH_WIDTH + x];
      differences += Math.abs(change) > TOLERANCE ? 1 : 0;
      byte = (byte << 1) | (change > TOLERANCE ? 1 : 0);
    }
    hex += byte.toString(16).padStart(2, '0');
  }
  if (differences < MIN_DIFFERENCES) {
    return null;
  }
  return hex;
};

/**
 * How many of the 64 answers differ between two fingerprints (0: the same photo).
 */
const distance = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== 16 || b.length !== 16) {
    return 64;
  }
  let count = 0;
  for (let i = 0; i < 16; i += 2) {
    let x = parseInt(a.slice(i, i + 2), 16) ^ parseInt(b.slice(i, i + 2), 16);
    while (x) {
      count += x & 1;
      x >>= 1;
    }
  }
  return count;
};

const isFingerprint = value => typeof value === 'string' && /^[0-9a-f]{16}$/.test(value);

/**
 * Are these two fingerprints the same photo?
 */
const isSamePhoto = (a, b) =>
  isFingerprint(a) && isFingerprint(b) && distance(a, b) <= MATCH_DISTANCE;

module.exports = {
  fingerprintJpeg,
  readBlockBrightness,
  distance,
  isFingerprint,
  isSamePhoto,
  shrink,
  MATCH_DISTANCE,
};
