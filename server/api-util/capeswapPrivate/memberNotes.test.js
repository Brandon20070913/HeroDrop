/**
 * CapeSwap private notes about a member: kept in private data, trusted by their code.
 */
const { CART_KEY } = require('../capeswapCartReminder/plan');
const { CREATOR_KEY } = require('../capeswapDeals/creatorStore');
const { CODE_SEEN_KEY } = require('../capeswapDeals/orderWatch');
const { OFF_KEY } = require('../capeswapEmail/unsubscribe');
const core = require('../../../src/util/capeswapDealsCore');
const { NOTES, noteChanges, publicNotesMove, readNote, wasSaved } = require('./memberNotes');
const { expectMemberNotesPrivate } = require('./publicTestHelpers');

const env = { SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'test-secret' };
const ANN = '6b1260c9-5fc6-4123-ac37-32b8a7061aaa';
const BEA = '6b126070-7743-46ae-ae02-e562907cb120';
const KEY = core.INVITE_KEY;
const invite = { by: BEA, at: '2026-12-15T20:00:00.000Z' };

const user = (profile, id = ANN) => ({ id, attributes: { profile } });

describe('CapeSwap private notes about a member', () => {
  it('knows every note the server writes', () => {
    expect(Object.keys(NOTES).sort()).toEqual(
      [
        CART_KEY,
        CODE_SEEN_KEY,
        CREATOR_KEY,
        OFF_KEY,
        core.INVITE_KEY,
        core.INVITED_KEY,
        core.SHOP_CODE_USES_KEY,
      ].sort()
    );
    expect(() => readNote(user({}), 'capeswapOther', env)).toThrow('Unknown private note');
    expect(() => noteChanges(user({}), { capeswapOther: 1 }, env)).toThrow('Unknown private note');
  });

  it('saves nothing of a note where everyone can read it', () => {
    Object.keys(NOTES).forEach(key => {
      const changes = noteChanges(user({}), { [key]: { secret: 'in the cart' } }, env);
      expect(changes.privateData).toEqual({ [key]: { secret: 'in the cart' } });
      expect(changes.metadata[key]).toBe(null);
      expectMemberNotesPrivate(changes, ['secret', 'in the cart', key]);
    });
  });

  it('reads back what it saved, for the same member only', () => {
    const changes = noteChanges(user({}), { [KEY]: invite }, env);
    expect(readNote(user(changes), KEY, env)).toEqual({ value: invite, isBroken: false });
    // As the SDK gives the ID, and with the keys in another order
    const sdkUser = user({ ...changes, privateData: { [KEY]: { at: invite.at, by: BEA } } });
    expect(readNote({ ...sdkUser, id: { uuid: ANN } }, KEY, env).value).toEqual(invite);
    expect(readNote(user(changes, BEA), KEY, env).value).toBeUndefined();
    expect(wasSaved(user(changes), KEY, env)).toBe(true);
    expect(wasSaved(user({}), KEY, env)).toBe(false);
  });

  it('does not use a note that was changed, taken away, put back or made up', () => {
    const first = noteChanges(user({}), { [KEY]: invite }, env);
    const second = noteChanges(user(first), { [KEY]: { ...invite, rewardedAt: 'x' } }, env);
    const broken = { value: undefined, isBroken: true };
    const withNote = note => user({ ...second, privateData: { [KEY]: note } });
    expect(readNote(withNote({ ...invite, by: ANN }), KEY, env)).toEqual(broken);
    expect(readNote(withNote(undefined), KEY, env)).toEqual(broken);
    expect(readNote(withNote(invite), KEY, env)).toEqual(broken);
    expect(wasSaved(withNote(undefined), KEY, env)).toBe(true);
    expect(readNote(user({ privateData: { [KEY]: invite } }), KEY, env)).toEqual({
      value: undefined,
      isBroken: false,
    });
  });

  it('gives every member other names for the codes, so they don’t say what kind of note it is', () => {
    const names = id => Object.keys(noteChanges(user({}, id), { [KEY]: invite }, env).metadata);
    expect(names(ANN)[1]).not.toBe(names(BEA)[1]);
  });

  it('saves nothing it could not check later', () => {
    expect(() => noteChanges(user({}), { [KEY]: invite }, {})).toThrow('setup-needed');
  });
});

describe('CapeSwap private notes from before they were private', () => {
  it('count, and are moved in one write', () => {
    const before = user({
      metadata: { [KEY]: invite, [OFF_KEY]: { cart: true }, sellerStatus: 'gold' },
      privateData: { cart: ['a'] },
    });
    expect(readNote(before, KEY, env)).toEqual({ value: invite, isBroken: false });
    const changes = publicNotesMove(before, env);
    expect(changes.privateData).toEqual({ [KEY]: invite, [OFF_KEY]: { cart: true } });
    expect(changes.metadata).toMatchObject({ [KEY]: null, [OFF_KEY]: null });
    expectMemberNotesPrivate(changes, [BEA, 'cart']);
    expect(readNote(user(changes), KEY, env).value).toEqual(invite);
    expect(publicNotesMove(user(changes), env)).toBe(null);
  });

  it('are put together when an older version wrote again after the move', () => {
    const creator = { codes: ['CAPEFAN'], uses: 2, creditCents: 1400, creditedIds: ['a', 'b'] };
    const moved = noteChanges(user({}), { [CREATOR_KEY]: creator, [OFF_KEY]: { cart: true } }, env);
    const both = user({
      privateData: moved.privateData,
      metadata: {
        ...moved.metadata,
        [CREATOR_KEY]: { uses: 1, creditCents: 700, creditedIds: ['c'] },
        [OFF_KEY]: { cart: false, alerts: true },
      },
    });
    expect(readNote(both, CREATOR_KEY, env).value).toEqual({
      codes: ['CAPEFAN'],
      uses: 3,
      creditCents: 2100,
      creditedIds: ['c', 'a', 'b'],
    });
    // Nobody who switched an email off gets it again
    expect(readNote(both, OFF_KEY, env).value).toEqual({ cart: true, alerts: true });
    const again = user(publicNotesMove(both, env));
    expect(readNote(again, CREATOR_KEY, env).value.creditCents).toBe(2100);
  });
});
