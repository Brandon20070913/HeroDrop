/**
 * Photo proof: getting the seller's photo ready in the browser. The browser's drawing is faked
 * (the test browser has none); the photos are made up (capeswapPhotoTestPhotos.js).
 */
import * as core from './capeswapPhotoCore';
import { makeJpeg } from './capeswapPhotoTestPhotos';
import {
  prepareProofPhoto,
  PROOF_LONGEST_SIDE,
  PROOF_CHECK_LONGEST_SIDE,
  PROOF_MAX_BYTES,
  PROOF_ACCEPT,
} from './capeswapPhotos';

const ascii = text => Array.from(text).map(c => c.charCodeAt(0));

// The start of an iPhone HEIC file ("ftyp" box, brand "heic"), then filler up to `size` bytes
const heicFile = size => {
  const bytes = new Uint8Array(size);
  bytes.set([0, 0, 0, 24, ...ascii('ftypheic'), 0, 0, 0, 0, ...ascii('mif1heic')]);
  return new window.File([bytes], 'IMG_4821.HEIC', { type: 'image/heic' });
};

const readFile = file =>
  new Promise(resolve => {
    const reader = new window.FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result));
    reader.readAsArrayBuffer(file);
  });

const fromBase64 = text => Uint8Array.from(window.atob(text), c => c.charCodeAt(0));

let browser;
const realCreateElement = document.createElement.bind(document);

beforeEach(() => {
  // What the fake browser can open, the photo's size, and what its JPEG drawing gives back
  browser = {
    opens: true,
    width: 4032,
    height: 3024,
    // Worst case: a browser that writes camera and location details into its JPEGs
    drawn: makeJpeg({ exif: { orientation: 1 }, xmp: true }),
    canvases: [],
  };
  window.URL.createObjectURL = jest.fn(() => 'blob:photo');
  window.URL.revokeObjectURL = jest.fn();
  window.Image = class {
    set src(url) {
      setTimeout(() => {
        if (browser.opens) {
          this.naturalWidth = browser.width;
          this.naturalHeight = browser.height;
          this.onload();
        } else {
          this.onerror();
        }
      }, 0);
    }
  };
  jest.spyOn(document, 'createElement').mockImplementation(tag => {
    if (tag !== 'canvas') {
      return realCreateElement(tag);
    }
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({ fillRect: () => {}, drawImage: () => {} }),
      toBlob: (done, type) => done(new window.Blob([browser.drawn], { type })),
    };
    browser.canvases.push(canvas);
    return canvas;
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('Photo proof photo', () => {
  it('turns a large iPhone HEIC photo into a small JPEG with no location', async () => {
    const original = heicFile(6 * 1024 * 1024);
    const ready = await prepareProofPhoto(original);

    expect(ready.file.type).toBe('image/jpeg');
    expect(ready.file.name).toBe('photo-proof.jpg');
    expect(ready.file.size).toBeLessThan(PROOF_MAX_BYTES);
    expect(ready.file.size).toBeLessThan(original.size);
    // 4032 x 3024 drawn at 2048 x 1536 for the listing, 1600 x 1200 for the AI
    expect([ready.width, ready.height]).toEqual([PROOF_LONGEST_SIDE, 1536]);
    expect(browser.canvases.map(c => [c.width, c.height])).toEqual([
      [2048, 1536],
      [PROOF_CHECK_LONGEST_SIDE, 1200],
    ]);

    const uploaded = await readFile(ready.file);
    expect(core.photoKind(uploaded)).toBe('jpeg');
    expect(core.detailsLeft(uploaded)).toEqual([]);
    expect(core.readPhotoInfo(uploaded).hasLocation).toBe(false);

    const forAi = fromBase64(ready.check.data);
    expect(ready.check.mediaType).toBe('image/jpeg');
    expect(core.detailsLeft(forAi)).toEqual([]);
  });

  it('takes the location out of a JPEG straight from the camera too', async () => {
    const camera = new window.File([makeJpeg({ exif: { orientation: 6 } })], 'IMG_4822.JPG', {
      type: 'image/jpeg',
    });
    expect(core.readPhotoInfo(await readFile(camera)).hasLocation).toBe(true);
    const ready = await prepareProofPhoto(camera);
    expect(core.readPhotoInfo(await readFile(ready.file)).hasLocation).toBe(false);
  });

  it("says the photo type can't be opened when the browser can't read HEIC (Chrome)", async () => {
    browser.opens = false;
    await expect(prepareProofPhoto(heicFile(3 * 1024 * 1024))).rejects.toMatchObject({
      code: 'photo-type',
    });
  });

  it('says a broken JPEG is unreadable', async () => {
    browser.opens = false;
    const broken = new window.File([makeJpeg()], 'broken.jpg', { type: 'image/jpeg' });
    await expect(prepareProofPhoto(broken)).rejects.toMatchObject({ code: 'unreadable' });
  });

  it('draws smaller again when a photo is still too big', async () => {
    // The first drawing comes back over 4 MB, the next ones small
    const big = new Uint8Array(PROOF_MAX_BYTES + 1000);
    big.set(makeJpeg({ exif: false }));
    let calls = 0;
    const small = browser.drawn;
    jest.spyOn(document, 'createElement').mockImplementation(tag => {
      if (tag !== 'canvas') {
        return realCreateElement(tag);
      }
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => ({ fillRect: () => {}, drawImage: () => {} }),
        toBlob: (done, type) => {
          calls += 1;
          done(new window.Blob([calls === 1 ? big : small], { type }));
        },
      };
      browser.canvases.push(canvas);
      return canvas;
    });
    const ready = await prepareProofPhoto(heicFile(1000));
    expect(ready.width).toBe(1536);
    expect(ready.file.size).toBeLessThan(PROOF_MAX_BYTES);
  });

  it('lets the file picker offer every photo kind, HEIC included', () => {
    expect(PROOF_ACCEPT).toContain('image/*');
    expect(PROOF_ACCEPT).toContain('.heic');
  });
});
