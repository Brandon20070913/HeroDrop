import React, { act } from 'react';
import '@testing-library/jest-dom';

import configureStore from '../../store';
import { types as sdkTypes } from '../../util/sdkLoader';
import { createCurrentUser, createListing, createStock, createUser } from '../../util/testData';
import {
  getHostedConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../util/testHelpers';
import messages from '../../translations/en.json';
import { removeFavorites } from '../../ducks/favorites.duck';

import FavoriteListingsPage from './FavoriteListingsPage';
import { loadData } from './FavoriteListingsPage.duck';

// The page's "Remove from my list" button is checked here. The saving itself has its own tests
// in src/ducks/favorites.duck.test.js.
jest.mock('../../ducks/favorites.duck', () => {
  const actual = jest.requireActual('../../ducks/favorites.duck');
  return {
    __esModule: true,
    ...actual,
    default: actual.default,
    removeFavorites: jest.fn(() => ({ type: 'test/removeFavorites' })),
  };
});

const { screen, userEvent, within } = testingLibrary;
const { UUID } = sdkTypes;

const OLDEST = '11111111-1111-4111-8111-111111111111';
const SOLD = '22222222-2222-4222-8222-222222222222';
const GONE = '33333333-3333-4333-8333-333333333333';
const NEWEST = '44444444-4444-4444-8444-444444444444';

const favoriteMessages = Object.fromEntries(
  Object.entries(messages).filter(
    ([key]) => key.startsWith('HeroDrop.favorites.') || key.startsWith('HeroDrop.hearts.')
  )
);

const config = getHostedConfiguration();
const loadConfig = { layout: { listingImage: { aspectWidth: 1, aspectHeight: 1 } } };

const userWith = favorites => {
  const user = createCurrentUser('user-1');
  return {
    ...user,
    attributes: {
      ...user.attributes,
      profile: { ...user.attributes.profile, privateData: { favorites } },
    },
  };
};

// A listing the way Sharetribe hands it over: its seller and its stock are separate records
const apiListing = (id, title, stockQuantity) => {
  const listing = createListing(id, { title });
  return {
    ...listing,
    relationships: {
      author: { data: { id: new UUID('seller-1'), type: 'user' } },
      currentStock: { data: { id: new UUID(`stock-${id}`), type: 'stock' } },
    },
    stock: createStock(`stock-${id}`, { quantity: stockQuantity }),
  };
};

// A stand-in for Sharetribe: the account holds "favorites", and "published" are the listings
// that are still on the site.
const makeSdk = ({ favorites, published, failQuery = false }) => ({
  currentUser: {
    show: jest.fn(() => Promise.resolve({ data: { data: userWith(favorites), included: [] } })),
  },
  listings: {
    query: jest.fn(params => {
      if (failQuery) {
        return Promise.reject(new Error('The query failed'));
      }
      const found = published.filter(l => params.ids.includes(l.id.uuid));
      return Promise.resolve({
        data: {
          data: found.map(({ stock, ...listing }) => listing),
          included: [createUser('seller-1'), ...found.map(l => l.stock)],
        },
      });
    }),
  },
  // The sign-in check that rides along with reading the account
  authInfo: jest.fn(() => Promise.resolve({ isAnonymous: false, scopes: ['user'] })),
});

// Runs the page's loader against the stand-in and hands back the state the page then shows
const loadPageState = async ({ favorites, published, failQuery }) => {
  const sdk = makeSdk({ favorites, published, failQuery });
  const base = configureStore({}).getState();
  const store = configureStore({
    initialState: { ...base, auth: { ...base.auth, isAuthenticated: true } },
    sdk,
  });
  await store.dispatch(loadData({}, '', loadConfig));
  return { sdk, state: store.getState() };
};

const published = [
  apiListing(OLDEST, 'Blue shield', 1),
  apiListing(SOLD, 'Silver helmet', 0),
  apiListing(NEWEST, 'Red cape', 1),
];

describe('FavoriteListingsPage', () => {
  beforeEach(() => {
    // (The test runner clears stand-ins between tests, so this one is set up each time)
    removeFavorites.mockImplementation(() => ({ type: 'test/removeFavorites' }));
  });

  it('asks Sharetribe once for the whole saved list, with each listing’s stock', async () => {
    const favorites = [OLDEST, SOLD, GONE, NEWEST];
    const { sdk, state } = await loadPageState({ favorites, published });

    expect(sdk.currentUser.show).toHaveBeenCalledTimes(1);
    expect(sdk.listings.query).toHaveBeenCalledTimes(1);
    const [params] = sdk.listings.query.mock.calls[0];
    expect(params.ids).toEqual(favorites);
    expect(params.include).toEqual(['author', 'images', 'currentStock']);
    expect(params.perPage).toEqual(100);

    // Newest saved first. The closed listing did not come back.
    expect(state.FavoriteListingsPage.listingIds.map(id => id.uuid)).toEqual([
      NEWEST,
      SOLD,
      OLDEST,
    ]);
    expect(state.FavoriteListingsPage.askedIds).toEqual(favorites);
    expect(state.FavoriteListingsPage.queryError).toBeNull();
  });

  it('does not ask for listings when nothing is saved', async () => {
    const { sdk, state } = await loadPageState({ favorites: [], published });
    expect(sdk.listings.query).not.toHaveBeenCalled();
    expect(state.FavoriteListingsPage.queried).toBe(true);
    expect(state.FavoriteListingsPage.listingIds).toEqual([]);
  });

  it('shows the saved listings as cards, newest first, with SOLD on the one that sold', async () => {
    const { state } = await loadPageState({ favorites: [OLDEST, SOLD, NEWEST], published });
    await act(async () => {
      render(<FavoriteListingsPage />, { initialState: state, config, messages: favoriteMessages });
    });

    expect(screen.getByRole('heading', { level: 1, name: 'Hearts' })).toBeInTheDocument();

    const cards = screen.getAllByRole('listitem').filter(li => li.querySelector('.heart'));
    expect(cards).toHaveLength(3);
    const titles = cards.map(card => card.querySelector('.title').textContent);
    expect(titles).toEqual(['Red cape', 'Silver helmet', 'Blue shield']);

    // Only the sold one carries the sticker
    expect(within(cards[1]).getByText('SOLD')).toBeInTheDocument();
    expect(within(cards[0]).queryByText('SOLD')).not.toBeInTheDocument();
    expect(within(cards[2]).queryByText('SOLD')).not.toBeInTheDocument();

    // Every card has a filled heart that takes the listing off the list
    expect(
      within(cards[0]).getByRole('button', { name: 'Remove Red cape from your hearts' })
    ).toHaveAttribute('data-saved', 'true');

    // Nothing is missing, so there is no note
    expect(screen.queryByText(/no longer available/)).not.toBeInTheDocument();
    expect(screen.queryByText('No hearts yet')).not.toBeInTheDocument();
  });

  it('leaves a closed listing off and offers to take it off the list', async () => {
    const { state } = await loadPageState({ favorites: [OLDEST, GONE, NEWEST], published });
    await act(async () => {
      render(<FavoriteListingsPage />, { initialState: state, config, messages: favoriteMessages });
    });

    const cards = screen.getAllByRole('listitem').filter(li => li.querySelector('.heart'));
    expect(cards).toHaveLength(2);
    expect(screen.getByText('1 saved listing is no longer available.')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Remove it from my list' }));
    expect(removeFavorites).toHaveBeenCalledWith([GONE]);
  });

  it('shows a friendly message when nothing is saved', async () => {
    const { state } = await loadPageState({ favorites: [], published });
    await act(async () => {
      render(<FavoriteListingsPage />, { initialState: state, config, messages: favoriteMessages });
    });

    expect(screen.getByRole('heading', { level: 2, name: 'No hearts yet' })).toBeInTheDocument();
    expect(screen.getByText('Tap the heart on any listing to save it here.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Shop all' })).toHaveAttribute('href', '/s');
  });

  it('shows the friendly message with the note when every saved listing is gone', async () => {
    const { state } = await loadPageState({ favorites: [GONE], published });
    await act(async () => {
      render(<FavoriteListingsPage />, { initialState: state, config, messages: favoriteMessages });
    });

    expect(screen.getByText('1 saved listing is no longer available.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'No hearts yet' })).toBeInTheDocument();
  });

  it('says so when the list could not be loaded', async () => {
    const { state } = await loadPageState({ favorites: [OLDEST], published, failQuery: true });
    await act(async () => {
      render(<FavoriteListingsPage />, { initialState: state, config, messages: favoriteMessages });
    });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'We could not load your hearts. Refresh the page to try again.'
    );
    expect(screen.queryByText('No hearts yet')).not.toBeInTheDocument();
  });
});
