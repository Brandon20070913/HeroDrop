import { types as sdkTypes } from '../util/sdkLoader';
import { SEEN_KEY } from '../util/capeswapUnreadChat';
import reducer, {
  chatSeenLocally,
  fetchCurrentUserNotificationsThunk,
  fetchUnreadChatsThunk,
  markChatSeen,
  refreshUnreadChats,
} from './user.duck';

const { UUID } = sdkTypes;

// User friction 46: the red dot counts orders that need action and orders with a new message
const currentUser = (seen = {}) => ({
  id: new UUID('me-1'),
  type: 'currentUser',
  attributes: { profile: { privateData: { familyMode: true, [SEEN_KEY]: seen } } },
});

const notificationsDone = (saleIds, orderIds) =>
  fetchCurrentUserNotificationsThunk.fulfilled(
    {
      saleNotificationsCount: saleIds.length,
      orderNotificationsCount: orderIds.length,
      saleNotificationIds: saleIds,
      orderNotificationIds: orderIds,
    },
    'req-1'
  );

const AT = '2026-12-19T10:00:00.000Z';
const found = ids => ids.map(id => ({ id, at: AT }));
const unreadDone = (sale, order) =>
  fetchUnreadChatsThunk.fulfilled({ sale: found(sale), order: found(order) }, 'req-2');

describe('the red dot count', () => {
  it('adds orders with a new message, each order once', () => {
    let state = reducer(undefined, { type: '@@INIT' });
    state = reducer(state, notificationsDone(['s1'], []));
    expect(state.currentUserSaleNotificationCount).toBe(1);
    expect(state.currentUserOrderNotificationCount).toBe(0);

    state = reducer(state, unreadDone(['s1', 's2'], ['o1']));
    expect(state.currentUserSaleNotificationCount).toBe(2);
    expect(state.currentUserOrderNotificationCount).toBe(1);
  });

  it('goes down as soon as an order is seen, and the time is kept in the member', () => {
    let state = reducer(undefined, { type: '@@INIT' });
    state = { ...state, currentUser: currentUser() };
    state = reducer(state, notificationsDone([], []));
    state = reducer(state, unreadDone([], ['o1']));
    expect(state.currentUserOrderNotificationCount).toBe(1);

    const seen = { o1: '2026-12-19T10:00:00.000Z' };
    state = reducer(state, chatSeenLocally({ orderId: 'o1', seen }));
    expect(state.currentUserOrderNotificationCount).toBe(0);
    expect(state.unreadChatIds).toEqual({ order: [], sale: [] });
    expect(state.currentUser.attributes.profile.privateData).toEqual({
      familyMode: true,
      [SEEN_KEY]: seen,
    });
  });

  it('leaves out an order opened while the check ran', () => {
    let state = reducer(undefined, { type: '@@INIT' });
    state = { ...state, currentUser: currentUser() };
    state = reducer(state, chatSeenLocally({ orderId: 'o1', seen: { o1: AT } }));
    state = reducer(state, unreadDone([], ['o1', 'o2']));
    expect(state.unreadChatIds.order).toEqual(['o2']);
    expect(state.currentUserOrderNotificationCount).toBe(1);
  });

  it('keeps the count as it was when the check for new messages fails', () => {
    let state = reducer(undefined, { type: '@@INIT' });
    state = reducer(state, notificationsDone(['s1'], []));
    state = reducer(state, unreadDone(['s2'], []));
    state = reducer(state, fetchUnreadChatsThunk.rejected(null, 'req-3', undefined, { e: 1 }));
    expect(state.currentUserSaleNotificationCount).toBe(2);
  });
});

describe('saving that an order was seen', () => {
  const run = (thunk, state, sdk) => {
    const dispatch = jest.fn(action =>
      typeof action === 'function' ? action(dispatch, () => state, sdk) : action
    );
    return { result: thunk(dispatch, () => state, sdk), dispatch };
  };

  it("saves the time in the member's private data", async () => {
    const sdk = { currentUser: { updateProfile: jest.fn(() => Promise.resolve({})) } };
    const state = { auth: {}, user: { currentUser: currentUser({ old: '2026-12-16T00:00:00Z' }) } };
    const { result, dispatch } = run(
      markChatSeen({ orderId: 'o1', at: '2026-12-19T10:00:00.000Z' }),
      state,
      sdk
    );
    await expect(result).resolves.toBe(true);
    expect(sdk.currentUser.updateProfile).toHaveBeenCalledWith({
      privateData: {
        [SEEN_KEY]: { o1: '2026-12-19T10:00:00.000Z', old: '2026-12-16T00:00:00Z' },
      },
    });
    expect(dispatch.mock.calls[0][0].type).toBe(chatSeenLocally.type);
  });

  it('saves nothing while an operator is logged in as the member', async () => {
    const sdk = { currentUser: { updateProfile: jest.fn() } };
    const state = { auth: { isLoggedInAs: true }, user: { currentUser: currentUser() } };
    const { result } = run(
      markChatSeen({ orderId: 'o1', at: '2026-12-19T10:00:00.000Z' }),
      state,
      sdk
    );
    await expect(result).resolves.toBe(false);
    expect(sdk.currentUser.updateProfile).not.toHaveBeenCalled();
  });

  it('reuses a check from the last few minutes', async () => {
    const state = { user: { currentUser: currentUser(), unreadChatCheckedAt: Date.now() } };
    const { result, dispatch } = run(refreshUnreadChats(), state, {});
    await expect(result).resolves.toBe(null);
    expect(dispatch).not.toHaveBeenCalled();
  });
});
