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
    expect(firstsDetailsInitialValues({ inHand: true })).toEqual({ firstsInHand: true });
    expect(firstsDetailsInitialValues({})).toEqual({ firstsInHand: false });
    const values = { transactionProcessAlias: PURCHASE, firstsInHand: true };
    expect(firstsDetailsUpdate(values, { inHand: true })).toEqual({ inHand: true });
    expect(firstsDetailsUpdate(values, { inHand: false })).toEqual({});
    const inquiry = { transactionProcessAlias: 'default-inquiry/release-1', firstsInHand: true };
    expect(firstsDetailsUpdate(inquiry, { inHand: true })).toEqual({});
  });
});
