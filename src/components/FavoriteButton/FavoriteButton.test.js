import React, { act } from 'react';
import '@testing-library/jest-dom';
import { flushSync } from 'react-dom';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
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

// After a save the browser tells the server that the hearts changed (the item page's totals).
// There is no server here.
jest.mock('../../util/capeswapInterest', () => ({ announceInterestChange: jest.fn() }));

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

const makeStore = ({ signedIn = true, favorites = [], fail = false } = {}) => {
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
  return { sdk, store };
};

const page = (store, cardClicked) => (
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

const setup = options => {
  const { sdk, store } = makeStore(options);
  const cardClicked = jest.fn();
  render(page(store, cardClicked));
  return { sdk, store, cardClicked };
};

describe('FavoriteButton', () => {
  it('is a button with a label that names the listing', () => {
    setup();
    const heart = screen.getByRole('button', { name: 'Save Red cape to your hearts' });
    expect(heart).toHaveAttribute('type', 'button');
    expect(heart).toHaveAttribute('data-saved', 'false');
  });

  it('shows a saved listing as saved', () => {
    setup({ favorites: [A] });
    const heart = screen.getByRole('button', { name: 'Remove Red cape from your hearts' });
    expect(heart).toHaveAttribute('data-saved', 'true');
    expect(heart).toHaveClass('saved');
  });

  it('saves the listing on a click, without opening it', async () => {
    const { sdk, cardClicked } = setup();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Save Red cape to your hearts' }));

    await waitFor(() => expect(sdk.currentUser.updateProfile).toHaveBeenCalledTimes(1));
    expect(sdk.currentUser.updateProfile).toHaveBeenCalledWith(
      { privateData: { favorites: [A] } },
      { expand: true }
    );
    expect(
      screen.getByRole('button', { name: 'Remove Red cape from your hearts' })
    ).toHaveAttribute('data-saved', 'true');
    // The click did not reach the card, and the visitor is on the same page
    expect(cardClicked).not.toHaveBeenCalled();
    expect(screen.getByTestId('where')).toHaveTextContent(PAGE);
  });

  it('removes a saved listing on a click', async () => {
    const { sdk } = setup({ favorites: [A] });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Remove Red cape from your hearts' }));

    await waitFor(() =>
      expect(sdk.currentUser.updateProfile).toHaveBeenCalledWith(
        { privateData: { favorites: [] } },
        { expand: true }
      )
    );
    expect(
      screen.getByRole('button', { name: 'Save Red cape to your hearts' })
    ).toBeInTheDocument();
  });

  it('works with the keyboard', async () => {
    const { sdk } = setup();
    const user = userEvent.setup();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Save Red cape to your hearts' })).toHaveFocus();
    await user.keyboard('{Enter}');

    await waitFor(() => expect(sdk.currentUser.updateProfile).toHaveBeenCalledTimes(1));
    expect(
      screen.getByRole('button', { name: 'Remove Red cape from your hearts' })
    ).toBeInTheDocument();
  });

  it('sends a signed-out visitor to the sign-in page, with the way back', async () => {
    const { sdk, cardClicked } = setup({ signedIn: false });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Save Red cape to your hearts' }));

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
    await user.click(screen.getByRole('button', { name: 'Save Red cape to your hearts' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save. Try again.');
    expect(screen.getByRole('button', { name: 'Save Red cape to your hearts' })).toHaveAttribute(
      'data-saved',
      'false'
    );
  });

  it('takes the note away again after a few seconds', async () => {
    jest.useFakeTimers();
    try {
      setup({ fail: true });
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await user.click(screen.getByRole('button', { name: 'Save Red cape to your hearts' }));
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

// The server draws every page signed out, so every heart it draws is the outline one. In the
// browser the member can be in the store before the first draw (src/index.js asks who is signed
// in first), with their saved list.
describe('FavoriteButton: when the page wakes up in the browser', () => {
  const SAVE = 'Save Red cape to your hearts';
  const REMOVE = 'Remove Red cape from your hearts';

  // Here the server's draw is made where a browser window exists, so React warns that layout
  // effects do nothing on the server (the store's wrapper has one, and so has the heart's
  // `mounted`, which on the real server is a plain effect). That says nothing about the heart,
  // so it is kept out of the test output. Anything else React complains about is kept, and
  // every test here expects none.
  let complaints;
  let consoleError;
  beforeEach(() => {
    complaints = [];
    consoleError = jest.spyOn(console, 'error').mockImplementation((...args) => {
      if (!String(args[0]).includes('useLayoutEffect does nothing on the server')) {
        complaints.push(args);
      }
    });
  });
  afterEach(() => {
    consoleError.mockRestore();
  });

  // What the server sends: nobody is signed in there
  const drawnOnServer = () => renderToString(page(makeStore({ signedIn: false }).store));

  // The browser takes over the heart the server drew
  const wakeUp = async options => {
    const { sdk, store } = makeStore(options);
    const container = document.createElement('div');
    container.innerHTML = drawnOnServer();
    document.body.appendChild(container);
    const serverHeart = container.querySelector('button');
    const recoverableErrors = [];
    let root;
    await act(async () => {
      root = hydrateRoot(container, page(store), {
        onRecoverableError: e => recoverableErrors.push(e),
      });
    });
    const close = () => {
      act(() => root.unmount());
      container.remove();
    };
    return { sdk, container, serverHeart, recoverableErrors, close };
  };

  it('the server draws the outline heart', () => {
    const container = document.createElement('div');
    container.innerHTML = drawnOnServer();
    const heart = container.querySelector('button');
    expect(heart).toHaveAttribute('data-saved', 'false');
    expect(heart).toHaveAttribute('aria-label', SAVE);
    expect(heart).not.toHaveClass('saved');
    expect(complaints).toEqual([]);
  });

  it('first draws a saved heart exactly as the server drew it', () => {
    const firstDraw = renderToString(page(makeStore({ favorites: [A] }).store));
    expect(firstDraw).toEqual(drawnOnServer());
    expect(complaints).toEqual([]);
  });

  it('shows a saved listing as saved after a reload', async () => {
    const view = await wakeUp({ favorites: [A] });
    // The very button the server drew is still there, and it is the filled heart now
    const heart = view.container.querySelector('button');
    expect(heart).toBe(view.serverHeart);
    expect(heart).toHaveAttribute('data-saved', 'true');
    expect(heart).toHaveClass('saved');
    expect(heart).toHaveAttribute('aria-label', REMOVE);
    expect(heart).toHaveAttribute('title', REMOVE);
    // And React had nothing to say about the server's heart
    expect(view.recoverableErrors).toEqual([]);
    expect(complaints).toEqual([]);
    view.close();
  });

  it('keeps the outline heart after a reload when the listing is not saved', async () => {
    const view = await wakeUp({ favorites: [] });
    expect(view.recoverableErrors).toEqual([]);
    expect(complaints).toEqual([]);
    const heart = view.container.querySelector('button');
    expect(heart).toBe(view.serverHeart);
    expect(heart).toHaveAttribute('data-saved', 'false');
    expect(heart).not.toHaveClass('saved');
    expect(heart).toHaveAttribute('aria-label', SAVE);
    view.close();
  });

  it('keeps the outline heart after a reload for a visitor who is not signed in', async () => {
    const view = await wakeUp({ signedIn: false });
    expect(view.recoverableErrors).toEqual([]);
    expect(complaints).toEqual([]);
    const heart = view.container.querySelector('button');
    expect(heart).toBe(view.serverHeart);
    expect(heart).toHaveAttribute('data-saved', 'false');
    expect(heart).toHaveAttribute('aria-label', SAVE);
    view.close();
  });

  it('after a reload, a click on a saved heart removes the listing', async () => {
    const view = await wakeUp({ favorites: [A] });
    const user = userEvent.setup();
    await user.click(view.serverHeart);

    await waitFor(() => expect(view.sdk.currentUser.updateProfile).toHaveBeenCalledTimes(1));
    expect(view.sdk.currentUser.updateProfile).toHaveBeenCalledWith(
      { privateData: { favorites: [] } },
      { expand: true }
    );
    expect(view.serverHeart).toHaveAttribute('data-saved', 'false');
    expect(view.serverHeart).toHaveAttribute('aria-label', SAVE);
    expect(complaints).toEqual([]);
    view.close();
  });

  it('opened from another page, never draws a saved heart as an outline first', () => {
    const { store } = makeStore({ favorites: [A] });
    const container = document.createElement('div');
    document.body.appendChild(container);
    // Outside the test tools' "act", so the heart is looked at the moment React has put it
    // there, which is what the browser paints first. No later redraw has run yet.
    const actEnvironment = global.IS_REACT_ACT_ENVIRONMENT;
    global.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      const root = createRoot(container);
      flushSync(() => root.render(page(store)));
      const heart = container.querySelector('button');
      expect(heart).toHaveAttribute('data-saved', 'true');
      expect(heart).toHaveClass('saved');
      expect(heart).toHaveAttribute('aria-label', REMOVE);
      flushSync(() => root.unmount());
    } finally {
      global.IS_REACT_ACT_ENVIRONMENT = actEnvironment;
      container.remove();
    }
    expect(complaints).toEqual([]);
  });
});
