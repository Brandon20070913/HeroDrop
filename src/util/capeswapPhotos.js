/**
 * CapeSwap: "Add all your photos at once". The parts that need the browser: reading each photo
 * on the seller's own device, cleaning it before it is uploaded, asking the site's server which
 * draft a group shows, and adding the photos to the drafts on Sharetribe.
 *
 * The rules themselves (names, groups, the board, taking details out) are in
 * capeswapPhotoCore.js, which the tests and the server share.
 */
import * as core from './capeswapPhotoCore';
import { postAi, shrinkPhoto } from './capeswapAi';
import { types as sdkTypes } from './sdkLoader';

const { UUID } = sdkTypes;

// Camera details are always in the first part of a JPEG file
const START_BYTES = 256 * 1024;
// A photo redrawn by the browser (turned, or a kind that can't be cleaned as it is) keeps at
// most this many pixels on its longest side: more than the site ever shows, and within what
// phones can draw.
const REDRAW_LONGEST_SIDE = 4000;
const PHOTO_EXTENSIONS = /\.(jpe?g|png|gif|webp|heic|heif|avif)$/i;

/**
 * Is this file a photo? Other files in a folder (notes, videos, system files) are left out.
 */
export const isPhotoFile = file =>
  !!file &&
  !/^\./.test(file.name || '') &&
  ((file.type || '').startsWith('image/') || PHOTO_EXTENSIONS.test(file.name || ''));

// A dropped folder is opened up to this many files
const MAX_DROPPED_FILES = 2000;

/**
 * The files dropped on the page, with any folders opened (and the folders inside them).
 * The folder names are kept: a folder named with a draft's eBay item number or custom label
 * sends its photos to that draft.
 *
 * @param {DataTransfer} dataTransfer from the drop event (read at once, before anything waits)
 * @returns {Promise<Array<{ file: File, path: string }>>}
 */
export const filesFromDrop = dataTransfer => {
  const items = Array.from(dataTransfer?.items || []);
  const entries = items
    .filter(item => item.kind === 'file' && typeof item.webkitGetAsEntry === 'function')
    .map(item => item.webkitGetAsEntry())
    .filter(Boolean);
  if (entries.length === 0) {
    return Promise.resolve(
      Array.from(dataTransfer?.files || []).map(file => ({ file, path: file.name }))
    );
  }
  const found = [];
  const readFolder = reader =>
    new Promise(resolve => {
      const all = [];
      const next = () =>
        reader.readEntries(
          batch => {
            if (batch.length === 0 || all.length + found.length >= MAX_DROPPED_FILES) {
              resolve(all);
            } else {
              all.push(...batch);
              next();
            }
          },
          () => resolve(all)
        );
      next();
    });
  const walk = async entry => {
    if (found.length >= MAX_DROPPED_FILES) {
      return;
    }
    if (entry.isFile) {
      const file = await new Promise(resolve => entry.file(resolve, () => resolve(null)));
      if (file) {
        found.push({ file, path: `${entry.fullPath || file.name}`.replace(/^\//, '') });
      }
    } else if (entry.isDirectory) {
      const children = await readFolder(entry.createReader());
      for (let i = 0; i < children.length; i += 1) {
        await walk(children[i]);
      }
    }
  };
  return entries
    .reduce((chain, entry) => chain.then(() => walk(entry)), Promise.resolve())
    .then(() => found);
};

const readBytes = blob =>
  typeof blob.arrayBuffer === 'function'
    ? blob.arrayBuffer().then(buffer => new Uint8Array(buffer))
    : new Promise((resolve, reject) => {
        const reader = new window.FileReader();
        reader.onload = () => resolve(new Uint8Array(reader.result));
        reader.onerror = () => reject(new Error('unreadable'));
        reader.readAsArrayBuffer(blob);
      });

const loadImage = file =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => resolve({ img, done: () => URL.revokeObjectURL(url) });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('unreadable'));
    };
    img.src = url;
  });

// The browser turns a photo the way its camera details say when it draws it
const drawScaled = (img, longestSide) => {
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  const scale = Math.min(1, longestSide / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { canvas, context };
};

const canvasToJpeg = (canvas, quality) =>
  new Promise((resolve, reject) => {
    canvas.toBlob(
      blob => (blob ? resolve(blob) : reject(new Error('draw-failed'))),
      'image/jpeg',
      quality
    );
  });

// A 64-bit print of how the photo looks (light and dark areas), as "0101..."
const lookPrint = (gray, width, height) => {
  const cell = (cx, cy) => {
    const x0 = Math.floor((cx * width) / 9);
    const x1 = Math.max(x0 + 1, Math.floor(((cx + 1) * width) / 9));
    const y0 = Math.floor((cy * height) / 8);
    const y1 = Math.max(y0 + 1, Math.floor(((cy + 1) * height) / 8));
    let sum = 0;
    let n = 0;
    for (let y = y0; y < y1 && y < height; y += 1) {
      for (let x = x0; x < x1 && x < width; x += 1) {
        sum += gray[y * width + x];
        n += 1;
      }
    }
    return n ? sum / n : 0;
  };
  let bits = '';
  for (let cy = 0; cy < 8; cy += 1) {
    for (let cx = 0; cx < 8; cx += 1) {
      bits += cell(cx, cy) < cell(cx + 1, cy) ? '1' : '0';
    }
  }
  return bits;
};

/**
 * The small prints used to group photos and suggest a main photo: a look print, a color mix,
 * how sharp the photo is and how bright. All worked out here, on the seller's device.
 */
const lookAndQuality = img => {
  const { canvas, context } = drawScaled(img, 256);
  const { width, height } = canvas;
  const { data } = context.getImageData(0, 0, width, height);
  const gray = new Float32Array(width * height);
  const bins = new Array(64).fill(0);
  let brightness = 0;
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    gray[p] = y;
    brightness += y;
    bins[((r >> 6) << 4) | ((g >> 6) << 2) | (b >> 6)] += 1;
  }
  const pixels = width * height;
  // Sharpness: how much the edges stand out (the spread of a Laplacian filter)
  let sum = 0;
  let sumSquares = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      const l = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - width] - gray[i + width];
      sum += l;
      sumSquares += l * l;
      count += 1;
    }
  }
  const spread = count ? Math.sqrt(Math.max(0, sumSquares / count - (sum / count) ** 2)) : 0;
  return {
    look: { hash: lookPrint(gray, width, height), colors: bins.map(n => n / pixels) },
    quality: { sharpness: Math.min(1, spread / 40), brightness: brightness / pixels },
  };
};

/**
 * Reads one photo on the seller's device: when it was taken, how it looks, and a small preview
 * for the board. Nothing leaves the device here.
 *
 * @param {File} file
 * @param {string} id
 * @param {string?} path the file's place in a folder that was added ("ML-SPIDEY-01/IMG_2041.jpg")
 * @returns {Promise<Object>} { id, name, path, kind, takenAt, timeSource, look, quality,
 *   thumbUrl, readable }. A photo the browser can't open (HEIC on some computers) is
 *   readable: false and stays in Unsorted.
 */
export const analyzePhoto = async (file, id, path) => {
  const base = {
    id,
    name: file.name,
    path: path || file.webkitRelativePath || file.name,
  };
  let info = { kind: 'unknown', orientation: 1, takenAt: null };
  try {
    info = core.readPhotoInfo(await readBytes(file.slice(0, START_BYTES)));
  } catch (e) {
    // Read what the browser can show; the date falls back to the file's own
  }
  const cameraTime = info.takenAt != null;
  const timing = {
    takenAt: cameraTime ? info.takenAt : file.lastModified || null,
    timeSource: cameraTime ? 'camera' : file.lastModified ? 'file' : null,
  };
  try {
    const { img, done } = await loadImage(file);
    try {
      const { look, quality } = lookAndQuality(img);
      const preview = await canvasToJpeg(drawScaled(img, 240).canvas, 0.8);
      return {
        ...base,
        ...timing,
        kind: info.kind,
        look,
        quality,
        thumbUrl: URL.createObjectURL(preview),
        readable: true,
      };
    } finally {
      done();
    }
  } catch (e) {
    return { ...base, ...timing, kind: info.kind, thumbUrl: null, readable: false };
  }
};

const redrawAsJpeg = async file => {
  const { img, done } = await loadImage(file);
  try {
    const blob = await canvasToJpeg(drawScaled(img, REDRAW_LONGEST_SIDE).canvas, 0.92);
    return readBytes(blob);
  } finally {
    done();
  }
};

/**
 * The photo as it will be uploaded: with no location, camera or other details in it, and a
 * plain file name. JPEG and PNG files are cleaned without changing a pixel. A photo that must
 * be turned to show the right way up, or of another kind (HEIC, WebP ...), is redrawn by the
 * browser as a JPEG, which carries no details at all. The result is checked before it is used:
 * if anything is left, the photo is not uploaded.
 *
 * @param {File} file the seller's photo (not changed)
 * @param {number} number for the new file name: "photo-3.jpg"
 * @returns {Promise<File>}
 * @throws {Error} 'not-clean' when the photo can't be cleaned
 */
export const cleanPhotoForUpload = async (file, number = 1) => {
  const bytes = await readBytes(file);
  const info = core.readPhotoInfo(bytes);
  let clean = null;
  if ((info.kind === 'jpeg' || info.kind === 'png') && info.orientation === 1) {
    const stripped = core.stripPhotoDetails(bytes);
    if (
      stripped &&
      core.detailsLeft(stripped.bytes).length === 0 &&
      stripped.bytes.length <= core.MAX_UPLOAD_BYTES
    ) {
      clean = { bytes: stripped.bytes, kind: info.kind };
    }
  }
  if (!clean) {
    const redrawn = await redrawAsJpeg(file);
    const stripped = core.stripPhotoDetails(redrawn);
    const out = stripped ? stripped.bytes : redrawn;
    if (core.detailsLeft(out).length === 0 && out.length <= core.MAX_UPLOAD_BYTES) {
      clean = { bytes: out, kind: 'jpeg' };
    }
  }
  if (!clean) {
    throw new Error('not-clean');
  }
  const isPng = clean.kind === 'png';
  return new window.File([clean.bytes], `photo-${number}.${isPng ? 'png' : 'jpg'}`, {
    type: isPng ? 'image/png' : 'image/jpeg',
  });
};

/**
 * CapeSwap new 12, feature 6: the photo turned a quarter to the right, ready to upload (cleaned
 * like every other listing photo). For a photo that shows sideways.
 *
 * @param {Blob} file the photo
 * @param {number} number for the new file name: "photo-3.jpg"
 * @returns {Promise<File>}
 * @throws {Error} when the photo can't be opened or drawn
 */
export const turnPhotoRight = async (file, number = 1) => {
  const { img, done } = await loadImage(file);
  try {
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    const scale = Math.min(1, REDRAW_LONGEST_SIDE / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement('canvas');
    // Turned: the width and the height swap
    canvas.width = h;
    canvas.height = w;
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.translate(h, 0);
    context.rotate(Math.PI / 2);
    context.drawImage(img, 0, 0, w, h);
    const blob = await canvasToJpeg(canvas, 0.92);
    const turned = new window.File([blob], `photo-${number}.jpg`, { type: 'image/jpeg' });
    return cleanPhotoForUpload(turned, number);
  } finally {
    done();
  }
};

// ================ Photo proof ================ //

// The photo for Photo proof (the listing's, and the one taken before shipping an order) is
// always redrawn by the browser as a JPEG, at most this many pixels on its longest side: enough
// for buyers and for reading a handwritten code, and a few hundred KB instead of a phone's
// several MB.
export const PROOF_LONGEST_SIDE = 2048;
// The copy the AI reads: it looks at photos at about this size anyway
export const PROOF_CHECK_LONGEST_SIDE = 1600;
export const PROOF_MAX_BYTES = 4 * 1024 * 1024;

const proofError = code => Object.assign(new Error(code), { code });

const bytesToBase64 = bytes => {
  let text = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    text += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
  }
  return window.btoa(text);
};

// One clean JPEG of the photo: drawn at most `longestSide` pixels, then checked for details
const cleanJpeg = async (img, longestSide) => {
  let side = longestSide;
  let quality = 0.85;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { canvas } = drawScaled(img, side);
    const drawn = await readBytes(await canvasToJpeg(canvas, quality));
    const stripped = core.stripPhotoDetails(drawn);
    const bytes = stripped ? stripped.bytes : drawn;
    if (core.detailsLeft(bytes).length > 0) {
      throw proofError('not-clean');
    }
    if (bytes.length <= PROOF_MAX_BYTES) {
      return { bytes, width: canvas.width, height: canvas.height };
    }
    side = Math.round(side * 0.75);
    quality = 0.75;
  }
  throw proofError('too-large');
};

/**
 * A Photo proof photo, ready to send: any kind of photo the browser can open (JPEG, PNG, HEIC
 * from an iPhone, WebP ...), turned the right way up, made smaller, and with no camera or
 * location details left in it. The seller's own file is not changed.
 *
 * @param {File} file the photo the seller took or picked
 * @returns {Promise<{ file: File, check: { mediaType: 'image/jpeg', data: string },
 *   width: number, height: number }>} file: to upload (at most 2048 pixels); check: a smaller
 *   copy in base64 for the AI
 * @throws {Error} with code 'photo-type' (this browser can't open that kind of photo, like HEIC
 *   in Chrome), 'unreadable' (a broken photo), 'not-clean' or 'too-large'
 */
export const prepareProofPhoto = async file => {
  if (!file) {
    throw proofError('unreadable');
  }
  const kind = core.photoKind(await readBytes(file.slice(0, 64)));
  let loaded;
  try {
    loaded = await loadImage(file);
  } catch (e) {
    throw proofError(kind === 'jpeg' || kind === 'png' ? 'unreadable' : 'photo-type');
  }
  try {
    const full = await cleanJpeg(loaded.img, PROOF_LONGEST_SIDE);
    const small = await cleanJpeg(loaded.img, PROOF_CHECK_LONGEST_SIDE);
    return {
      file: new window.File([full.bytes], 'photo-proof.jpg', { type: 'image/jpeg' }),
      check: { mediaType: 'image/jpeg', data: bytesToBase64(small.bytes) },
      width: full.width,
      height: full.height,
    };
  } catch (e) {
    throw e && e.code ? e : proofError('unreadable');
  } finally {
    loaded.done();
  }
};

/**
 * The promise's answer, or a rejection with code 'timeout' after `ms`: a Photo proof screen
 * never waits forever on a slow connection.
 */
export const withTimeout = (promise, ms) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(proofError('timeout')), ms);
    Promise.resolve(promise).then(
      value => {
        clearTimeout(timer);
        resolve(value);
      },
      error => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });

// The kinds of photo the Photo proof file pickers offer: every image (iPhones save HEIC)
export const PROOF_ACCEPT = 'image/*,.heic,.heif';

// Runs jobs with at most `limit` at a time
export const runLimited = async (items, limit, job) => {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      await job(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
};

/**
 * Talks to the site's server for the AI part of sorting. The AI only ever gets small copies
 * (512 pixels, no camera details) of the first and last photo of a group.
 *
 * @param {Function} fileOf photoId => File
 * @returns {{ start: Function, match: Function }}
 */
export const createAiMatcher = fileOf => {
  let sortId = null;
  return {
    start: async ({ photos, groups }) => {
      const answer = await postAi('/api/ai/photos/start', { photos, groups });
      if (answer.ok) {
        sortId = answer.sortId;
      }
      return answer;
    },
    match: async (groups, onDone = () => {}) => {
      const results = {};
      const chunks = [];
      for (let i = 0; i < groups.length; i += 3) {
        chunks.push(groups.slice(i, i + 3));
      }
      let done = 0;
      await runLimited(chunks, 3, async chunk => {
        const payload = [];
        for (let i = 0; i < chunk.length; i += 1) {
          const group = chunk[i];
          try {
            const photos = await Promise.all(
              core
                .photosForAi(group.photoIds)
                .map(id => shrinkPhoto(fileOf(id), core.AI_PHOTO_LONGEST_SIDE))
            );
            payload.push({ key: group.id, photos });
          } catch (e) {
            results[group.id] = { error: 'unreadable' };
          }
        }
        if (payload.length > 0) {
          const answer = await postAi('/api/ai/photos/match', { sortId, groups: payload });
          if (answer.ok && Array.isArray(answer.results)) {
            answer.results.forEach(r => {
              results[r.key] = r;
            });
          }
          payload.forEach(g => {
            results[g.key] = results[g.key] || { error: answer.error || 'failed' };
          });
        }
        done += chunk.length;
        onDone(done);
      });
      return results;
    },
  };
};

const aiStartNote = error =>
  error === 'limit-day' ? 'ai-limit' : error === 'off' ? 'ai-off' : 'ai-failed';

/**
 * Puts each group where the AI's answer says: into its draft when the AI is sure or fairly sure,
 * else into Unsorted with the reason. A group whose first and last photo show different items
 * comes back in two halves, to be looked at once more.
 */
const applyAiResults = (startBoard, groups, results, room, cameraTimes) => {
  let board = startBoard;
  const again = [];
  groups.forEach(group => {
    const result = results[group.id] || { error: 'failed' };
    const known = result.draftId && board.drafts[result.draftId];
    if (result.error) {
      const note = result.error === 'limit' ? 'ai-cap' : 'ai-failed';
      board = core.noteUnsorted(board, group.photoIds, note);
    } else if (result.sameItem === false) {
      if (!group.split && group.photoIds.length >= 2) {
        again.push(...core.splitGroup(group, cameraTimes));
      } else {
        board = core.noteUnsorted(board, group.photoIds, 'not-sure');
      }
    } else if (known && ['high', 'medium'].includes(result.confidence)) {
      board = core.movePhotos(board, group.photoIds, result.draftId, {
        how: `ai-${result.confidence}`,
        room,
      });
    } else if (known) {
      board = core.noteUnsorted(board, group.photoIds, 'not-sure', result.draftId);
    } else {
      board = core.noteUnsorted(board, group.photoIds, 'no-match');
    }
  });
  return { board, again };
};

/**
 * Sorts the photos into the drafts, cheapest first: file and folder names, then photos taken
 * with a named photo, then the AI for each group left. Anything not sure goes to Unsorted.
 * Nothing here uploads anything.
 *
 * @param {Object} params
 * @param {Array} params.photos from analyzePhoto
 * @param {Array} params.drafts [{ id, itemNumber, customLabel, hasPhotos }]
 * @param {Object?} params.ai from createAiMatcher, or null when the AI is off
 * @param {Object?} params.room { [draftId]: photos it can still take }, when Console limits it
 * @param {Function?} params.onProgress ({ done, total }) while the AI sorts
 * @returns {Promise<{ board, groupOf: Object, aiNote: string|null, asked: number }>}
 */
export const sortIntoDrafts = async params => {
  const { photos, drafts, ai = null, room = null, onProgress = () => {} } = params;
  let board = core.createBoard(drafts.map(d => d.id), photos.map(p => p.id));
  const readable = photos.filter(p => p.readable);
  board = core.noteUnsorted(board, photos.filter(p => !p.readable).map(p => p.id), 'unreadable');

  // 1. File and folder names
  const keys = core.draftNameKeys(drafts);
  const named = {};
  readable.forEach(photo => {
    const draftId = core.matchByName(photo.path || photo.name, keys);
    if (draftId) {
      named[photo.id] = draftId;
    }
  });

  // 2. Groups of photos taken together
  const groups = core.groupPhotos(readable);
  const cameraTimes = {};
  readable.forEach(photo => {
    if (photo.timeSource === 'camera' && photo.takenAt != null) {
      cameraTimes[photo.id] = photo.takenAt;
    }
  });
  const groupOf = {};
  const firstInGroup = {};
  const forAi = [];
  groups.forEach(group => {
    group.photoIds.forEach(id => {
      groupOf[id] = group.id;
    });
    firstInGroup[group.photoIds[0]] = true;
    const namedIds = group.photoIds.filter(id => named[id]);
    namedIds.forEach(id => {
      board = core.movePhotos(board, [id], named[id], { how: 'name', room });
    });
    const rest = group.photoIds.filter(id => !named[id]);
    if (rest.length === 0) {
      return;
    }
    const targets = [...new Set(namedIds.map(id => named[id]))];
    if (targets.length === 1) {
      board = core.movePhotos(board, rest, targets[0], { how: 'group', room });
    } else {
      forAi.push({ id: group.id, photoIds: rest });
    }
  });

  // 3. The AI, one group at a time
  let aiNote = null;
  let asked = 0;
  if (forAi.length > 0) {
    const started = ai
      ? await ai.start({ photos: photos.length, groups: forAi.length })
      : { ok: false, error: 'off' };
    if (!started.ok) {
      aiNote = aiStartNote(started.error);
      forAi.forEach(group => {
        board = core.noteUnsorted(board, group.photoIds, aiNote);
      });
    } else {
      let budget = Number.isInteger(started.maxGroups) ? started.maxGroups : forAi.length;
      let round = forAi.slice(0, budget);
      forAi.slice(budget).forEach(group => {
        board = core.noteUnsorted(board, group.photoIds, 'ai-cap');
      });
      let total = round.length;
      while (round.length > 0) {
        budget -= round.length;
        const doneBefore = asked;
        const totalNow = total;
        const results = await ai.match(round, done =>
          onProgress({ done: doneBefore + done, total: totalNow })
        );
        asked += round.length;
        const applied = applyAiResults(board, round, results, room, cameraTimes);
        // Halves of a group get one more look each, while the sort has looks left
        const again = applied.again.slice(0, Math.max(0, budget));
        const notAgain = applied.again
          .slice(again.length)
          .reduce((ids, group) => [...ids, ...group.photoIds], []);
        board = core.noteUnsorted(applied.board, notAgain, 'not-sure');
        again.forEach(group =>
          group.photoIds.forEach(id => {
            groupOf[id] = group.id;
          })
        );
        round = again;
        total += again.length;
      }
    }
  }

  // Unsorted in the order the photos were taken, a group's photos side by side
  const rank = {};
  groups.forEach(group => {
    group.photoIds.forEach(id => {
      rank[id] = Object.keys(rank).length;
    });
  });
  const rankOf = id => (rank[id] == null ? Number.MAX_SAFE_INTEGER : rank[id]);
  board = { ...board, unsorted: [...board.unsorted].sort((a, b) => rankOf(a) - rankOf(b)) };

  // 4. A main photo for each draft that has none yet
  const scores = {};
  readable.forEach(photo => {
    scores[photo.id] = core.mainPhotoScore({
      ...(photo.quality || {}),
      firstInGroup: !!firstInGroup[photo.id],
    });
  });
  board = core.suggestMainPhotos(board, scores, drafts.filter(d => !d.hasPhotos).map(d => d.id));

  return { board, groupOf, aiNote, asked };
};

// ================ Sharetribe ================ //

/**
 * Uploads one cleaned photo, the way the sell form does. Answers the new image's ID.
 */
export const uploadListingPhoto = file => (dispatch, getState, sdk) =>
  sdk.images.upload({ image: file }, { expand: false }).then(response => response.data.data.id);

/**
 * Adds uploaded photos to a draft, after the photos it already has (its main photo stays).
 */
export const addPhotosToDraft = (draftId, imageIds) => (dispatch, getState, sdk) => {
  const id = new UUID(draftId);
  return sdk.ownListings
    .show({ id, include: ['images'], 'fields.image': ['variants.square-small'] })
    .then(response => {
      const existing = (response?.data?.data?.relationships?.images?.data || []).map(i => i.id);
      return sdk.ownListings.update({ id, images: [...existing, ...imageIds] }, { expand: false });
    });
};
