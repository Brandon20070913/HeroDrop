import configureStore from '../store';
import { types as sdkTypes } from '../util/sdkLoader';
import { MAX_FAVORITES } from '../util/heroDropFavorites';

import { clearCurrentUser } from './user.duck';
import {
  FAVORITE_ERROR_LIMIT,
  FAVORITE_ERROR_SAVE,
  removeFavorites,
  selectFavoriteError,
  selectFavoriteIds,
  selectIsFavorite,
  toggleFavorite,
} from './favorites.duck';

// The duck writes a failed save to the log. Keep the test output clean.
jest.mock('../util/log');

const { UUID } = sdkTypes;

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';

const manyIds = count =>
  Array.from({ length: count }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);

const userWith = privateData => ({
  id: new UUID('user-1'),
  type: 'currentUser',
  attributes: { banned: false, deleted: false, profile: { displayName: 'Test', privateData } },
});

// A stand-in for Sharetribe. "account" is what the user's account holds on the server.
const makeSdk = account => {
  const calls = [];
  const answer = () => ({ data: { data: userWith({ ...account.privateData }), included: [] } });
  const sdk = {
    calls,
    currentUser: {
      show: jest.fn(() => {
        calls.push('show');
        return Promise.resolve(answer());
      }),
      updateProfile: jest.fn(body => {
        calls.push('update');
        if (account.failNextSave) {
          return Promise.reject(new Error('The save failed'));
        }
        account.privateData = { ...account.privateData, ...body.privateData };
        return Promise.resolve(answer());
      }),
    },
  };
  return sdk;
};

// A store with a signed-in user. "inStore" is the list the site loaded with the page,
// "onAccount" is what the account really holds (they differ when another device saved something).
const setup = ({ inStore = [], onAccount = inStore, otherPrivateData = {} } = {}) => {
  const account = { privateData: { ...otherPrivateData, favorites: onAccount } };
  const sdk = makeSdk(account);
  const base = configureStore({}).getState();
  const store = configureStore({
    initialState: {
      ...base,
      auth: { ...base.auth, isAuthenticated: true },
      user: { ...base.user, currentUser: userWith({ ...otherPrivateData, favorites: inStore }) },
    },
    sdk,
  });
  return { store, sdk, account };
};

describe('favorites duck', () => {
  it('fills the heart at once, then saves the list on the account', async () => {
    const { store, sdk, account } = setup();
    const saving = store.dispatch(toggleFavorite(A));

    // Before Sharetribe has answered
    expect(selectIsFavorite(store.getState(), A)).toBe(true);

    await saving;
    expect(sdk.currentUser.updateProfile).toHaveBeenCalledTimes(1);
    expect(sdk.currentUser.updateProfile).toHaveBeenCalledWith(
      { privateData: { favorites: [A] } },
      { expand: true }
    );
    expect(account.privateData.favorites).toEqual([A]);
    expect(selectFavoriteIds(store.getState())).toEqual([A]);
    expect(store.getState().favorites).toEqual({ queue: [], saveInProgress: false, error: null });
  });

  it('writes only the "favorites" key and leaves the rest of the private data alone', async () => {
    const { store, sdk, account } = setup({ otherPrivateData: { somethingElse: 'keep me' } });
    await store.dispatch(toggleFavorite(A));

    const [body] = sdk.currentUser.updateProfile.mock.calls[0];
    expect(Object.keys(body)).toEqual(['privateData']);
    expect(Object.keys(body.privateData)).toEqual(['favorites']);
    expect(account.privateData.somethingElse).toEqual('keep me');
  });

  it('removes a saved listing on the second click', async () => {
    const { store, account } = setup({ inStore: [A, B] });
    await store.dispatch(toggleFavorite(A));

    expect(account.privateData.favorites).toEqual([B]);
    expect(selectIsFavorite(store.getState(), A)).toBe(false);
    expect(selectIsFavorite(store.getState(), B)).toBe(true);
  });

  it('keeps a listing that was saved on another device in the meantime', async () => {
    // The page was loaded with [A]. Since then the phone saved C.
    const { store, account } = setup({ inStore: [A], onAccount: [A, C] });
    await store.dispatch(toggleFavorite(B));

    expect(account.privateData.favorites).toEqual([A, C, B]);
    expect(selectFavoriteIds(store.getState())).toEqual([A, C, B]);
  });

  it('puts the heart back and keeps an error when the save fails', async () => {
    const { store, account } = setup({ inStore: [A] });
    account.failNextSave = true;
    await store.dispatch(toggleFavorite(B));

    expect(selectIsFavorite(store.getState(), B)).toBe(false);
    expect(selectFavoriteIds(store.getState())).toEqual([A]);
    expect(selectFavoriteError(store.getState())).toEqual({
      listingId: B,
      type: FAVORITE_ERROR_SAVE,
    });
    expect(store.getState().favorites.saveInProgress).toBe(false);

    // The next click works again and clears the error
    account.failNextSave = false;
    await store.dispatch(toggleFavorite(B));
    expect(selectIsFavorite(store.getState(), B)).toBe(true);
    expect(selectFavoriteError(store.getState())).toBeNull();
  });

  it('saves nothing past the limit and says so', async () => {
    const full = manyIds(MAX_FAVORITES);
    const { store, sdk } = setup({ inStore: full });
    await store.dispatch(toggleFavorite(A));

    expect(sdk.calls).toEqual([]);
    expect(selectIsFavorite(store.getState(), A)).toBe(false);
    expect(selectFavoriteError(store.getState())).toEqual({
      listingId: A,
      type: FAVORITE_ERROR_LIMIT,
    });

    // Removing one still works when the list is full
    await store.dispatch(toggleFavorite(full[0]));
    expect(selectFavoriteIds(store.getState())).toHaveLength(MAX_FAVORITES - 1);
  });

  it('says so when the list filled up on another device', async () => {
    const full = manyIds(MAX_FAVORITES);
    const { store, account } = setup({ inStore: [], onAccount: full });
    await store.dispatch(toggleFavorite(A));

    expect(account.privateData.favorites).toEqual(full);
    expect(selectIsFavorite(store.getState(), A)).toBe(false);
    expect(selectFavoriteError(store.getState())).toEqual({
      listingId: A,
      type: FAVORITE_ERROR_LIMIT,
    });
  });

  it('saves two quick clicks one after the other, never at the same time', async () => {
    const { store, sdk, account } = setup();
    const first = store.dispatch(toggleFavorite(A));
    const second = store.dispatch(toggleFavorite(B));

    // Both hearts are filled at once
    expect(selectFavoriteIds(store.getState())).toEqual([A, B]);

    await Promise.all([first, second]);
    expect(sdk.calls).toEqual(['show', 'update', 'show', 'update']);
    expect(account.privateData.favorites).toEqual([A, B]);
    expect(selectFavoriteIds(store.getState())).toEqual([A, B]);
    expect(store.getState().favorites.queue).toEqual([]);
  });

  it('a quick save and remove of the same listing ends with it removed', async () => {
    const { store, account } = setup();
    const first = store.dispatch(toggleFavorite(A));
    const second = store.dispatch(toggleFavorite(A));
    await Promise.all([first, second]);

    expect(account.privateData.favorites).toEqual([]);
    expect(selectIsFavorite(store.getState(), A)).toBe(false);
  });

  it('takes several listings off the list in one save', async () => {
    const { store, sdk, account } = setup({ inStore: [A, B, C] });
    await store.dispatch(removeFavorites([A, C, 'not-an-id']));

    expect(sdk.currentUser.updateProfile).toHaveBeenCalledTimes(1);
    expect(account.privateData.favorites).toEqual([B]);
  });

  it('does nothing for an ID that is not a listing ID', async () => {
    const { store, sdk } = setup();
    await store.dispatch(toggleFavorite('not-an-id'));
    await store.dispatch(removeFavorites([]));
    expect(sdk.calls).toEqual([]);
  });

  it('never trusts the saved list as it comes', () => {
    const { store } = setup({ inStore: ['junk', 7, null, A, A, { id: B }] });
    expect(selectFavoriteIds(store.getState())).toEqual([A]);
    expect(selectIsFavorite(store.getState(), undefined)).toBe(false);
  });

  it('shows no saved listings after signing out', async () => {
    const { store } = setup({ inStore: [A] });
    await store.dispatch(toggleFavorite(B));
    store.dispatch(clearCurrentUser());

    expect(selectFavoriteIds(store.getState())).toEqual([]);
    expect(store.getState().favorites.queue).toEqual([]);
  });
});
