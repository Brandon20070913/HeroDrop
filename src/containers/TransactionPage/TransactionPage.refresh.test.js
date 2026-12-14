import { configureStore } from '@reduxjs/toolkit';

import { types as sdkTypes } from '../../util/sdkLoader';
import reducer, { refreshMessagesThunk } from './TransactionPage.duck';

const { UUID } = sdkTypes;

const message = id => ({
  id: new UUID(id),
  type: 'message',
  attributes: { content: id, createdAt: new Date() },
});

// User friction #46: new messages show without a page refresh
describe('refreshing the messages of an order', () => {
  it('adds new messages to the ones shown, without the loading state', async () => {
    const answer = {
      data: {
        data: [message('m2'), message('m1')],
        included: [],
        meta: { totalItems: 2, totalPages: 1, page: 1 },
      },
    };
    const sdk = { messages: { query: jest.fn(() => Promise.resolve(answer)) } };
    const store = configureStore({
      reducer: { TransactionPage: reducer },
      middleware: getDefault =>
        getDefault({ thunk: { extraArgument: sdk }, serializableCheck: false }),
    });
    // m1 was shown already
    store.dispatch({
      type: 'TransactionPage/fetchMessages/fulfilled',
      payload: { messages: [message('m1')], pagination: { totalItems: 1, totalPages: 1, page: 1 } },
    });

    const pending = store.dispatch(
      refreshMessagesThunk({ txId: new UUID('tx1'), config: { layout: { listingImage: {} } } })
    );
    expect(store.getState().TransactionPage.fetchMessagesInProgress).toBe(false);
    await pending;

    const state = store.getState().TransactionPage;
    expect(state.messages.map(m => m.id.uuid).sort()).toEqual(['m1', 'm2']);
    expect(state.totalMessages).toBe(2);
    expect(sdk.messages.query).toHaveBeenCalledWith(expect.objectContaining({ page: 1 }));
  });
});
