/**
 * CapeSwap Follow a seller (switch FOLLOW_SELLERS): the rules the website and the server share.
 */
import {
  FOLLOWING_KEY,
  blockedWith,
  followersBySeller,
  followingOf,
  maxFollowing,
  shownFollowingOf,
  withFollow,
  withoutFollow,
} from './capeswapFollowsCore';

const id = n => `00000000-0000-4000-8000-${`${n}`.padStart(12, '0')}`;
const ANN = id(1);
const BEN = id(2);
const CAT = id(3);
const SELLER = id(10);
const OTHER = id(11);

const user = (userId, privateData = {}, more = {}) => ({
  id: { uuid: userId },
  attributes: { banned: false, deleted: false, ...more, profile: { privateData } },
});

describe('who a member follows', () => {
  it('is an empty list for a member who follows nobody, whatever was saved', () => {
    expect(followingOf(undefined)).toEqual([]);
    expect(followingOf({})).toEqual([]);
    expect(followingOf({ [FOLLOWING_KEY]: 'nope' })).toEqual([]);
    expect(followingOf({ [FOLLOWING_KEY]: [null, 12, 'not-an-id', {}] })).toEqual([]);
  });

  it('keeps each seller once, in small letters, the newest last', () => {
    expect(followingOf({ [FOLLOWING_KEY]: [SELLER, OTHER.toUpperCase(), SELLER, 'junk'] })).toEqual(
      [SELLER, OTHER]
    );
  });

  it('keeps the newest 100 at most', () => {
    const many = Array.from({ length: 130 }, (_, i) => id(1000 + i));
    const kept = followingOf({ [FOLLOWING_KEY]: many });
    expect(maxFollowing()).toBe(100);
    expect(kept).toHaveLength(100);
    expect(kept[99]).toBe(many[129]);
  });
});

describe('following and unfollowing', () => {
  it('adds a seller at the end', () => {
    expect(withFollow([SELLER], OTHER)).toEqual({ list: [SELLER, OTHER], existed: false });
  });

  it('does not add the same seller twice', () => {
    const list = [SELLER];
    const answer = withFollow(list, SELLER.toUpperCase());
    expect(answer).toEqual({ list, existed: true });
    expect(answer.list).toBe(list);
  });

  it('refuses the 101st seller', () => {
    const full = Array.from({ length: 100 }, (_, i) => id(1000 + i));
    expect(withFollow(full, SELLER)).toEqual({ problem: 'limit' });
    // A seller who is on the list already is still fine
    expect(withFollow(full, full[3]).existed).toBe(true);
  });

  it('refuses something that is not a member ID', () => {
    expect(withFollow([], 'everyone')).toEqual({ problem: 'nothing' });
    expect(withFollow([], undefined)).toEqual({ problem: 'nothing' });
  });

  it('removes a seller, and hands the same list back when they were not on it', () => {
    const list = [SELLER, OTHER];
    expect(withoutFollow(list, SELLER)).toEqual([OTHER]);
    expect(withoutFollow(list, CAT)).toBe(list);
    expect(withoutFollow(list, 'junk')).toBe(list);
  });
});

describe('blocks', () => {
  it('names everyone a member has a block with, either way', () => {
    expect(blockedWith({ capeswapBlocked: [BEN], capeswapBlockedBy: [CAT.toUpperCase()] })).toEqual(
      [BEN, CAT]
    );
    expect(blockedWith({})).toEqual([]);
  });

  it('leaves a blocked seller off the list a member is shown', () => {
    const base = { [FOLLOWING_KEY]: [SELLER, OTHER] };
    expect(shownFollowingOf(base)).toEqual([SELLER, OTHER]);
    // The member blocked the seller
    expect(shownFollowingOf({ ...base, capeswapBlocked: [SELLER] })).toEqual([OTHER]);
    // The seller blocked the member
    expect(shownFollowingOf({ ...base, capeswapBlockedBy: [OTHER] })).toEqual([SELLER]);
  });
});

describe('counting followers', () => {
  const count = (users, sellerId) => followersBySeller(users).get(sellerId)?.size || 0;

  it('counts each follower of a seller once', () => {
    const users = [
      user(SELLER),
      user(ANN, { [FOLLOWING_KEY]: [SELLER] }),
      user(BEN, { [FOLLOWING_KEY]: [SELLER, SELLER, OTHER] }),
      user(CAT),
      user(OTHER),
    ];
    expect(count(users, SELLER)).toBe(2);
    expect(count(users, OTHER)).toBe(1);
    expect(count(users, CAT)).toBe(0);
  });

  it('reads the plain text IDs the Integration API answers with', () => {
    const users = [
      { id: SELLER, attributes: { profile: {} } },
      { id: ANN, attributes: { profile: { privateData: { [FOLLOWING_KEY]: [SELLER] } } } },
    ];
    expect(count(users, SELLER)).toBe(1);
  });

  it('does not count a banned or deleted follower', () => {
    const users = [
      user(SELLER),
      user(ANN, { [FOLLOWING_KEY]: [SELLER] }, { banned: true }),
      user(BEN, { [FOLLOWING_KEY]: [SELLER] }, { deleted: true }),
      user(CAT, { [FOLLOWING_KEY]: [SELLER] }),
    ];
    expect(count(users, SELLER)).toBe(1);
  });

  it('counts nothing for a banned, deleted or unknown seller', () => {
    const users = [
      user(SELLER, {}, { banned: true }),
      user(ANN, { [FOLLOWING_KEY]: [SELLER, id(999)] }),
    ];
    expect(followersBySeller(users).size).toBe(0);
  });

  it('does not count someone following themself', () => {
    expect(count([user(SELLER, { [FOLLOWING_KEY]: [SELLER] })], SELLER)).toBe(0);
  });

  it('does not count a follow with a block between the two, whoever wrote the block down', () => {
    // Only the seller's own list says so (the copy on the follower was never saved)
    expect(
      count(
        [user(SELLER, { capeswapBlocked: [ANN] }), user(ANN, { [FOLLOWING_KEY]: [SELLER] })],
        SELLER
      )
    ).toBe(0);
    // Only the copy on the follower says so
    expect(
      count(
        [user(SELLER), user(ANN, { [FOLLOWING_KEY]: [SELLER], capeswapBlockedBy: [SELLER] })],
        SELLER
      )
    ).toBe(0);
    // The follower blocked the seller
    expect(
      count(
        [user(SELLER), user(ANN, { [FOLLOWING_KEY]: [SELLER], capeswapBlocked: [SELLER] })],
        SELLER
      )
    ).toBe(0);
    // Someone else's block changes nothing
    expect(
      count(
        [
          user(SELLER, { capeswapBlocked: [BEN] }),
          user(ANN, { [FOLLOWING_KEY]: [SELLER] }),
          user(BEN),
        ],
        SELLER
      )
    ).toBe(1);
  });

  it('is empty without members', () => {
    expect(followersBySeller([]).size).toBe(0);
    expect(followersBySeller(undefined).size).toBe(0);
  });
});
