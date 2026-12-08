import {
  firstsDataOf,
  withoutFirstsFields,
  isSearchableField,
  imageIdWithLabel,
  labelledImageOf,
  withImageLabel,
  LIGHTS_TESTED,
} from './capeswapFirstsFields';
import { isCareDone } from '../containers/EditListingPage/EditListingWizard/CapeSwapFirsts/firstsTabs';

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
});
