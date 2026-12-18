/**
 * Trust rebuild (6-4): this month's leaderboards. Every order and member here is made up for the
 * test only.
 */
import { withTrustSwitches } from './testHelpers';
import settings from '../config/configCapeSwapTrust';
import {
  collectorCandidates,
  collectorEntryOf,
  monthlyDealsOf,
  monthOf,
  sellerEntryOf,
  topSellers,
  troubleSeenIn,
} from './capeswapLeaderboardsCore';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const DAY = 86400000;
const DECEMBER = monthOf(NOW);

// An order between a seller and a buyer that ended with `ending` at `when`
const order = (sellerId, buyerId, when, ending = 'transition/auto-complete', extra = []) => {
  const at = new Date(when).toISOString();
  return {
    attributes: {
      transitions: [
        { transition: 'transition/confirm-payment', createdAt: at },
        ...extra.map(([transition, t]) => ({ transition, createdAt: new Date(t).toISOString() })),
        { transition: ending, createdAt: at },
      ],
    },
    relationships: {
      provider: { data: { id: { uuid: sellerId }, type: 'user' } },
      customer: { data: { id: { uuid: buyerId }, type: 'user' } },
    },
  };
};

const member = (id, { claims90 = 0, positivePercent = 98, showName, banned, rank } = {}) => ({
  id: { uuid: id },
  type: 'user',
  attributes: {
    banned: !!banned,
    deleted: false,
    profile: {
      displayName: `Name ${id}`,
      abbreviatedName: 'NM',
      publicData: showName ? { showNameOnBoards: true } : {},
      metadata: {
        ...(claims90 === null ? {} : { sellerTrust: { sales: 12, positivePercent, claims90 } }),
        ...(rank ? { rank: { level: rank } } : {}),
      },
    },
  },
  relationships: { profileImage: { data: null } },
});

const usersOf = list => new Map(list.map(u => [u.id.uuid, u]));
const noTrouble = { sellers: new Set(), buyers: new Set() };

describe('monthly leaderboards (6-4)', () => {
  withTrustSwitches({ leaderboards: true });

  describe('the month', () => {
    it('starts at midnight on the 1st, US Eastern time, and resets then', () => {
      expect(DECEMBER.key).toBe('2026-12');
      expect(new Date(DECEMBER.start).toISOString()).toBe('2026-12-01T05:00:00.000Z');
      expect(new Date(DECEMBER.end).toISOString()).toBe('2027-01-01T05:00:00.000Z');
      // 11:59 pm on November 30 in New York is still November
      expect(monthOf(Date.parse('2026-12-01T04:59:59Z')).key).toBe('2026-11');
      expect(monthOf(Date.parse('2026-12-01T05:00:00Z')).key).toBe('2026-12');
      // Summer time
      const july = monthOf(Date.parse('2027-07-15T12:00:00Z'));
      expect(new Date(july.start).toISOString()).toBe('2027-07-01T04:00:00.000Z');
      expect(new Date(july.end).toISOString()).toBe('2027-08-01T04:00:00.000Z');
      // The month the clocks change
      const march = monthOf(Date.parse('2027-03-20T12:00:00Z'));
      expect(new Date(march.start).toISOString()).toBe('2027-03-01T05:00:00.000Z');
      expect(new Date(march.end).toISOString()).toBe('2027-04-01T04:00:00.000Z');
    });

    it('follows the time zone in the settings', () => {
      expect(monthOf(Date.parse('2026-12-01T02:00:00Z'), 'UTC').key).toBe('2026-12');
      expect(monthOf(Date.parse('2026-12-01T02:00:00Z'), 'America/Los_Angeles').key).toBe(
        '2026-11'
      );
    });
  });

  describe('deals', () => {
    it('counts only orders completed this month, never cancelled or refunded ones', () => {
      const deals = monthlyDealsOf(
        [
          order('s1', 'b1', '2026-12-03T12:00:00Z'),
          order('s1', 'b2', '2026-12-04T12:00:00Z', 'transition/cancel'),
          order('s1', 'b3', '2026-12-04T12:00:00Z', 'transition/cancel-from-disputed'),
          order('s1', 'b4', '2026-12-04T12:00:00Z', 'transition/mark-received'),
          order('s1', 'b5', '2026-11-30T12:00:00Z'),
        ],
        DECEMBER
      );
      expect(deals).toEqual([
        { sellerId: 's1', buyerId: 'b1', at: Date.parse('2026-12-03T12:00:00Z') },
      ]);
    });

    it('counts repeat deals between the same two members once a month', () => {
      const deals = monthlyDealsOf(
        [
          order('s1', 'b1', '2026-12-05T12:00:00Z'),
          order('s1', 'b1', '2026-12-02T12:00:00Z'),
          order('s1', 'b1', '2026-12-08T12:00:00Z'),
          order('b1', 's1', '2026-12-06T12:00:00Z'),
          order('s1', 's1', '2026-12-06T12:00:00Z'),
        ],
        DECEMBER
      );
      expect(deals).toEqual([
        { sellerId: 's1', buyerId: 'b1', at: Date.parse('2026-12-02T12:00:00Z') },
        { sellerId: 'b1', buyerId: 's1', at: Date.parse('2026-12-06T12:00:00Z') },
      ]);
    });

    it('starts again when the month changes', () => {
      const txs = [order('s1', 'b1', '2026-12-20T12:00:00Z')];
      expect(monthlyDealsOf(txs, DECEMBER)).toHaveLength(1);
      expect(monthlyDealsOf(txs, monthOf(Date.parse('2027-01-01T05:00:00Z')))).toEqual([]);
    });
  });

  describe('a clean record', () => {
    it('finds claims against sellers, and failed deals and denied claims of buyers', () => {
      const trouble = troubleSeenIn(
        [
          // A claim against s1 ten days ago, settled for the buyer
          order('s1', 'b1', NOW - 5 * DAY, 'transition/cancel-from-disputed', [
            ['transition/dispute', NOW - 10 * DAY],
          ]),
          // A claim against s2 that the buyer lost (denied): trouble for both
          order('s2', 'b2', NOW - 5 * DAY, 'transition/mark-received-from-disputed', [
            ['transition/dispute', NOW - 10 * DAY],
          ]),
          // b3 did not pay an accepted offer in its 24 hours
          order('s3', 'b3', NOW - 40 * DAY, 'transition/expire-offer-hold'),
          // b5 only left a checkout unfinished: the payment expired (pre-launch fix 1)
          order('s5', 'b5', NOW - 40 * DAY, 'transition/expire-payment'),
          // A claim against s4 long ago
          order('s4', 'b4', NOW - 200 * DAY, 'transition/cancel-from-disputed', [
            ['transition/dispute', NOW - 200 * DAY],
          ]),
        ],
        NOW
      );
      expect([...trouble.sellers].sort()).toEqual(['s1', 's2']);
      expect([...trouble.buyers].sort()).toEqual(['b2', 'b3']);
    });
  });

  describe('top sellers', () => {
    const deals = [
      ['clean', 'b1'],
      ['clean', 'b2'],
      ['tied', 'b1'],
      ['tied', 'b2'],
      ['claims', 'b1'],
      ['claims', 'b2'],
      ['claims', 'b3'],
      ['unknown', 'b1'],
      ['unknown', 'b2'],
      ['unknown', 'b3'],
      ['banned', 'b1'],
      ['banned', 'b2'],
      ['banned', 'b3'],
      ['seen', 'b1'],
      ['seen', 'b2'],
      ['seen', 'b3'],
      ['one', 'b1'],
    ].map(([sellerId, buyerId], i) => ({ sellerId, buyerId, at: DECEMBER.start + i }));
    const users = usersOf([
      member('clean', { positivePercent: 100 }),
      member('tied', { positivePercent: 96 }),
      member('claims', { claims90: 1 }),
      member('unknown', { claims90: null }),
      member('banned', { banned: true }),
      member('seen'),
      member('one'),
    ]);

    it('lists only members with a clean record, most sales first, then the higher %', () => {
      const top = topSellers(deals, users, new Set(['seen']));
      expect(top).toEqual([
        { id: 'clean', count: 2 },
        { id: 'tied', count: 2 },
        { id: 'one', count: 1 },
      ]);
    });

    it('lists at most the number in the settings', () => {
      const before = settings.leaderboards.topCount;
      settings.leaderboards.topCount = 1;
      expect(topSellers(deals, users, new Set(['seen']))).toEqual([{ id: 'clean', count: 2 }]);
      settings.leaderboards.topCount = before;
    });

    it('sends the public name, rank, sales and "Matched the listing" %, and no amount', () => {
      const entry = sellerEntryOf(
        member('clean', { positivePercent: 97.6, rank: 'hero' }),
        new Map(),
        4
      );
      expect(entry).toEqual({
        id: 'clean',
        name: 'Name clean',
        initials: 'NM',
        image: null,
        rank: 'hero',
        sales: 4,
        matchedPercent: 98,
      });
    });
  });

  describe('top collectors', () => {
    const deals = [
      ['s1', 'often'],
      ['s2', 'often'],
      ['s3', 'often'],
      ['s1', 'twice'],
      ['s2', 'twice'],
      ['s1', 'troubled'],
      ['s2', 'troubled'],
      ['s3', 'troubled'],
      ['s4', 'troubled'],
      ['s1', 'seller-claims'],
      ['s2', 'seller-claims'],
      ['s3', 'seller-claims'],
    ].map(([sellerId, buyerId], i) => ({ sellerId, buyerId, at: DECEMBER.start + i }));
    const users = usersOf([
      member('often', { claims90: null }),
      member('twice', { claims90: null }),
      member('troubled', { claims90: null }),
      member('seller-claims', { claims90: 2 }),
    ]);

    it('picks members without trouble as a buyer or claims as a seller, most orders first', () => {
      const candidates = collectorCandidates(deals, users, {
        sellers: new Set(),
        buyers: new Set(['troubled']),
      });
      expect(candidates).toEqual([{ id: 'often', count: 3 }, { id: 'twice', count: 2 }]);
      expect(collectorCandidates(deals, users, noTrouble).map(c => c.id)).toEqual([
        'troubled',
        'often',
        'twice',
      ]);
    });

    it('never sends who a hidden collector is', () => {
      const hidden = collectorEntryOf(member('often', { rank: 'legend' }), new Map(), 3);
      expect(hidden).toEqual({ hidden: true, orders: 3 });
      expect(JSON.stringify(hidden)).not.toMatch(/often|Name|NM|legend/);
    });

    it('names a collector who turned on "Show my name"', () => {
      expect(collectorEntryOf(member('often', { showName: true }), new Map(), 3)).toEqual({
        id: 'often',
        name: 'Name often',
        initials: 'NM',
        image: null,
        rank: null,
        orders: 3,
      });
    });
  });
});
