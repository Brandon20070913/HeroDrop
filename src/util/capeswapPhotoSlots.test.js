import trust from '../config/configCapeSwapTrust';
import {
  arePhotoSlotsDone,
  imagesInSlotOrder,
  listingPhotoSlots,
  missingPhotoSlots,
  photoSlotsFor,
  photoSlotsUpdate,
  savedPhotoSlots,
  savedSkippedSlots,
  slotImages,
} from './capeswapPhotoSlots';

const ids = slots => slots.map(s => s.id);
const img = uuid => ({ id: { uuid } });
const listingOf = (publicData, images) => ({ attributes: { publicData }, images });

describe('photo slots (trust rebuild 4-3)', () => {
  it('asks for the category list, in order', () => {
    expect(ids(photoSlotsFor({ categoryLevel1: 'comics' }))).toEqual([
      'front-cover',
      'back-cover',
      'spine',
      'corners',
      'interior',
    ]);
    expect(ids(photoSlotsFor({ categoryLevel1: 'trading-cards' }))).toEqual([
      'front',
      'back',
      'four-corners',
      'surface',
    ]);
  });

  it('changes with the category', () => {
    expect(ids(photoSlotsFor({ categoryLevel1: 'statues' }))).toEqual([
      'front',
      'back',
      'base',
      'edition-number',
      'box',
    ]);
    expect(ids(photoSlotsFor({ categoryLevel1: 'lego-sets' }))[0]).toBe('box-front');
  });

  it('adds the flaw close-up, last, for any flaw', () => {
    expect(ids(photoSlotsFor({ categoryLevel1: 'comics', flaws: 'minor' })).pop()).toBe(
      'flaw-closeup'
    );
    expect(ids(photoSlotsFor({ categoryLevel1: 'comics', flaws: 'none' }))).not.toContain(
      'flaw-closeup'
    );
    // A category without a list asks only for the flaw close-up
    expect(ids(photoSlotsFor({ categoryLevel1: 'apparel', flaws: 'noticeable' }))).toEqual([
      'flaw-closeup',
    ]);
    expect(photoSlotsFor({ categoryLevel1: 'apparel', flaws: 'none' })).toEqual([]);
  });

  it('skips box photos without a box, and out-of-box photos while sealed', () => {
    expect(ids(photoSlotsFor({ categoryLevel1: 'action-figures', box: 'no-box' }))).toEqual([
      'front',
      'back',
      'contents',
    ]);
    expect(ids(photoSlotsFor({ categoryLevel1: 'action-figures', box: 'sealed' }))).toEqual([
      'box-front',
      'box-back',
    ]);
    expect(ids(photoSlotsFor({ categoryLevel1: 'lego-sets', box: 'sealed' }))).toEqual([
      'box-front',
      'box-back',
      'seals',
    ]);
    expect(ids(photoSlotsFor({ categoryLevel1: 'comics', box: 'sealed' }))).not.toContain(
      'interior'
    );
  });

  it('lets the seller skip only the slots the config allows', () => {
    const slots = photoSlotsFor({ categoryLevel1: 'comics' });
    expect(slots.find(s => s.id === 'interior').canSkip).toBe(true);
    expect(slots.find(s => s.id === 'spine').canSkip).toBe(false);
    expect(
      savedSkippedSlots({ photoSlotsSkipped: ['interior', 'spine', 'nonsense'] }, slots)
    ).toEqual(['interior']);
  });

  it('asks for nothing while the switch is off', () => {
    const before = trust.switches.photoSlots;
    trust.switches.photoSlots = false;
    try {
      expect(photoSlotsFor({ categoryLevel1: 'comics', flaws: 'minor' })).toEqual([]);
      expect(arePhotoSlotsDone(listingOf({ categoryLevel1: 'comics' }, [img('a')]))).toBe(true);
    } finally {
      trust.switches.photoSlots = before;
    }
  });

  it('matches photos to slots by any of their IDs, one slot each', () => {
    const slots = photoSlotsFor({ categoryLevel1: 'trading-cards' });
    const upload = { id: 'front.jpg_1', imageId: { uuid: 'u-1' } };
    const saved = img('s-2');
    const filled = slotImages(slots, { 'front.jpg_1': 'front', 's-2': 'back', x: 'surface' }, [
      saved,
      upload,
    ]);
    expect(filled).toEqual({ front: upload, back: saved });
    expect(ids(missingPhotoSlots(slots, filled, []))).toEqual(['four-corners', 'surface']);
    // The update uses the uploaded photo's real ID
    expect(photoSlotsUpdate(slots, filled, []).photoSlots).toEqual({
      'u-1': 'front',
      's-2': 'back',
    });
  });

  it('saves the slot photos first, in slot order, then the others', () => {
    const slots = photoSlotsFor({ categoryLevel1: 'trading-cards' });
    const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(img);
    const filled = slotImages(slots, { c: 'front', a: 'back' }, [a, b, c, d]);
    expect(imagesInSlotOrder([a, b, c, d], slots, filled)).toEqual([c, a, b, d]);
  });

  it('cleans what is saved', () => {
    expect(savedPhotoSlots({ photoSlots: { a: 'front', b: 7, c: '' } })).toEqual({ a: 'front' });
    expect(savedPhotoSlots({ photoSlots: ['front'] })).toEqual({});
    expect(savedPhotoSlots(undefined)).toEqual({});
  });

  it('is done only when every slot has a photo or is a skipped one', () => {
    const publicData = {
      categoryLevel1: 'comics',
      photoSlots: { a: 'front-cover', b: 'back-cover', c: 'spine', d: 'corners' },
    };
    const images = ['a', 'b', 'c', 'd'].map(img);
    expect(arePhotoSlotsDone(listingOf(publicData, images))).toBe(false);
    expect(
      arePhotoSlotsDone(listingOf({ ...publicData, photoSlotsSkipped: ['interior'] }, images))
    ).toBe(true);
    // A photo that was removed no longer fills its slot
    expect(
      arePhotoSlotsDone(
        listingOf({ ...publicData, photoSlotsSkipped: ['interior'] }, images.slice(1))
      )
    ).toBe(false);
  });

  it('gives the listing page its labels and the "all required photos" facts (1-4)', () => {
    const publicData = {
      categoryLevel1: 'comics',
      flaws: 'minor',
      photoSlots: {
        a: 'front-cover',
        b: 'back-cover',
        c: 'spine',
        d: 'corners',
        e: 'flaw-closeup',
      },
      photoSlotsSkipped: ['interior'],
    };
    const result = listingPhotoSlots(
      listingOf(publicData, ['a', 'b', 'c', 'd', 'e', 'f'].map(img))
    );
    expect(result.labels).toEqual(publicData.photoSlots);
    expect(result).toMatchObject({ complete: true, count: 5, skipped: ['interior'] });

    // An older listing without slots: no labels, not complete
    const old = listingPhotoSlots(listingOf({ categoryLevel1: 'comics' }, [img('a')]));
    expect(old).toMatchObject({ labels: {}, complete: false });
  });
});
