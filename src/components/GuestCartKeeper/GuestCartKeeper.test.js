import React, { act } from 'react';
import '@testing-library/jest-dom';
import { Provider } from 'react-redux';

import configureStore from '../../store';
import { types as sdkTypes } from '../../util/sdkLoader';
import {
  GUEST_CART_STORAGE_KEY,
  readGuestCart,
  writeGuestCart,
} from '../../util/heroDropGuestCart';
import { testingLibrary } from '../../util/testHelpers';
import { selectCartIds } from '../../ducks/cart.duck';

import GuestCartKeeper from './GuestCartKeeper';

// A failed save is written to the log. Keep the test output clean.
jest.mock('../../util/log');

const { render, waitFor } = testingLibrary;
const { UUID } = sdkTypes;

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';

const userWith = cart => ({
  id: new UUID('buyer-1'),
  type: 'currentUser',
  attributes: { banned: false, deleted: false, profile: { privateData: { cart } } },
});

// A stand-in for Sharetribe that remembers the cart
const makeSdk = cart => {
  const account = { cart };
  const answer = () => ({ data: { data: userWith(account.cart), included: [] } });
  return {
    account,
    currentUser: {
      show: jest.fn(() => Promise.resolve(answer())),
      updateProfile: jest.fn(body => {
        account.cart = body.privateData.cart;
        return Promise.resolve(answer());
      }),
    },
  };
};

const setup = ({ signedIn, cart = [] }) => {
  const sdk = makeSdk(cart);
  const base = configureStore({}).getState();
  const store = configureStore({
    initialState: {
      ...base,
      auth: { ...base.auth, isAuthenticated: signedIn },
      user: { ...base.user, currentUser: signedIn ? userWith(cart) : null },
    },
    sdk,
  });
  render(
    <Provider store={store}>
      <GuestCartKeeper />
    </Provider>
  );
  return { sdk, store };
};

describe('GuestCartKeeper', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('reads a signed-out visitor’s cart from the browser', () => {
    writeGuestCart([A, B]);
    const { store, sdk } = setup({ signedIn: false });
    expect(selectCartIds(store.getState())).toEqual([A, B]);
    expect(sdk.currentUser.show).not.toHaveBeenCalled();
  });

  it('reads it again when another tab changes it', () => {
    const { store } = setup({ signedIn: false });
    expect(selectCartIds(store.getState())).toEqual([]);

    writeGuestCart([C]);
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: GUEST_CART_STORAGE_KEY }));
    });
    expect(selectCartIds(store.getState())).toEqual([C]);
  });

  it('moves the browser’s items into the account once someone is signed in', async () => {
    writeGuestCart([A, B]);
    const { store, sdk } = setup({ signedIn: true, cart: [C] });

    await waitFor(() => expect(readGuestCart()).toEqual([]));
    expect(sdk.account.cart).toEqual([C, A, B]);
    expect(selectCartIds(store.getState())).toEqual([C, A, B]);
  });

  it('makes no call for a signed-in buyer with nothing in the browser’s cart', async () => {
    const { store, sdk } = setup({ signedIn: true, cart: [C] });
    await act(async () => {});
    expect(sdk.currentUser.show).not.toHaveBeenCalled();
    expect(sdk.currentUser.updateProfile).not.toHaveBeenCalled();
    expect(selectCartIds(store.getState())).toEqual([C]);
  });
});
