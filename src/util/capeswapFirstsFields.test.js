import {
  firstsDataOf,
  withoutFirstsFields,
  isSearchableField,
  imageIdWithLabel,
} from './capeswapFirstsFields';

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
});
