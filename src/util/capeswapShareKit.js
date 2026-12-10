/**
 * CapeSwap Share kit (22 features, 18): a 1080 x 1920 picture of a listing for Instagram
 * Stories and TikTok, made in the visitor's own browser. Nothing is sent to a server.
 *
 * On the picture: the CapeSwap logo, the listing's main photo, its title, its price and
 * capeswap.com. Everything that matters sits in the middle part, clear of the top and bottom
 * strips where those apps put their own buttons.
 */

import { formatMoneyShort } from './currency';

export const SHARE_IMAGE_WIDTH = 1080;
export const SHARE_IMAGE_HEIGHT = 1920;

// The site's own colors (styles/marketplaceDefaults.css)
const INK = '#16141c';
const YELLOW = '#ffd23f';
const TILE = '#f5f4f7';
const WHITE = '#ffffff';

const COMIC_FONT = "'Bangers', Impact, 'Arial Narrow', sans-serif";
const TEXT_FONT = "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif";

/**
 * Breaks a text into lines that fit a width. The last line allowed ends with "…" when the
 * text is longer, and a word wider than a whole line is cut.
 *
 * @param {Function} measure (text) => width
 * @param {string} text
 * @param {number} maxWidth
 * @param {number} maxLines
 * @returns {Array<string>}
 */
export const wrapText = (measure, text, maxWidth, maxLines) => {
  const words = `${text || ''}`
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  const fits = line => measure(line) <= maxWidth;
  const shorten = line => {
    let cut = line;
    while (cut.length > 1 && !fits(`${cut}…`)) {
      cut = cut.slice(0, -1).trimEnd();
    }
    return `${cut}…`;
  };
  const lines = [];
  let line = '';
  for (let i = 0; i < words.length; i += 1) {
    const next = line ? `${line} ${words[i]}` : words[i];
    if (fits(next)) {
      line = next;
    } else if (lines.length === maxLines - 1) {
      // No room for another line: this one ends the text
      return [...lines, shorten(next)];
    } else if (line) {
      lines.push(line);
      line = words[i];
      i -= fits(line) ? 0 : 1;
      if (!fits(line)) {
        // One word wider than a line
        lines.push(shorten(line));
        line = '';
        i += 1;
      }
    } else {
      lines.push(shorten(next));
    }
    if (lines.length === maxLines) {
      return lines;
    }
  }
  return line ? [...lines, line] : lines;
};

/**
 * Where a photo is cut so it fills a box without being stretched ("cover").
 *
 * @returns {{ sx: number, sy: number, sw: number, sh: number }} the part of the photo to draw
 */
export const coverCrop = (photoWidth, photoHeight, boxWidth, boxHeight) => {
  const boxRatio = boxWidth / boxHeight;
  const photoRatio = photoWidth / photoHeight;
  if (photoRatio > boxRatio) {
    const sw = photoHeight * boxRatio;
    return { sx: (photoWidth - sw) / 2, sy: 0, sw, sh: photoHeight };
  }
  const sh = photoWidth / boxRatio;
  return { sx: 0, sy: (photoHeight - sh) / 2, sw: photoWidth, sh };
};

/**
 * The listing's own price as the picture and the link previews show it ("$250"), or '' when
 * there is none.
 */
export const sharePriceText = (intl, price) => {
  try {
    return price ? formatMoneyShort(intl, price) : '';
  } catch (e) {
    return '';
  }
};

/**
 * The main photo to draw: big enough for the picture's 780px frame.
 */
export const sharePhotoUrlOf = listing => {
  const variants = listing?.images?.[0]?.attributes?.variants || {};
  return variants['scaled-large']?.url || variants['scaled-medium']?.url || null;
};

/**
 * A file name for the picture: "capeswap-hot-toys-iron-man.jpg".
 */
export const shareFileName = title => {
  const slug = `${title || ''}`
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return `capeswap-${slug || 'listing'}.jpg`;
};

const roundedRect = (ctx, x, y, w, h, r) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
};

/**
 * Draws the picture.
 *
 * @param {CanvasRenderingContext2D} ctx of a 1080 x 1920 canvas
 * @param {Object} parts
 * @param {HTMLImageElement?} parts.photo the main photo, loaded; without it the frame is empty
 * @param {string} parts.title
 * @param {string} parts.price as the page shows it ("$250")
 * @param {string} parts.site "capeswap.com"
 * @param {string} parts.wordmark "CAPESWAP"
 */
export const drawShareImage = (ctx, { photo, title, price, site, wordmark }) => {
  const W = SHARE_IMAGE_WIDTH;
  const H = SHARE_IMAGE_HEIGHT;
  const centerX = W / 2;

  ctx.fillStyle = TILE;
  ctx.fillRect(0, 0, W, H);
  // A yellow band at the foot, under the part the apps cover with their own buttons
  ctx.fillStyle = YELLOW;
  ctx.fillRect(0, 1700, W, H - 1700);
  ctx.fillStyle = INK;
  ctx.fillRect(0, 1700, W, 8);

  // The logo: the yellow sticker with CAPESWAP in Bangers, tilted a little like on the site
  ctx.save();
  ctx.translate(centerX, 345);
  ctx.rotate((-2 * Math.PI) / 180);
  ctx.font = `400 92px ${COMIC_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const wordWidth = ctx.measureText(wordmark).width + 92 * 0.05 * wordmark.length;
  const stickerW = wordWidth + 84;
  const stickerH = 132;
  roundedRect(ctx, -stickerW / 2, -stickerH / 2, stickerW, stickerH, 28);
  ctx.fillStyle = YELLOW;
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = INK;
  if ('letterSpacing' in ctx) {
    ctx.letterSpacing = '4.6px';
  }
  ctx.fillText(wordmark, 0, 8);
  ctx.restore();

  // The photo, in a white frame with round corners
  const frame = { x: 150, y: 455, size: 780, radius: 48 };
  ctx.save();
  ctx.shadowColor = 'rgba(22, 20, 28, 0.16)';
  ctx.shadowBlur = 48;
  ctx.shadowOffsetY = 18;
  roundedRect(ctx, frame.x, frame.y, frame.size, frame.size, frame.radius);
  ctx.fillStyle = WHITE;
  ctx.fill();
  ctx.restore();
  if (photo && photo.width > 0 && photo.height > 0) {
    const crop = coverCrop(photo.width, photo.height, frame.size, frame.size);
    ctx.save();
    roundedRect(ctx, frame.x, frame.y, frame.size, frame.size, frame.radius);
    ctx.clip();
    ctx.drawImage(
      photo,
      crop.sx,
      crop.sy,
      crop.sw,
      crop.sh,
      frame.x,
      frame.y,
      frame.size,
      frame.size
    );
    ctx.restore();
  }

  // The title: at most 2 lines
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = INK;
  ctx.font = `700 52px ${TEXT_FONT}`;
  const lines = wrapText(text => ctx.measureText(text).width, title, 900, 2);
  const titleTop = 1278;
  lines.forEach((line, i) => ctx.fillText(line, centerX, titleTop + i * 64));

  // The price
  const priceTop = titleTop + lines.length * 64 + 14;
  if (price) {
    ctx.font = `800 96px ${TEXT_FONT}`;
    ctx.fillText(price, centerX, priceTop);
  }

  // capeswap.com, as a dark pill
  ctx.font = `600 44px ${TEXT_FONT}`;
  const pillW = ctx.measureText(site).width + 96;
  const pillH = 92;
  const pillTop = priceTop + (price ? 122 : 8);
  roundedRect(ctx, centerX - pillW / 2, pillTop, pillW, pillH, pillH / 2);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.fillStyle = WHITE;
  ctx.textBaseline = 'middle';
  ctx.fillText(site, centerX, pillTop + pillH / 2 + 2);
};

/**
 * Loads a photo so it may be drawn and saved (the photo host allows it for every site).
 */
export const loadPhoto = url =>
  new Promise((resolve, reject) => {
    if (!url) {
      resolve(null);
      return;
    }
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('photo-failed'));
    img.src = url;
  });

const fontsReady = () => {
  const fonts = typeof document !== 'undefined' ? document.fonts : null;
  if (!fonts || typeof fonts.load !== 'function') {
    return Promise.resolve();
  }
  // A font that doesn't load is no reason to give up: the next one in line is used
  return Promise.all([
    fonts.load(`400 92px ${COMIC_FONT}`),
    fonts.load(`700 52px ${TEXT_FONT}`),
    fonts.load(`800 96px ${TEXT_FONT}`),
    fonts.load(`600 44px ${TEXT_FONT}`),
  ]).catch(() => undefined);
};

/**
 * Makes the picture in the browser.
 *
 * @param {Object} parts
 * @param {string?} parts.photoUrl the listing's main photo
 * @param {string} parts.title
 * @param {string} parts.price
 * @param {string} parts.site
 * @param {string} parts.wordmark
 * @returns {Promise<{ blob: Blob, file: File|null, fileName: string }>}
 */
export const makeShareImage = async ({ photoUrl, title, price, site, wordmark }) => {
  const [photo] = await Promise.all([loadPhoto(photoUrl), fontsReady()]);
  const canvas = document.createElement('canvas');
  canvas.width = SHARE_IMAGE_WIDTH;
  canvas.height = SHARE_IMAGE_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('no-canvas');
  }
  drawShareImage(ctx, { photo, title, price, site, wordmark });
  const blob = await new Promise((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('no-image'))), 'image/jpeg', 0.92)
  );
  const fileName = shareFileName(title);
  let file = null;
  try {
    file = new window.File([blob], fileName, { type: 'image/jpeg' });
  } catch (e) {
    // An old browser without File: the download still works
  }
  return { blob, file, fileName };
};

/**
 * Can this browser hand the picture to its own share sheet (Instagram, TikTok, Messages)?
 */
export const canShareFile = file => {
  try {
    return (
      !!file &&
      typeof window !== 'undefined' &&
      typeof window.navigator?.share === 'function' &&
      typeof window.navigator?.canShare === 'function' &&
      window.navigator.canShare({ files: [file] })
    );
  } catch (e) {
    return false;
  }
};
