/**
 * CapeSwap protection suite: a small PDF writer for the evidence pack (evidencePack.js). Banks
 * read PDF, JPEG and PNG only, and take one file per kind of evidence, so the order's words and
 * photos go into a few PDFs.
 *
 * It writes US Letter pages with Helvetica text and pictures as they are: JPEGs, and plain PNGs
 * (no see-through parts). No package and no picture processing: a picture it can't place is
 * refused with false, and the pack says so in words.
 */
const PAGE = { width: 612, height: 792, margin: 48 };
const TEXT_WIDTH = PAGE.width - PAGE.margin * 2;
const GAP = 12;
const PICTURE_MAX_HEIGHT = 330;

// Helvetica's own letter widths (thousandths of the font size) for characters 32 to 126
const WIDTHS = [
  278,
  278,
  355,
  556,
  556,
  889,
  667,
  191,
  333,
  333,
  389,
  584,
  278,
  333,
  278,
  278,
  556,
  556,
  556,
  556,
  556,
  556,
  556,
  556,
  556,
  556,
  278,
  278,
  584,
  584,
  584,
  556,
  1015,
  667,
  667,
  722,
  722,
  667,
  611,
  778,
  722,
  278,
  500,
  667,
  556,
  833,
  722,
  778,
  667,
  778,
  722,
  667,
  611,
  722,
  667,
  944,
  667,
  667,
  611,
  278,
  278,
  278,
  469,
  556,
  333,
  556,
  556,
  500,
  556,
  556,
  278,
  556,
  556,
  222,
  222,
  500,
  222,
  833,
  556,
  556,
  556,
  556,
  333,
  500,
  278,
  556,
  500,
  722,
  500,
  500,
  500,
  334,
  260,
  334,
  584,
];
const widthOf = (text, size) =>
  [...text].reduce((sum, c) => sum + (WIDTHS[c.charCodeAt(0) - 32] || 600), 0) * (size / 1000);

// The standard fonts hold Western letters only: the rest becomes "?"
const PLAIN = {
  '\u2018': "'",
  '\u2019': "'",
  '\u201c': '"',
  '\u201d': '"',
  '\u2013': '-',
  '\u2014': '-',
  '\u2026': '...',
  '\u2022': '-',
  '\u00a0': ' ',
  '\t': '  ',
};
const plain = text =>
  `${text == null ? '' : text}`
    .replace(/[\u2018\u2019\u201c\u201d\u2013\u2014\u2026\u2022\u00a0\t]/g, c => PLAIN[c])
    .replace(/[^\n\x20-\x7e\u00a1-\u00ff]/gu, '?');
const escaped = text => text.replace(/[\\()]/g, c => `\\${c}`);

const wrap = (text, size, width) => {
  const lines = [];
  plain(text)
    .split('\n')
    .forEach(paragraph => {
      let line = '';
      paragraph.split(' ').forEach(word => {
        let rest = word;
        const joined = line ? `${line} ${rest}` : rest;
        if (widthOf(joined, size) <= width) {
          line = joined;
          return;
        }
        if (line) {
          lines.push(line);
        }
        // A word longer than the line (a fingerprint, a link) is cut
        while (widthOf(rest, size) > width) {
          let n = rest.length;
          while (n > 1 && widthOf(rest.slice(0, n), size) > width) {
            n -= 1;
          }
          lines.push(rest.slice(0, n));
          rest = rest.slice(n);
        }
        line = rest;
      });
      lines.push(line);
    });
  return lines;
};

const jpegInfo = bytes => {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null;
  }
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) {
      return null;
    }
    const marker = bytes[at + 1];
    // The frame header: size, and how many colors
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) {
      const colors = bytes[at + 9];
      const space = { 1: '/DeviceGray', 3: '/DeviceRGB' }[colors];
      return space
        ? {
            height: bytes.readUInt16BE(at + 5),
            width: bytes.readUInt16BE(at + 7),
            data: bytes,
            dict: `/ColorSpace ${space} /BitsPerComponent 8 /Filter /DCTDecode`,
          }
        : null;
    }
    at += marker === 0xff ? 1 : 2 + bytes.readUInt16BE(at + 2);
  }
  return null;
};

const PNG_START = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const pngInfo = bytes => {
  if (!bytes.slice(0, 8).equals(PNG_START)) {
    return null;
  }
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  const colors = { 0: 1, 2: 3 }[bytes[25]];
  if (bytes[24] !== 8 || !colors || bytes[28] !== 0) {
    return null;
  }
  const data = [];
  let at = 8;
  while (at + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(at);
    if (bytes.toString('latin1', at + 4, at + 8) === 'IDAT') {
      data.push(bytes.slice(at + 8, at + 8 + length));
    }
    at += 12 + length;
  }
  return {
    width,
    height,
    data: Buffer.concat(data),
    dict:
      `/ColorSpace ${colors === 3 ? '/DeviceRGB' : '/DeviceGray'} /BitsPerComponent 8 ` +
      `/Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors ${colors} ` +
      `/BitsPerComponent 8 /Columns ${width} >>`,
  };
};

const pictureInfo = bytes => {
  try {
    const info = jpegInfo(bytes) || pngInfo(bytes);
    return info && info.width > 0 && info.height > 0 ? info : null;
  } catch (e) {
    return null;
  }
};

/**
 * @param {Object} params { title } shown in the footer of every page
 * @returns {{ heading, text, picture, pages, finish }}
 */
const createPdf = ({ title }) => {
  const pages = [];
  const pictures = [];
  let y = 0;
  const page = () => pages[pages.length - 1];
  const newPage = () => {
    pages.push({ content: [], pictures: [] });
    y = PAGE.height - PAGE.margin;
  };
  const room = height => {
    if (!pages.length || y - height < PAGE.margin) {
      newPage();
    }
  };
  const write = (line, { size, font, x = PAGE.margin }) =>
    page().content.push(`BT /${font} ${size} Tf ${x} ${y.toFixed(1)} Td (${escaped(line)}) Tj ET`);

  const text = (value, { size = 10, font = 'F1', after = 4 } = {}) => {
    wrap(value, size, TEXT_WIDTH).forEach(line => {
      room(size * 1.35);
      y -= size * 1.35;
      write(line, { size, font });
    });
    y -= after;
  };
  const heading = value => {
    room(60);
    y -= 6;
    text(value, { size: 14, font: 'F2', after: 6 });
  };
  /** Places a picture with its words. False: this kind of picture can't be placed. */
  const picture = (bytes, caption) => {
    const info = pictureInfo(bytes);
    if (!info) {
      return false;
    }
    const scale = Math.min(TEXT_WIDTH / info.width, PICTURE_MAX_HEIGHT / info.height, 1);
    const width = info.width * scale;
    const height = info.height * scale;
    const words = wrap(caption, 9, TEXT_WIDTH).length * 9 * 1.35;
    room(height + words + GAP);
    y -= height;
    pictures.push(info);
    const name = `P${pictures.length}`;
    page().pictures.push(pictures.length);
    page().content.push(
      `q ${width.toFixed(1)} 0 0 ${height.toFixed(1)} ${PAGE.margin} ${y.toFixed(
        1
      )} cm /${name} Do Q`
    );
    text(caption, { size: 9, after: GAP });
    return true;
  };

  const finish = () => {
    if (!pages.length) {
      newPage();
    }
    const objects = [];
    const add = (dict, stream = null) => {
      objects.push(
        stream
          ? Buffer.concat([
              Buffer.from(`<< ${dict} /Length ${stream.length} >>\nstream\n`, 'latin1'),
              stream,
              Buffer.from('\nendstream', 'latin1'),
            ])
          : Buffer.from(dict, 'latin1')
      );
      return objects.length;
    };
    // 1: catalog, 2: page list, 3 and 4: fonts, then the pictures, then two objects per page
    const firstPicture = 5;
    const firstPage = firstPicture + pictures.length;
    const pageRef = i => firstPage + i * 2;
    add('<< /Type /Catalog /Pages 2 0 R >>');
    add(
      `<< /Type /Pages /Count ${pages.length} /Kids [${pages
        .map((p, i) => `${pageRef(i)} 0 R`)
        .join(' ')}] >>`
    );
    ['Helvetica', 'Helvetica-Bold'].forEach(font =>
      add(`<< /Type /Font /Subtype /Type1 /BaseFont /${font} /Encoding /WinAnsiEncoding >>`)
    );
    pictures.forEach(p =>
      add(`/Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} ${p.dict}`, p.data)
    );
    pages.forEach((p, i) => {
      const names = p.pictures.map(n => `/P${n} ${firstPicture + n - 1} 0 R`).join(' ');
      add(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] ` +
          `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << ${names} >> >> ` +
          `/Contents ${pageRef(i) + 1} 0 R >>`
      );
      const footer = escaped(`${plain(title)} - page ${i + 1} of ${pages.length}`);
      const content = [
        ...p.content,
        `BT /F1 8 Tf ${PAGE.margin} ${PAGE.margin / 2} Td (${footer}) Tj ET`,
      ].join('\n');
      add('', Buffer.from(content, 'latin1'));
    });

    const parts = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
    let length = parts[0].length;
    const push = part => {
      parts.push(part);
      length += part.length;
    };
    const offsets = objects.map((object, i) => {
      const at = length;
      push(Buffer.from(`${i + 1} 0 obj\n`, 'latin1'));
      push(object);
      push(Buffer.from('\nendobj\n', 'latin1'));
      return at;
    });
    const xref = length;
    push(
      Buffer.from(
        `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets
          .map(o => `${`${o}`.padStart(10, '0')} 00000 n \n`)
          .join('')}trailer\n<< /Size ${objects.length +
          1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`,
        'latin1'
      )
    );
    return Buffer.concat(parts);
  };

  return { heading, text, picture, pages: () => pages.length, finish };
};

module.exports = { createPdf, pictureInfo, plain, wrap };
