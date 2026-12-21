/**
 * Add all your photos at once: the rules. Made-up photos only (see capeswapPhotoTestPhotos.js).
 */
import * as core from './capeswapPhotoCore';
import { makeJpeg, makePng } from './capeswapPhotoTestPhotos';

const sameBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
// Where a JPEG's image data starts (FF DA)
const scanStart = bytes => {
  for (let i = 2; i < bytes.length - 1; i += 1) {
    if (bytes[i] === 0xff && bytes[i + 1] === 0xda) {
      return i;
    }
  }
  return -1;
};

describe('reading a photo', () => {
  it('finds the time taken, the turn and a location in a JPEG', () => {
    const info = core.readPhotoInfo(makeJpeg({ exif: { orientation: 6 } }));
    expect(info.kind).toBe('jpeg');
    expect(info.orientation).toBe(6);
    expect(info.takenAt).toBe(Date.UTC(2026, 10, 2, 10, 14, 9));
    expect(info.hasLocation).toBe(true);
    expect(info.details).toEqual(['exif']);
  });

  it('reads both byte orders cameras write', () => {
    const little = core.readPhotoInfo(makeJpeg({ exif: { little: true, orientation: 3 } }));
    expect(little.orientation).toBe(3);
    expect(little.takenAt).toBe(Date.UTC(2026, 10, 2, 10, 14, 9));
    expect(little.hasLocation).toBe(true);
  });

  it('says there is no location when there is none', () => {
    const info = core.readPhotoInfo(makeJpeg({ exif: { gps: false } }));
    expect(info.hasLocation).toBe(false);
    expect(info.takenAt).not.toBeNull();
  });

  it('reads the camera details in a PNG', () => {
    const info = core.readPhotoInfo(makePng());
    expect(info.kind).toBe('png');
    expect(info.hasLocation).toBe(true);
    expect(info.details).toEqual(['exif', 'text']);
  });

  it('knows a photo by its first bytes, not its name', () => {
    expect(core.photoKind(makeJpeg())).toBe('jpeg');
    expect(core.photoKind(makePng())).toBe('png');
    const heic = Uint8Array.from([0, 0, 0, 24, ...Buffer.from('ftypheic'), 0, 0, 0, 0]);
    expect(core.photoKind(heic)).toBe('heic');
    expect(core.photoKind(Uint8Array.from(Buffer.from('hello, not a photo')))).toBe('unknown');
  });

  it('reads the size of a JPEG', () => {
    expect(core.jpegSize(makeJpeg())).toEqual({ width: 16, height: 16 });
    expect(core.jpegSize(makeJpeg({ width: 4032, height: 3024 }))).toEqual({
      width: 4032,
      height: 3024,
    });
  });
});

describe('taking out location and camera details', () => {
  it('removes EXIF with its location, XMP, IPTC and comments from a JPEG', () => {
    const photo = makeJpeg({ exif: {}, xmp: true, iptc: true, comment: true, icc: true });
    expect(core.detailsLeft(photo)).toEqual(['exif', 'xmp', 'iptc', 'comment']);

    const { bytes, removed } = core.stripPhotoDetails(photo);
    expect(removed).toEqual(['exif', 'xmp', 'iptc', 'comment']);
    expect(core.detailsLeft(bytes)).toEqual([]);
    const after = core.readPhotoInfo(bytes);
    expect(after.hasLocation).toBe(false);
    expect(after.takenAt).toBeNull();
    expect(after.details).toEqual([]);
    // No trace of the location or the address anywhere in the file
    const text = Buffer.from(bytes).toString('latin1');
    expect(text).not.toMatch(/Exif|GPS|Example Street|Springfield|Test Camera/);
  });

  it('keeps the picture itself and its colors exactly as they were', () => {
    const photo = makeJpeg({ exif: {}, icc: true });
    const { bytes } = core.stripPhotoDetails(photo);
    const imageBefore = photo.subarray(scanStart(photo));
    const imageAfter = bytes.subarray(scanStart(bytes));
    expect(sameBytes(imageBefore, imageAfter)).toBe(true);
    expect(Buffer.from(bytes).toString('latin1')).toContain('ICC_PROFILE');
    expect(core.jpegSize(bytes)).toEqual({ width: 16, height: 16 });
  });

  it('leaves a clean photo as it is', () => {
    const clean = makeJpeg({ exif: false });
    const { bytes, removed } = core.stripPhotoDetails(clean);
    expect(removed).toEqual([]);
    expect(sameBytes(bytes, clean)).toBe(true);
  });

  it('removes the EXIF and text parts of a PNG', () => {
    const { bytes, removed } = core.stripPhotoDetails(makePng());
    expect(removed).toEqual(['eXIf', 'tEXt']);
    expect(core.detailsLeft(bytes)).toEqual([]);
    expect(core.readPhotoInfo(bytes).hasLocation).toBe(false);
    expect(Buffer.from(bytes).toString('latin1')).not.toMatch(/Example Street/);
  });

  it('can not vouch for kinds it can not read, so those are redrawn by the browser', () => {
    const heic = Uint8Array.from([0, 0, 0, 24, ...Buffer.from('ftypheic'), 0, 0, 0, 0]);
    expect(core.stripPhotoDetails(heic)).toBeNull();
    expect(core.detailsLeft(heic)).toEqual(['unchecked']);
  });
});

describe('matching file names to drafts', () => {
  const drafts = [
    { id: 'spidey', itemNumber: '100000000001', customLabel: 'ML-SPIDEY-01' },
    { id: 'falcon', itemNumber: '100000000002', customLabel: 'LEGO-75192' },
    { id: 'wand', itemNumber: '100000000003', customLabel: 'HP-WAND-HG' },
    { id: 'short', itemNumber: '', customLabel: 'LEGO' },
    { id: 'twinA', itemNumber: '100000000005', customLabel: 'FUNKO-159' },
    { id: 'twinB', itemNumber: '100000000006', customLabel: 'FUNKO-159' },
  ];
  const keys = core.draftNameKeys(drafts);

  it('finds the eBay item number in a file name', () => {
    expect(core.matchByName('100000000001_front.jpg', keys)).toBe('spidey');
    expect(core.matchByName('IMG100000000002.JPG', keys)).toBe('falcon');
    expect(core.matchByName('photo 100000000003 (2).jpeg', keys)).toBe('wand');
  });

  it('does not take an item number out of a longer number', () => {
    expect(core.matchByName('91000000000012.jpg', keys)).toBeNull();
  });

  it('finds the custom label, whatever the separators and capitals', () => {
    expect(core.matchByName('ml_spidey_01 back.jpg', keys)).toBe('spidey');
    expect(core.matchByName('LEGO-75192-box-side.png', keys)).toBe('falcon');
    expect(core.matchByName('hp wand hg.HEIC', keys)).toBe('wand');
  });

  it('finds the draft from the folder the photo is in', () => {
    expect(core.matchByName('HP-WAND-HG/IMG_2041.jpg', keys)).toBe('wand');
    expect(core.matchByName('Shoot day/100000000002/IMG_0001.jpg', keys)).toBe('falcon');
  });

  it('lets the file name win over its folder', () => {
    expect(core.matchByName('HP-WAND-HG/100000000001.jpg', keys)).toBe('spidey');
  });

  it('decides nothing when a name fits two drafts', () => {
    expect(core.matchByName('100000000001-and-100000000002.jpg', keys)).toBeNull();
    // A label two drafts share is not used at all
    expect(core.matchByName('FUNKO-159.jpg', keys)).toBeNull();
    // ...but their item numbers still are
    expect(core.matchByName('100000000006.jpg', keys)).toBe('twinB');
  });

  it('ignores labels too short or plain to be sure of', () => {
    expect(keys.some(k => k.draftId === 'short' && k.kind === 'label')).toBe(false);
    expect(core.matchByName('lego-millennium-falcon.jpg', keys)).toBeNull();
    expect(core.matchByName('IMG_2041.jpg', keys)).toBeNull();
  });
});

describe('grouping photos taken together', () => {
  const look = (hash, colors) => ({ hash, colors });
  const plain = '0'.repeat(64);
  const other = '1'.repeat(64);
  const red = [1, ...new Array(63).fill(0)];
  const blue = [...new Array(63).fill(0), 1];
  const at = seconds => Date.UTC(2026, 11, 6, 10, 0, 0) + seconds * 1000;
  const photo = (id, seconds, extra = {}) => ({
    id,
    name: `${id}.jpg`,
    takenAt: seconds == null ? null : at(seconds),
    timeSource: seconds == null ? null : 'camera',
    look: look(plain, red),
    ...extra,
  });

  it('groups photos the camera took seconds apart', () => {
    const groups = core.groupPhotos([photo('a', 0), photo('b', 8), photo('c', 15)]);
    expect(groups.map(g => g.photoIds)).toEqual([['a', 'b', 'c']]);
  });

  it('starts a new group after a pause', () => {
    const groups = core.groupPhotos([photo('a', 0), photo('b', 10), photo('c', 400)]);
    expect(groups.map(g => g.photoIds)).toEqual([['a', 'b'], ['c']]);
  });

  it('keeps the next item apart when it is shot on the same backdrop a little later', () => {
    // From the test run: the same table and wall, the next item 111 seconds later
    const groups = core.groupPhotos([
      photo('spidey1', 0),
      photo('spidey2', 9),
      photo('batman1', 120),
      photo('batman2', 125),
    ]);
    expect(groups.map(g => g.photoIds)).toEqual([['spidey1', 'spidey2'], ['batman1', 'batman2']]);
    // Within a minute, photos that look alike still go together
    expect(core.groupPhotos([photo('a', 0), photo('b', 55)])).toHaveLength(1);
  });

  it('keeps photos apart when they are close in time but look nothing alike', () => {
    const groups = core.groupPhotos([photo('a', 0), photo('b', 6, { look: look(other, blue) })]);
    expect(groups.map(g => g.photoIds)).toEqual([['a'], ['b']]);
  });

  it('groups by time order, not by the order they were chosen', () => {
    const groups = core.groupPhotos([photo('late', 500), photo('first', 0), photo('next', 5)]);
    expect(groups.map(g => g.photoIds)).toEqual([['first', 'next'], ['late']]);
  });

  it('does not trust file dates when the photos were all copied at once', () => {
    const copied = ['a', 'b', 'c', 'd', 'e'].map((id, i) =>
      photo(id, 0, {
        takenAt: at(0) + i * 3,
        timeSource: 'file',
        look: look(i % 2 ? other : plain, i % 2 ? blue : red),
      })
    );
    const groups = core.groupPhotos(copied);
    expect(groups).toHaveLength(5);
  });

  it('never makes a group longer than the limit', () => {
    const many = Array.from({ length: 25 }, (_, i) => photo(`p${i}`, i * 5));
    const groups = core.groupPhotos(many);
    expect(groups.every(g => g.photoIds.length <= core.MAX_GROUP_SIZE)).toBe(true);
    expect(groups.reduce((n, g) => n + g.photoIds.length, 0)).toBe(25);
  });

  it('shows the AI only the first and the last photo of a group', () => {
    expect(core.photosForAi(['a'])).toEqual(['a']);
    expect(core.photosForAi(['a', 'b', 'c', 'd'])).toEqual(['a', 'd']);
    expect(core.AI_PHOTOS_PER_GROUP).toBe(2);
  });

  it('splits a group in two for a second look', () => {
    const halves = core.splitGroup({ id: 'g1', photoIds: ['a', 'b', 'c'] });
    expect(halves).toEqual([
      { id: 'g1a', photoIds: ['a', 'b'], split: true },
      { id: 'g1b', photoIds: ['c'], split: true },
    ]);
  });

  it('splits where the seller paused longest, when the camera says when', () => {
    const group = { id: 'g2', photoIds: ['a', 'b', 'c', 'd', 'e'] };
    const times = { a: at(0), b: at(4), c: at(9), d: at(50), e: at(55) };
    expect(core.splitGroup(group, times).map(g => g.photoIds)).toEqual([
      ['a', 'b', 'c'],
      ['d', 'e'],
    ]);
    // Even pauses: the middle
    const even = { a: at(0), b: at(5), c: at(10), d: at(15) };
    expect(
      core.splitGroup({ id: 'g3', photoIds: ['a', 'b', 'c', 'd'] }, even).map(g => g.photoIds)
    ).toEqual([['a', 'b'], ['c', 'd']]);
  });
});

describe('the sorting board and the Unsorted tray', () => {
  const fresh = () => core.createBoard(['d1', 'd2'], ['a', 'b', 'c', 'd']);

  it('starts with every photo in Unsorted', () => {
    const board = fresh();
    expect(board.unsorted).toEqual(['a', 'b', 'c', 'd']);
    expect(core.boardCounts(board)).toEqual({ placed: 0, drafts: 0, unsorted: 4 });
  });

  it('moves photos into a draft, between drafts and back to Unsorted', () => {
    let board = core.movePhotos(fresh(), ['a', 'b'], 'd1', { how: 'ai-high' });
    expect(board.drafts.d1).toEqual(['a', 'b']);
    expect(board.unsorted).toEqual(['c', 'd']);
    board = core.movePhotos(board, ['b'], 'd2');
    expect(board.drafts).toEqual({ d1: ['a'], d2: ['b'] });
    expect(board.photos.b.how).toBe('hand');
    board = core.movePhotos(board, ['a'], core.UNSORTED);
    expect(board.drafts.d1).toEqual([]);
    expect(board.unsorted).toEqual(['c', 'd', 'a']);
    expect(core.placeOf(board, 'a')).toBe(core.UNSORTED);
  });

  it('puts a dropped photo where it was dropped in a row', () => {
    let board = core.movePhotos(fresh(), ['a', 'b', 'c'], 'd1');
    board = core.movePhotos(board, ['d'], 'd1', { index: 1 });
    expect(board.drafts.d1).toEqual(['a', 'd', 'b', 'c']);
  });

  it('reorders photos and makes one the main photo', () => {
    let board = core.movePhotos(fresh(), ['a', 'b', 'c'], 'd1');
    board = core.reorderPhoto(board, 'a', 2);
    expect(board.drafts.d1).toEqual(['b', 'c', 'a']);
    board = core.setMainPhoto(board, 'c');
    expect(board.drafts.d1).toEqual(['c', 'b', 'a']);
  });

  it('deletes photos only from Unsorted, so a sorted photo is never lost by mistake', () => {
    let board = core.movePhotos(fresh(), ['a'], 'd1');
    board = core.removePhotos(board, ['a', 'b']);
    expect(board.drafts.d1).toEqual(['a']);
    expect(board.unsorted).toEqual(['c', 'd']);
    expect(board.photos.b).toBeUndefined();
  });

  it('sends photos a full draft can not take to Unsorted, marked "full"', () => {
    const board = core.movePhotos(fresh(), ['a', 'b', 'c'], 'd1', { room: { d1: 2 } });
    expect(board.drafts.d1).toEqual(['a', 'b']);
    expect(board.unsorted).toEqual(['d', 'c']);
    expect(board.photos.c.note).toBe('full');
  });

  it('keeps notes and the AI hint on photos in Unsorted', () => {
    const board = core.noteUnsorted(fresh(), ['c', 'd'], 'not-sure', 'd2');
    expect(board.photos.c).toEqual({ how: null, note: 'not-sure', hint: 'd2' });
  });

  it('says how sure a draft is from its least sure photo', () => {
    let board = core.movePhotos(fresh(), ['a'], 'd1', { how: 'name' });
    expect(core.draftSureness(board, 'd1')).toBe('name');
    board = core.movePhotos(board, ['b'], 'd1', { how: 'ai-medium' });
    expect(core.draftSureness(board, 'd1')).toBe('ai-medium');
    expect(core.draftSureness(board, 'd2')).toBeNull();
  });

  it('suggests the best photo as the main photo, unless the seller arranged it', () => {
    let board = core.movePhotos(fresh(), ['a', 'b', 'c'], 'd1', { how: 'ai-high' });
    const scores = { a: 0.2, b: 0.9, c: 0.5 };
    expect(core.suggestMainPhotos(board, scores, ['d1']).drafts.d1).toEqual(['b', 'a', 'c']);
    board = core.movePhotos(board, ['d'], 'd1');
    expect(core.suggestMainPhotos(board, { ...scores, d: 0 }, ['d1']).drafts.d1[0]).toBe('a');
  });

  it('prefers a sharp, well lit photo taken first', () => {
    const sharp = core.mainPhotoScore({ sharpness: 0.9, brightness: 140, firstInGroup: true });
    const blurry = core.mainPhotoScore({ sharpness: 0.2, brightness: 140, firstInGroup: true });
    const dark = core.mainPhotoScore({ sharpness: 0.9, brightness: 20, firstInGroup: false });
    expect(sharp).toBeGreaterThan(blurry);
    expect(sharp).toBeGreaterThan(dark);
  });

  it('takes added photos off the board', () => {
    let board = core.movePhotos(fresh(), ['a', 'b'], 'd1');
    board = core.clearAddedPhotos(board, ['a']);
    expect(board.drafts.d1).toEqual(['b']);
    expect(board.photos.a).toBeUndefined();
    expect(core.boardCounts(board)).toEqual({ placed: 1, drafts: 1, unsorted: 2 });
  });
});

describe('limits', () => {
  it('takes 300 photos at a time and shows the AI small copies only', () => {
    expect(core.PHOTOS_PER_BATCH).toBe(300);
    expect(core.AI_PHOTO_LONGEST_SIDE).toBe(512);
    expect(core.MAX_UPLOAD_BYTES).toBe(20 * 1000 * 1000);
  });
});

describe('anti-swap round 2: what an original claim photo says about itself', () => {
  it('reads the camera, the time and whether it has a place, never the place', () => {
    const details = core.readOriginalDetails(makeJpeg({ exif: {} }));
    expect(details).toMatchObject({
      kind: 'jpeg',
      model: 'Test Camera 9',
      takenText: '2026:11:02 10:14:09',
      hasLocation: true,
      aiSource: false,
      c2pa: false,
    });
    expect(JSON.stringify(details)).not.toMatch(/37|122/);
  });

  it('finds the editing program and an AI mark in the XMP', () => {
    const details = core.readOriginalDetails(
      makeJpeg({
        exif: { gps: false },
        xmpText:
          '<x:xmpmeta><rdf:Description xmp:CreatorTool="Adobe Photoshop 25.0" ' +
          'Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/compositeWithTrainedAlgorithmicMedia"/></x:xmpmeta>',
      })
    );
    expect(details.editedBy).toBe('Adobe Photoshop 25.0');
    expect(details.aiSource).toBe(true);
    expect(details.hasLocation).toBe(false);
  });

  it('notices content credentials', () => {
    expect(core.readOriginalDetails(makeJpeg({ exif: false, app11: true })).c2pa).toBe(true);
  });

  it('reads only the start of a large file', () => {
    const photo = makeJpeg({ exif: {} });
    const details = core.readOriginalDetails(photo.subarray(0, 400));
    expect(details.model).toBe('Test Camera 9');
  });

  it('says nothing it cannot read', () => {
    const details = core.readOriginalDetails(Uint8Array.from(Buffer.from('not a photo')));
    expect(details).toMatchObject({ kind: 'unknown', make: null, model: null, software: null });
  });
});
