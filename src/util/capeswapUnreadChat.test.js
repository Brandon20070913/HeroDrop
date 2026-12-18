import { types as sdkTypes } from './sdkLoader';
import {
  MAX_CHECKED_PER_SIDE,
  MAX_SEEN,
  SEEN_KEY,
  countWithUnread,
  isUnreadMessage,
  seenOf,
  seenTimeToSave,
  stillUnread,
  unreadChatsFor,
  withSeen,
} from './capeswapUnreadChat';

const { UUID } = sdkTypes;

// User friction 46: the red dot also counts orders with a message the member hasn't seen
const ME = 'me-1';
const THEM = 'them-2';
const NOW = Date.parse('2026-12-20T12:00:00.000Z');

const message = (senderId, createdAt, id = createdAt) => ({
  id: new UUID(`m-${id}`),
  attributes: { createdAt: new Date(createdAt) },
  sender: { id: new UUID(senderId) },
});

describe('which messages are new', () => {
  it('counts a message from the other person that came after what was seen', () => {
    const m = message(THEM, '2026-12-19T10:00:00.000Z');
    expect(isUnreadMessage({ message: m, currentUserId: ME, seenAt: null, now: NOW })).toBe(true);
    expect(
      isUnreadMessage({
        message: m,
        currentUserId: ME,
        seenAt: '2026-12-19T09:00:00.000Z',
        now: NOW,
      })
    ).toBe(true);
    expect(
      isUnreadMessage({
        message: m,
        currentUserId: ME,
        seenAt: '2026-12-19T10:00:00.000Z',
        now: NOW,
      })
    ).toBe(false);
  });

  it("never counts the member's own message", () => {
    const m = message(ME, '2026-12-19T10:00:00.000Z');
    expect(isUnreadMessage({ message: m, currentUserId: ME, seenAt: null, now: NOW })).toBe(false);
  });

  it('leaves out messages from before the dot started counting them, and old ones', () => {
    const beforeStart = message(THEM, '2026-12-14T23:59:00.000Z');
    expect(
      isUnreadMessage({ message: beforeStart, currentUserId: ME, seenAt: null, now: NOW })
    ).toBe(false);
    const later = Date.parse('2027-03-01T00:00:00.000Z');
    const fortyDaysOld = message(THEM, '2027-01-20T00:00:00.000Z');
    expect(
      isUnreadMessage({ message: fortyDaysOld, currentUserId: ME, seenAt: null, now: later })
    ).toBe(false);
  });

  it('reads the sender of a message straight from the API too', () => {
    const raw = {
      attributes: { createdAt: new Date('2026-12-19T10:00:00.000Z') },
      relationships: { sender: { data: { id: new UUID(THEM) } } },
    };
    expect(isUnreadMessage({ message: raw, currentUserId: ME, seenAt: null, now: NOW })).toBe(true);
  });
});

describe('marking an order as seen', () => {
  it("saves the other person's newest new message", () => {
    const messages = [
      message(THEM, '2026-12-19T08:00:00.000Z'),
      message(THEM, '2026-12-19T10:00:00.000Z'),
      message(ME, '2026-12-19T11:00:00.000Z'),
    ];
    expect(seenTimeToSave({ messages, currentUserId: ME, seenAt: null, now: NOW })).toBe(
      '2026-12-19T10:00:00.000Z'
    );
  });

  it('saves nothing when everything was already seen, or when there are no new messages', () => {
    const messages = [message(THEM, '2026-12-19T10:00:00.000Z')];
    expect(
      seenTimeToSave({
        messages,
        currentUserId: ME,
        seenAt: '2026-12-19T10:00:00.000Z',
        now: NOW,
      })
    ).toBe(null);
    expect(seenTimeToSave({ messages: [], currentUserId: ME, seenAt: null, now: NOW })).toBe(null);
    expect(
      seenTimeToSave({
        messages: [message(ME, '2026-12-19T10:00:00.000Z')],
        currentUserId: ME,
        seenAt: null,
        now: NOW,
      })
    ).toBe(null);
  });

  it('keeps the newest times only', () => {
    let seen = {};
    for (let i = 0; i < MAX_SEEN + 5; i += 1) {
      seen = withSeen(seen, `order-${i}`, new Date(Date.UTC(2026, 11, 16, 0, i)).toISOString());
    }
    expect(Object.keys(seen)).toHaveLength(MAX_SEEN);
    expect(seen['order-0']).toBeUndefined();
    expect(seen[`order-${MAX_SEEN + 4}`]).toBe('2026-12-16T00:54:00.000Z');
  });

  it("reads the times from the member's account", () => {
    const at = '2026-12-19T10:00:00.000Z';
    const currentUser = { attributes: { profile: { privateData: { [SEEN_KEY]: { a: at } } } } };
    expect(seenOf(currentUser)).toEqual({ a: at });
    expect(seenOf({ attributes: { profile: { privateData: {} } } })).toEqual({});
    expect(seenOf(null)).toEqual({});
  });
});

describe('finding chats with a new message', () => {
  // Chats come newest message first; each has its newest message or none
  const fakeSdk = chats => {
    const sdk = {
      transactions: {
        query: jest.fn(() =>
          Promise.resolve({ data: { data: chats.map(c => ({ id: new UUID(c.id) })) } })
        ),
      },
      messages: {
        query: jest.fn(({ transaction_id }) => {
          const chat = chats.find(c => c.id === transaction_id.uuid);
          const data = chat.newest
            ? [
                {
                  attributes: { createdAt: new Date(chat.newest.at) },
                  relationships: { sender: { data: { id: new UUID(chat.newest.by) } } },
                },
              ]
            : [];
          return Promise.resolve({ data: { data } });
        }),
      },
    };
    return sdk;
  };

  it("lists the chats whose newest message is the other person's and unseen", async () => {
    const sdk = fakeSdk([
      { id: 'a', newest: { at: '2026-12-19T10:00:00.000Z', by: THEM } },
      { id: 'b', newest: { at: '2026-12-18T10:00:00.000Z', by: ME } },
      { id: 'c', newest: { at: '2026-12-17T10:00:00.000Z', by: THEM } },
      { id: 'd', newest: { at: '2026-12-16T10:00:00.000Z', by: THEM } },
    ]);
    const seen = { c: '2026-12-17T10:00:00.000Z' };
    const unread = await unreadChatsFor({ sdk, only: 'sale', currentUserId: ME, seen, now: NOW });
    expect(unread).toEqual([
      { id: 'a', at: '2026-12-19T10:00:00.000Z' },
      { id: 'd', at: '2026-12-16T10:00:00.000Z' },
    ]);
    expect(sdk.transactions.query).toHaveBeenCalledWith(
      expect.objectContaining({
        only: 'sale',
        sort: 'lastMessageAt,createdAt',
        perPage: MAX_CHECKED_PER_SIDE,
      })
    );
    // Only the newest message of each chat, and no message text
    expect(sdk.messages.query.mock.calls[0][0]).toMatchObject({
      perPage: 1,
      page: 1,
      'fields.message': ['createdAt'],
    });
  });

  it('stops at a chat without messages, or with only old ones: the rest are older still', async () => {
    const sdk = fakeSdk([
      { id: 'a', newest: { at: '2026-12-19T10:00:00.000Z', by: THEM } },
      { id: 'b', newest: null },
      { id: 'c', newest: { at: '2026-12-17T10:00:00.000Z', by: THEM } },
    ]);
    expect(
      await unreadChatsFor({ sdk, only: 'order', currentUserId: ME, seen: {}, now: NOW })
    ).toEqual([{ id: 'a', at: '2026-12-19T10:00:00.000Z' }]);
    expect(sdk.messages.query).toHaveBeenCalledTimes(2);

    const old = fakeSdk([
      { id: 'x', newest: { at: '2026-12-10T10:00:00.000Z', by: THEM } },
      { id: 'y', newest: { at: '2026-12-09T10:00:00.000Z', by: THEM } },
    ]);
    expect(
      await unreadChatsFor({ sdk: old, only: 'order', currentUserId: ME, seen: {}, now: NOW })
    ).toEqual([]);
    expect(old.messages.query).toHaveBeenCalledTimes(1);
  });

  // Fix round 2, fix 1: the Sales number leaves out checkouts that were never paid
  it('asks only for the given last steps when there are some', async () => {
    const sdk = fakeSdk([]);
    const steps = ['transition/confirm-payment', 'transition/mark-delivered'];
    await unreadChatsFor({
      sdk,
      only: 'sale',
      currentUserId: ME,
      seen: {},
      now: NOW,
      lastTransitions: steps,
    });
    expect(sdk.transactions.query.mock.calls[0][0].lastTransitions).toEqual(steps);
    await unreadChatsFor({ sdk, only: 'order', currentUserId: ME, seen: {}, now: NOW });
    expect(sdk.transactions.query.mock.calls[1][0].lastTransitions).toBeUndefined();
  });
});

describe('a check that finishes after an order was opened', () => {
  it('leaves out the orders seen in the meantime', () => {
    const found = [
      { id: 'a', at: '2026-12-19T10:00:00.000Z' },
      { id: 'b', at: '2026-12-19T11:00:00.000Z' },
    ];
    expect(stillUnread(found, { a: '2026-12-19T10:00:00.000Z' })).toEqual(['b']);
    expect(stillUnread(found, { b: '2026-12-19T10:30:00.000Z' })).toEqual(['a', 'b']);
    expect(stillUnread(undefined, {})).toEqual([]);
  });
});

describe('the count', () => {
  it('counts each order once', () => {
    expect(countWithUnread(['a', 'b'], ['b', 'c'])).toBe(3);
    expect(countWithUnread([], [])).toBe(0);
    expect(countWithUnread(undefined, ['c'])).toBe(1);
  });
});
