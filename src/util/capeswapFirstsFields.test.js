import {
  firstsDataOf,
  withoutFirstsFields,
  isSearchableField,
  imageIdWithLabel,
  labelledImageOf,
  withImageLabel,
  LIGHTS_TESTED,
  hasBoxToMap,
  remapPhotoNumbers,
} from './capeswapFirstsFields';
import {
  isCareDone,
  isBoxMapDone,
  firstsTabsAfterPhotos,
} from '../containers/EditListingPage/EditListingWizard/CapeSwapFirsts/firstsTabs';

describe('CapeSwap Firsts fields', () => {
  it('leaves the Firsts fields out of the generic lists, but keeps brand', () => {
    const fields = [
      { key: 'universe' },
      { key: 'mature' },
      { key: 'retailPrice' },
      { key: 'brand' },
    ];
    expect(withoutFirstsFields(fields).map(f => f.key)).toEqual(['universe', 'brand']);
  });

  it('reads values and drops the wrong kinds', () => {
    const data = firstsDataOf({
      retailPrice: 23500,
      releaseYear: 2019,
      smokeFree: true,
      petFree: 'yes',
      mature: false,
      boxWeightLb: 28,
      boxLengthIn: 30,
      editionNumber: 12.5,
    });
    expect(data.retailPrice).toBe(23500);
    expect(data.releaseYear).toBe(2019);
    expect(data.care.smokeFree).toBe(true);
    expect(data.care.petFree).toBe(false);
    expect(data.mature).toBe(false);
    expect(data.box).toEqual({ weightLb: 28, lengthIn: 30, widthIn: null, heightIn: null });
    expect(data.editionNumber).toBe(null);
    expect(firstsDataOf({ retailPrice: -5 }).retailPrice).toBe(null);
  });

  it('knows a searchable Console field and finds a labelled photo', () => {
    const fields = [{ key: 'mature', filterConfig: { indexForSearch: true } }];
    expect(isSearchableField(fields, 'mature')).toBe(true);
    expect(isSearchableField(fields, 'smokeFree')).toBe(false);
    expect(imageIdWithLabel({ imageLabels: { a: 'x', b: 'lights-tested' } }, 'lights-tested')).toBe(
      'b'
    );
  });

  it('moves the "lights-tested" label and finds the photo only while it is a listing photo', () => {
    const publicData = { imageLabels: { a: 'other', b: LIGHTS_TESTED } };
    expect(withImageLabel(publicData, LIGHTS_TESTED, 'c')).toEqual({
      a: 'other',
      c: LIGHTS_TESTED,
    });
    expect(withImageLabel(publicData, LIGHTS_TESTED, null)).toEqual({ a: 'other' });
    const listing = { attributes: { publicData }, images: [{ id: { uuid: 'a' } }] };
    expect(labelledImageOf(listing, LIGHTS_TESTED)).toBe(null);
    const withPhoto = { ...listing, images: [{ id: { uuid: 'b' } }] };
    expect(labelledImageOf(withPhoto, LIGHTS_TESTED)).toEqual({ id: { uuid: 'b' } });
  });

  it('counts Care as done once answered, with the lit-up photo when it has lights', () => {
    const answers = { smokeFree: true, petFree: false, sunSafe: false, displayedInCase: false };
    const listingWith = (publicData, images = []) => ({ attributes: { publicData }, images });
    expect(isCareDone(listingWith({}))).toBe(false);
    expect(isCareDone(listingWith({ ...answers, lightsUp: false }))).toBe(true);
    expect(isCareDone(listingWith({ ...answers, lightsUp: true }))).toBe(false);
    const labelled = { ...answers, lightsUp: true, imageLabels: { p1: LIGHTS_TESTED } };
    expect(isCareDone(listingWith(labelled, [{ id: { uuid: 'p1' } }]))).toBe(true);
  });

  it('maps a box only for a boxed item that is not graded', () => {
    const rules = { skipBox: ['no-box'], skipCondition: ['graded'] };
    expect(hasBoxToMap({ box: 'sealed', condition: 'new-sealed' }, rules)).toBe(true);
    expect(hasBoxToMap({ box: 'opened', condition: 'good' }, rules)).toBe(true);
    expect(hasBoxToMap({ box: 'no-box', condition: 'good' }, rules)).toBe(false);
    expect(hasBoxToMap({ box: 'sealed', condition: 'graded' }, rules)).toBe(false);
    expect(hasBoxToMap({ condition: 'good' }, rules)).toBe(false);
    const switches = { careBadges: true, boxMap: true };
    const boxed = { attributes: { publicData: { box: 'sealed' } } };
    expect(firstsTabsAfterPhotos(switches, boxed)).toEqual(['care', 'box-condition']);
    expect(firstsTabsAfterPhotos({ ...switches, boxMap: false }, boxed)).toEqual(['care']);
    expect(firstsTabsAfterPhotos(switches, { attributes: { publicData: {} } })).toEqual(['care']);
  });

  it('never maps a comic box, even with a box answer saved earlier (Extra 1)', () => {
    const rules = { skipBox: ['no-box'], skipCategories: ['comics'] };
    expect(hasBoxToMap({ box: 'opened', categoryLevel1: 'comics' }, rules)).toBe(false);
    expect(hasBoxToMap({ box: 'opened', categoryLevel1: 'statues' }, rules)).toBe(true);
    const switches = { careBadges: true, boxMap: true };
    const comic = { attributes: { publicData: { box: 'sealed', categoryLevel1: 'comics' } } };
    expect(firstsTabsAfterPhotos(switches, comic)).toEqual(['care']);
    expect(firstsTabsAfterPhotos(switches, comic, [], { quickList: true })).toEqual([]);
  });

  it('counts the box step done with "No box flaws" or good dots', () => {
    const listingWith = publicData => ({ attributes: { publicData } });
    expect(isBoxMapDone(listingWith({}))).toBe(false);
    expect(isBoxMapDone(listingWith({ boxNoFlaws: true }))).toBe(true);
    const dot = { face: 'front', x: 0.1, y: 0.1, type: 'dent', imageIndex: 0, note: '' };
    expect(isBoxMapDone(listingWith({ boxFlaws: [dot] }))).toBe(true);
    expect(isBoxMapDone(listingWith({ boxFlaws: [{ ...dot, type: 'x' }] }))).toBe(false);
  });

  it('keeps the dots on their photos when photos move or go', () => {
    const publicData = {
      boxFlaws: [
        { face: 'front', imageIndex: 0 },
        { face: 'top', imageIndex: 2 },
        { face: 'side', imageIndex: null },
      ],
    };
    expect(remapPhotoNumbers(publicData, ['a', 'b', 'c'], ['c', 'a'])).toEqual({
      boxFlaws: [
        { face: 'front', imageIndex: 1 },
        { face: 'top', imageIndex: 0 },
        { face: 'side', imageIndex: null },
      ],
    });
    expect(remapPhotoNumbers(publicData, ['a', 'b', 'c'], ['a', 'x', 'c'])).toEqual({});
    expect(remapPhotoNumbers(publicData, ['a', 'b', 'c'], ['b', 'c'])).toEqual({
      boxFlaws: [
        { face: 'front', imageIndex: null },
        { face: 'top', imageIndex: 1 },
        { face: 'side', imageIndex: null },
      ],
    });
    expect(remapPhotoNumbers({}, ['a'], [])).toEqual({});
  });
});
