import {
  preorderWordsCheck,
  firstsDetailsInitialValues,
  firstsDetailsUpdate,
} from './FirstsDetailsFields';

const intl = { formatMessage: ({ id }) => id };
const PURCHASE = 'default-purchase/release-1';

describe('In-Hand Promise (8) on the first step', () => {
  it('refuses the preorder words while it is on', () => {
    const check = preorderWordsCheck(intl, true);
    expect(check('Statue, PRE-ORDER now')).toBe('HeroDrop.firsts.inHand.preorderBlocked');
    expect(check('Coming soon: Batman')).toBe('HeroDrop.firsts.inHand.preorderBlocked');
    expect(check('Statue in hand, ships today')).toBe(undefined);
    expect(check(undefined)).toBe(undefined);
    expect(preorderWordsCheck(intl, false)('Pre-order')).toBe(undefined);
  });

  it('saves the tick only for bought items while it is on', () => {
    expect(firstsDetailsInitialValues({ inHand: true })).toEqual({
      firstsInHand: true,
      firstsMature: undefined,
    });
    expect(firstsDetailsInitialValues({})).toEqual({
      firstsInHand: false,
      firstsMature: undefined,
    });
    const values = { transactionProcessAlias: PURCHASE, firstsInHand: true };
    expect(firstsDetailsUpdate(values, { inHand: true })).toEqual({ inHand: true });
    expect(firstsDetailsUpdate(values, { inHand: false })).toEqual({});
    const inquiry = { transactionProcessAlias: 'default-inquiry/release-1', firstsInHand: true };
    expect(firstsDetailsUpdate(inquiry, { inHand: true })).toEqual({});
  });
});

describe('Family Mode (10) on the first step', () => {
  it('reads the saved answer back as Yes or No', () => {
    expect(firstsDetailsInitialValues({ mature: true }).firstsMature).toBe('yes');
    expect(firstsDetailsInitialValues({ mature: false }).firstsMature).toBe('no');
    expect(firstsDetailsInitialValues({ mature: 'yes' }).firstsMature).toBe(undefined);
  });

  it('saves the answer as true or false while it is on, for bought items', () => {
    const yes = { transactionProcessAlias: PURCHASE, firstsMature: 'yes' };
    const no = { transactionProcessAlias: PURCHASE, firstsMature: 'no' };
    expect(firstsDetailsUpdate(yes, { familyMode: true })).toEqual({ mature: true });
    expect(firstsDetailsUpdate(no, { familyMode: true })).toEqual({ mature: false });
    expect(firstsDetailsUpdate(yes, { familyMode: false })).toEqual({});
    expect(
      firstsDetailsUpdate({ transactionProcessAlias: PURCHASE }, { familyMode: true })
    ).toEqual({});
    const both = { ...no, firstsInHand: true };
    expect(firstsDetailsUpdate(both, { familyMode: true, inHand: true })).toEqual({
      inHand: true,
      mature: false,
    });
  });
});
