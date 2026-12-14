import React, { act } from 'react';
import '@testing-library/jest-dom';
import { Provider } from 'react-redux';
import { MemoryRouter, useLocation } from 'react-router-dom';

import configureStore from '../../store';
import { IntlProvider } from '../../util/reactIntl';
import { types as sdkTypes } from '../../util/sdkLoader';
import { getRouteConfiguration, testingLibrary } from '../../util/testHelpers';
import { RouteConfigurationProvider } from '../../context/routeConfigurationContext';
import messages from '../../translations/en.json';

import { takePendingHeart } from '../../util/heroDropPendingHeart';

import FavoriteButton from './FavoriteButton';

// A failed save is written to the log. Keep the test output clean.
jest.mock('../../util/log');

const { render, screen, userEvent, waitFor } = testingLibrary;
const { UUID } = sdkTypes;

const A = '11111111-1111-4111-8111-111111111111';
const PAGE = '/s?keywords=cape#results';

const userWith = favorites => ({
  id: new UUID('user-1'),
  type: 'currentUser',
  attributes: { banned: false, deleted: false, profile: { privateData: { favorites } } },
});

// A stand-in for Sharetribe that remembers the saved list
const makeSdk = ({ favorites = [], fail = false } = {}) => {
  const account = { favorites };
  const answer = () => ({ data: { data: userWith(account.favorites), included: [] } });
  return {
    currentUser: {
      show: jest.fn(() => Promise.resolve(answer())),
      updateProfile: jest.fn(body => {
        if (fail) {
          return Promise.reject(new Error('The save failed'));
        }
        account.favorites = body.privateData.favorites;
        return Promise.resolve(answer());
      }),
    },
  };
};

// Shows where the visitor is, and the page they would come back to after signing in
const WhereAmI = () => {
  const location = useLocation();
  return (
    <p data-testid="where">
      {location.pathname}
      {location.search}
      {location.hash}
      {location.state?.from ? ` from ${location.state.from}` : ''}
    </p>
  );
};

const setup = ({ signedIn = true, favorites = [], fail = false } = {}) => {
  const sdk = makeSdk({ favorites, fail });
  const base = configureStore({}).getState();
  const store = configureStore({
    initialState: {
      ...base,
      auth: { ...base.auth, isAuthenticated: signedIn },
      user: { ...base.user, currentUser: signedIn ? userWith(favorites) : null },
    },
    sdk,
  });
  const cardClicked = jest.fn();
  render(
    <RouteConfigurationProvider value={getRouteConfiguration()}>
      <IntlProvider locale="en" messages={messages} textComponent="span">
        <Provider store={store}>
          <MemoryRouter initialEntries={[PAGE]}>
            {/* The heart sits on a card that opens the listing when clicked */}
            <div onClick={cardClicked}>
              <FavoriteButton listingId={A} listingTitle="Red cape" />
            </div>
            <WhereAmI />
          </MemoryRouter>
        </Provider>
      </IntlProvider>
    </RouteConfigurationProvider>
  );
  return { sdk, store, cardClicked };
};

describe('FavoriteButton', () => {
  it('is a button with a label that names the listing', () => {
    setup();
    const heart = screen.getByRole('button', { name: 'Save Red cape to favorites' });
    expect(heart).toHaveAttribute('type', 'button');
    expect(heart).toHaveAttribute('data-saved', 'false');
  });

  it('shows a saved listing as saved', () => {
    setup({ favorites: [A] });
    const heart = screen.getByRole('button', { name: 'Remove Red cape from favorites' });
    expect(heart).toHaveAttribute('data-saved', 'true');
    expect(heart).toHaveClass('saved');
  });

  it('saves the listing on a click, without opening it', async () => {
    const { sdk, cardClicked } = setup();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Save Red cape to favorites' }));

    await waitFor(() => expect(sdk.currentUser.updateProfile).toHaveBeenCalledTimes(1));
    expect(sdk.currentUser.updateProfile).toHaveBeenCalledWith(
      { privateData: { favorites: [A] } },
      { expand: true }
    );
    expect(screen.getByRole('button', { name: 'Remove Red cape from favorites' })).toHaveAttribute(
      'data-saved',
      'true'
    );
    // The click did not reach the card, and the visitor is on the same page
    expect(cardClicked).not.toHaveBeenCalled();
    expect(screen.getByTestId('where')).toHaveTextContent(PAGE);
  });

  it('removes a saved listing on a click', async () => {
    const { sdk } = setup({ favorites: [A] });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Remove Red cape from favorites' }));

    await waitFor(() =>
      expect(sdk.currentUser.updateProfile).toHaveBeenCalledWith(
        { privateData: { favorites: [] } },
        { expand: true }
      )
    );
    expect(screen.getByRole('button', { name: 'Save Red cape to favorites' })).toBeInTheDocument();
  });

  it('works with the keyboard', async () => {
    const { sdk } = setup();
    const user = userEvent.setup();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Save Red cape to favorites' })).toHaveFocus();
    await user.keyboard('{Enter}');

    await waitFor(() => expect(sdk.currentUser.updateProfile).toHaveBeenCalledTimes(1));
    expect(
      screen.getByRole('button', { name: 'Remove Red cape from favorites' })
    ).toBeInTheDocument();
  });

  it('sends a signed-out visitor to the sign-in page, with the way back', async () => {
    const { sdk, cardClicked } = setup({ signedIn: false });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Save Red cape to favorites' }));

    expect(screen.getByTestId('where')).toHaveTextContent(`/login from ${PAGE}`);
    // The listing is remembered, to be saved after signing in (user friction #21)
    expect(takePendingHeart()).toBe(A);
    expect(sdk.currentUser.show).not.toHaveBeenCalled();
    expect(sdk.currentUser.updateProfile).not.toHaveBeenCalled();
    expect(cardClicked).not.toHaveBeenCalled();
  });

  it('puts the heart back and says so when the save fails', async () => {
    setup({ fail: true });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Save Red cape to favorites' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save. Try again.');
    expect(screen.getByRole('button', { name: 'Save Red cape to favorites' })).toHaveAttribute(
      'data-saved',
      'false'
    );
  });

  it('takes the note away again after a few seconds', async () => {
    jest.useFakeTimers();
    try {
      setup({ fail: true });
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await user.click(screen.getByRole('button', { name: 'Save Red cape to favorites' }));
      expect(await screen.findByRole('alert')).toBeInTheDocument();

      act(() => {
        jest.advanceTimersByTime(7000);
      });
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    } finally {
      jest.useRealTimers();
    }
  });

  it('draws nothing without a listing ID', () => {
    const base = configureStore({}).getState();
    const store = configureStore({ initialState: base });
    const { container } = render(
      <RouteConfigurationProvider value={getRouteConfiguration()}>
        <IntlProvider locale="en" messages={messages} textComponent="span">
          <Provider store={store}>
            <MemoryRouter>
              <FavoriteButton listingTitle="Red cape" />
            </MemoryRouter>
          </Provider>
        </IntlProvider>
      </RouteConfigurationProvider>
    );
    expect(container.querySelector('button')).toBeNull();
  });
});
