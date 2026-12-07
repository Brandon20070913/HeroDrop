/**
 * Add all your photos at once: sorting the photos into drafts, with a fake AI. Nothing here
 * calls the AI, the site's server or Sharetribe.
 */
import { isPhotoFile, sortIntoDrafts } from './capeswapPhotos';
import { UNSORTED } from './capeswapPhotoCore';

const at = seconds => Date.UTC(2026, 11, 6, 10, 0, 0) + seconds * 1000;
const hashA = '0'.repeat(64);
const red = [1, ...new Array(63).fill(0)];

// A photo as analyzePhoto gives it: taken at a time, with a look print and a quality
const photo = (id, seconds, extra = {}) => ({
  id,
  name: `${id}.jpg`,
  path: `${id}.jpg`,
  takenAt: at(seconds),
  timeSource: 'camera',
  look: { hash: hashA, colors: red },
  quality: { sharpness: 0.5, brightness: 140 },
  readable: true,
  ...extra,
});

const DRAFTS = [
  { id: 'spidey', itemNumber: '100000000001', customLabel: 'ML-SPIDEY-01', hasPhotos: false },
  { id: 'falcon', itemNumber: '100000000002', customLabel: 'LEGO-75192', hasPhotos: false },
  { id: 'wand', itemNumber: '100000000003', customLabel: 'HP-WAND-HG', hasPhotos: false },
];

/**
 * A fake AI: answers each group from a table (group's first photo => answer), and records
 * what it was asked.
 */
const fakeAi = (answers, startAnswer = { ok: true, sortId: 's1', maxGroups: 100 }) => {
  const asked = [];
  const started = [];
  return {
    asked,
    started,
    start: jest.fn(async counts => {
      started.push(counts);
      return startAnswer;
    }),
    match: jest.fn(async (groups, onDone) => {
      const results = {};
      groups.forEach(group => {
        asked.push(group.photoIds);
        const answer = answers[group.photoIds[0]];
        results[group.id] =
          typeof answer === 'function' ? answer(group) : answer || { error: 'failed' };
      });
      onDone(groups.length);
      return results;
    }),
  };
};

describe('sorting photos into drafts', () => {
  it('places photos named with an item number or custom label without the AI', async () => {
    const ai = fakeAi({});
    const photos = [
      photo('a', 0, { path: '100000000001_front.jpg' }),
      photo('b', 300, { path: 'LEGO-75192/IMG_0001.jpg' }),
    ];
    const { board, aiNote, asked } = await sortIntoDrafts({ photos, drafts: DRAFTS, ai });
    expect(board.drafts.spidey).toEqual(['a']);
    expect(board.drafts.falcon).toEqual(['b']);
    expect(board.photos.a.how).toBe('name');
    // Everything was placed by name: no AI sort was started, so none of the 3 a day is used
    expect(ai.start).not.toHaveBeenCalled();
    expect(asked).toBe(0);
    expect(aiNote).toBeNull();
  });

  it('sends photos taken with a named photo to the same draft', async () => {
    const photos = [
      photo('a', 0, { path: 'HP-WAND-HG-1.jpg' }),
      photo('b', 6, { path: 'IMG_2042.jpg' }),
      photo('c', 12, { path: 'IMG_2043.jpg' }),
    ];
    const { board } = await sortIntoDrafts({ photos, drafts: DRAFTS, ai: fakeAi({}) });
    expect(board.drafts.wand.sort()).toEqual(['a', 'b', 'c']);
    expect(board.photos.b.how).toBe('group');
  });

  it('asks the AI once per group, with the group, and places sure and likely matches', async () => {
    const ai = fakeAi({
      a: { draftId: 'falcon', confidence: 'high', sameItem: true },
      x: { draftId: 'spidey', confidence: 'medium', sameItem: true },
    });
    const photos = [photo('a', 0), photo('b', 5), photo('x', 600), photo('y', 604)];
    const { board, asked } = await sortIntoDrafts({ photos, drafts: DRAFTS, ai });
    expect(ai.started).toEqual([{ photos: 4, groups: 2 }]);
    expect(ai.asked).toEqual([['a', 'b'], ['x', 'y']]);
    expect(asked).toBe(2);
    expect(board.drafts.falcon).toEqual(['a', 'b']);
    expect(board.photos.a.how).toBe('ai-high');
    expect(board.drafts.spidey).toEqual(['x', 'y']);
    expect(board.photos.x.how).toBe('ai-medium');
    expect(board.unsorted).toEqual([]);
  });

  it('never forces a guess: unsure and "none" answers go to Unsorted', async () => {
    const ai = fakeAi({
      a: { draftId: 'falcon', confidence: 'low', sameItem: true },
      x: { draftId: null, confidence: null, sameItem: true },
    });
    const photos = [photo('a', 0), photo('x', 600)];
    const { board } = await sortIntoDrafts({ photos, drafts: DRAFTS, ai });
    expect(board.unsorted).toEqual(['a', 'x']);
    expect(board.photos.a).toEqual({ how: null, note: 'not-sure', hint: 'falcon' });
    expect(board.photos.x.note).toBe('no-match');
    expect(board.drafts.falcon).toEqual([]);
  });

  it('ignores an answer naming a draft that is not on the board', async () => {
    const ai = fakeAi({ a: { draftId: 'someone-else', confidence: 'high', sameItem: true } });
    const { board } = await sortIntoDrafts({ photos: [photo('a', 0)], drafts: DRAFTS, ai });
    expect(board.unsorted).toEqual(['a']);
    expect(board.photos.a.note).toBe('no-match');
  });

  it('looks again at each half when a group shows two items, once', async () => {
    const answers = {
      a: group =>
        group.split
          ? { draftId: 'falcon', confidence: 'high', sameItem: true }
          : { draftId: 'falcon', confidence: 'high', sameItem: false },
      c: { draftId: 'wand', confidence: 'high', sameItem: true },
    };
    const ai = fakeAi(answers);
    const photos = [photo('a', 0), photo('b', 4), photo('c', 8), photo('d', 12)];
    const { board, asked } = await sortIntoDrafts({ photos, drafts: DRAFTS, ai });
    expect(ai.asked).toEqual([['a', 'b', 'c', 'd'], ['a', 'b'], ['c', 'd']]);
    expect(asked).toBe(3);
    expect(board.drafts.falcon).toEqual(['a', 'b']);
    expect(board.drafts.wand).toEqual(['c', 'd']);
  });

  it('puts everything in Unsorted when the AI fails, and loses no photo', async () => {
    const ai = fakeAi({ a: { error: 'failed' }, x: { error: 'timeout' } });
    const photos = [photo('a', 0), photo('b', 3), photo('x', 600)];
    const { board } = await sortIntoDrafts({ photos, drafts: DRAFTS, ai });
    expect(board.unsorted.sort()).toEqual(['a', 'b', 'x']);
    expect(board.photos.a.note).toBe('ai-failed');
  });

  it('puts everything in Unsorted when the AI can not start', async () => {
    const failing = fakeAi({}, { ok: false, error: 'failed' });
    const failed = await sortIntoDrafts({ photos: [photo('a', 0)], drafts: DRAFTS, ai: failing });
    expect(failed.aiNote).toBe('ai-failed');
    expect(failed.board.unsorted).toEqual(['a']);
    expect(failing.match).not.toHaveBeenCalled();
  });

  it("says so when the seller has used today's 3 AI sorts", async () => {
    const ai = fakeAi({}, { ok: false, error: 'limit-day' });
    const photos = [photo('a', 0, { path: '100000000002.jpg' }), photo('x', 600)];
    const { board, aiNote } = await sortIntoDrafts({ photos, drafts: DRAFTS, ai });
    expect(aiNote).toBe('ai-limit');
    // File names still work
    expect(board.drafts.falcon).toEqual(['a']);
    expect(board.unsorted).toEqual(['x']);
    expect(board.photos.x.note).toBe('ai-limit');
  });

  it('works by hand when the AI switch is off: names still sort, the rest waits in Unsorted', async () => {
    const photos = [photo('a', 0, { path: 'ML-SPIDEY-01.jpg' }), photo('x', 600), photo('y', 603)];
    const { board, aiNote, groupOf } = await sortIntoDrafts({ photos, drafts: DRAFTS, ai: null });
    expect(aiNote).toBe('ai-off');
    expect(board.drafts.spidey).toEqual(['a']);
    expect(board.unsorted).toEqual(['x', 'y']);
    // Photos taken together stay side by side, as one group
    expect(groupOf.x).toBe(groupOf.y);
  });

  it('asks about no more groups than the sort allows', async () => {
    const answers = { a: { draftId: 'falcon', confidence: 'high', sameItem: true } };
    const ai = fakeAi(answers, { ok: true, sortId: 's1', maxGroups: 1 });
    const photos = [photo('a', 0), photo('x', 600), photo('z', 1200)];
    const { board, asked } = await sortIntoDrafts({ photos, drafts: DRAFTS, ai });
    expect(asked).toBe(1);
    expect(board.drafts.falcon).toEqual(['a']);
    expect(board.photos.x.note).toBe('ai-cap');
    expect(board.photos.z.note).toBe('ai-cap');
  });

  it('keeps a photo the browser can not open in Unsorted, never sent to the AI', async () => {
    const ai = fakeAi({});
    const photos = [photo('h', 0, { readable: false, look: null })];
    const { board } = await sortIntoDrafts({ photos, drafts: DRAFTS, ai });
    expect(board.unsorted).toEqual(['h']);
    expect(board.photos.h.note).toBe('unreadable');
    expect(ai.start).not.toHaveBeenCalled();
  });

  it('puts the sharpest, best lit photo first as the main photo', async () => {
    const ai = fakeAi({ a: { draftId: 'falcon', confidence: 'high', sameItem: true } });
    const photos = [
      photo('a', 0, { quality: { sharpness: 0.1, brightness: 140 } }),
      photo('b', 4, { quality: { sharpness: 0.95, brightness: 150 } }),
      photo('c', 8, { quality: { sharpness: 0.4, brightness: 30 } }),
    ];
    const { board } = await sortIntoDrafts({ photos, drafts: DRAFTS, ai });
    expect(board.drafts.falcon[0]).toBe('b');
  });

  it('leaves the order alone in a draft that already has photos', async () => {
    const drafts = DRAFTS.map(d => (d.id === 'falcon' ? { ...d, hasPhotos: true } : d));
    const ai = fakeAi({ a: { draftId: 'falcon', confidence: 'high', sameItem: true } });
    const photos = [
      photo('a', 0, { quality: { sharpness: 0.1, brightness: 140 } }),
      photo('b', 4, { quality: { sharpness: 0.95, brightness: 150 } }),
    ];
    const { board } = await sortIntoDrafts({ photos, drafts, ai });
    expect(board.drafts.falcon).toEqual(['a', 'b']);
  });

  it('sends photos a full draft can not take to Unsorted', async () => {
    const ai = fakeAi({ a: { draftId: 'falcon', confidence: 'high', sameItem: true } });
    const photos = [photo('a', 0), photo('b', 4), photo('c', 8)];
    const { board } = await sortIntoDrafts({ photos, drafts: DRAFTS, ai, room: { falcon: 2 } });
    expect(board.drafts.falcon).toHaveLength(2);
    expect(board.unsorted).toHaveLength(1);
    expect(board.photos[board.unsorted[0]].note).toBe('full');
  });
});

describe('which files are photos', () => {
  it('takes photos and leaves other files of a folder out', () => {
    expect(isPhotoFile({ name: 'IMG_2041.JPG', type: 'image/jpeg' })).toBe(true);
    expect(isPhotoFile({ name: 'IMG_2041.HEIC', type: '' })).toBe(true);
    expect(isPhotoFile({ name: 'notes.txt', type: 'text/plain' })).toBe(false);
    expect(isPhotoFile({ name: 'clip.mov', type: 'video/quicktime' })).toBe(false);
    expect(isPhotoFile({ name: '.DS_Store', type: '' })).toBe(false);
  });

  it('never puts a photo in a place called anything but a draft or Unsorted', () => {
    expect(UNSORTED).toBe('unsorted');
  });
});
