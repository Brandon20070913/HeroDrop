import React from 'react';
import '@testing-library/jest-dom';
import { Provider } from 'react-redux';

import configureStore from '../../store';
import { types as sdkTypes } from '../../util/sdkLoader';
import { testingLibrary } from '../../util/testHelpers';
import { rememberPendingHeart, takePendingHeart } from '../../util/heroDropPendingHeart';
import { setCurrentUser } from '../../ducks/user.duck';

import PendingHeartKeeper from './PendingHeartKeeper';

jest.mock('../../util/log');

const { render, waitFor, act } = testingLibrary;
const { UUID } = sdkTypes;

const A = '11111111-1111-4111-8111-111111111111';

const userWith = favorites => ({
  id: new UUID('user-1'),
  type: 'currentUser',
  attributes: { banned: false, deleted: false, profile: { privateData: { favorites } } },
});

const makeSdk = (favorites = []) => {
  const account = { favorites };
  const answer = () => ({ data: { data: userWith(account.favorites), included: [] } });
  return {
    currentUser: {
      show: jest.fn(() => Promise.resolve(answer())),
      updateProfile: jest.fn(body => {
        account.favorites = body.privateData.favorites;
        return Promise.resolve(answer());
      }),
    },
  };
};

// User friction #21: a heart tapped while signed out is saved once the person is signed in
describe('PendingHeartKeeper', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('saves the remembered heart once someone is signed in, and only once', async () => {
    const sdk = makeSdk();
    const store = configureStore({ sdk });
    rememberPendingHeart(A);
    render(
      <Provider store={store}>
        <PendingHeartKeeper />
      </Provider>
    );
    // Not signed in yet: nothing is saved, and the heart is still remembered
    expect(sdk.currentUser.updateProfile).not.toHaveBeenCalled();

    const signedIn = userWith([]);
    act(() => {
      store.dispatch(setCurrentUser(signedIn));
    });

    await waitFor(() =>
      expect(sdk.currentUser.updateProfile).toHaveBeenCalledWith(
        { privateData: { favorites: [A] } },
        { expand: true }
      )
    );
    expect(takePendingHeart()).toBeNull();
  });

  it('forgets a heart tapped more than half an hour ago', () => {
    const now = Date.now();
    rememberPendingHeart(A, now - 31 * 60 * 1000);
    expect(takePendingHeart(now)).toBeNull();
  });
});
