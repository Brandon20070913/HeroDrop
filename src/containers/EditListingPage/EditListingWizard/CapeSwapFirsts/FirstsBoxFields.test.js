import {
  BOX_FIELDS,
  boxFieldCheck,
  firstsBoxInitialValues,
  firstsBoxUpdate,
} from './FirstsBoxFields';

const intl = { formatMessage: ({ id }) => id };
const filled = {
  firstsBoxWeightLb: '28',
  firstsBoxLengthIn: '30',
  firstsBoxWidthIn: '20.25',
  firstsBoxHeightIn: '18',
};

describe('Delivery Heads-Up (9): the box fields', () => {
  it('asks for all four or none, each a number in range', () => {
    const [weight, length] = BOX_FIELDS;
    expect(boxFieldCheck(intl, weight)('', {})).toBe(undefined);
    expect(boxFieldCheck(intl, weight)('', { firstsBoxLengthIn: '30' })).toBe(
      'HeroDrop.firsts.boxSize.needAll'
    );
    expect(boxFieldCheck(intl, weight)('151', filled)).toBe(
      'HeroDrop.firsts.boxSize.numberInvalid'
    );
    expect(boxFieldCheck(intl, length)('abc', filled)).toBe(
      'HeroDrop.firsts.boxSize.numberInvalid'
    );
    expect(boxFieldCheck(intl, length)('30', filled)).toBe(undefined);
  });

  it('saves numbers, or clears them all', () => {
    expect(firstsBoxUpdate(filled, true, true)).toEqual({
      boxWeightLb: 28,
      boxLengthIn: 30,
      boxWidthIn: 20.3,
      boxHeightIn: 18,
    });
    expect(firstsBoxUpdate({}, true, true)).toEqual({
      boxWeightLb: null,
      boxLengthIn: null,
      boxWidthIn: null,
      boxHeightIn: null,
    });
    expect(firstsBoxUpdate(filled, false, true)).toEqual({});
    expect(firstsBoxUpdate(filled, true, false)).toEqual({});
    expect(firstsBoxInitialValues({ boxWeightLb: 2.5 })).toEqual({
      firstsBoxWeightLb: '2.5',
      firstsBoxLengthIn: '',
      firstsBoxWidthIn: '',
      firstsBoxHeightIn: '',
    });
  });
});

describe('Shipping price helper: Use this price fills the box when it is blank', () => {
  const { helperBoxValues } = require('./FirstsBoxFields');
  const parcel = { lengthIn: 14, widthIn: 10, heightIn: 4, weightLb: 2.5 };
  const blank = {
    firstsBoxWeightLb: '',
    firstsBoxLengthIn: '',
    firstsBoxWidthIn: '',
    firstsBoxHeightIn: '',
  };

  it('fills all four when all four are blank', () => {
    expect(helperBoxValues(blank, parcel)).toEqual({
      firstsBoxWeightLb: '2.5',
      firstsBoxLengthIn: '14',
      firstsBoxWidthIn: '10',
      firstsBoxHeightIn: '4',
    });
    expect(helperBoxValues({}, parcel)).not.toBe(null);
  });

  it('keeps what the seller typed, and fills nothing without a whole box', () => {
    expect(helperBoxValues({ ...blank, firstsBoxWeightLb: '3' }, parcel)).toBe(null);
    expect(helperBoxValues(blank, null)).toBe(null);
    expect(helperBoxValues(blank, { ...parcel, heightIn: null })).toBe(null);
    expect(helperBoxValues(blank, { ...parcel, weightLb: 200 })).toBe(null);
  });
});

describe("Shipping price helper: the helper's box is saved with the listing", () => {
  const { helperBoxUpdate } = require('./FirstsBoxFields');

  it('saves the whole box while the listing ships, and nothing otherwise', () => {
    const parcel = { lengthIn: 14, widthIn: 10, heightIn: 4, weightLb: 2.5 };
    expect(helperBoxUpdate(parcel, true)).toEqual({ capeswapHelperBox: parcel });
    expect(helperBoxUpdate(parcel, false)).toEqual({});
    expect(helperBoxUpdate(null, true)).toEqual({});
    expect(helperBoxUpdate({ ...parcel, widthIn: '' }, true)).toEqual({});
  });
});
