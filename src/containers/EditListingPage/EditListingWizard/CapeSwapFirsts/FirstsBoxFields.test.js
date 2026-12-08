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
