/**
 * CapeSwap alerts (Build 7, switch ALERTS): Account settings > Alerts.
 */
import React from 'react';
import '@testing-library/jest-dom';

import configureStore from '../../store';
import { types as sdkTypes } from '../../util/sdkLoader';
import { createCurrentUser, createListing, createStock, createUser } from '../../util/testData';
import {
  getRouteConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../util/testHelpers';
import messages from '../../translations/en.json';

import CapeSwapAlertsPage from './CapeSwapAlertsPage';
import { findListingIds, loadData } from './CapeSwapAlertsPage.duck';

const { screen, userEvent, waitFor, within } = testingLibrary;
const { Money, UUID } = sdkTypes;
const loadConfig = { layout: { listingImage: { aspectWidth: 1, aspectHeight: 1 } } };

const L1 = '00000000-0000-4000-8000-0000000000a1';
const L2 = '00000000-0000-4000-8000-0000000000a2';
const L3 = '00000000-0000-4000-8000-0000000000a3';
const AT = '2026-12-17T10:00:00.000Z';
const LATER = '2026-12-17T12:00:00.000Z';
const BANNED = /authentic|verified|official|licensed|guaranteed real/i;

const answer = (body, status = 200) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve({ ok: status < 400, ...body }),
  });

const callsTo = path => window.fetch.mock.calls.filter(call => `${call[0]}`.includes(path));

const SEARCH = {
  id: 'aaaaaaaa01',
  kind: 'search',
  label: 'lego toothless · Building sets',
  query: { keywords: 'lego toothless', pub_categoryLevel1: 'building-sets' },
  at: AT,
  paused: false,
};
const ITEM = {
  id: 'bbbbbbbb01',
  kind: 'item',
  label: 'Marvel X-Men #1',
  key: null,
  number: null,
  category: 'comics',
  words: 'marvel x-men 1',
  from: L3,
  at: AT,
  paused: true,
};

const member = (alerts, more = {}) => {
  const user = createCurrentUser('buyer-1');
  return {
    ...user,
    attributes: {
      ...user.attributes,
      profile: {
        ...user.attributes.profile,
        privateData: { capeswapAlerts: alerts, ...more },
      },
    },
  };
};

// A listing the way Sharetribe hands it over: its seller and its stock are separate records
const listing = (id, title, quantity = 1) => ({
  ...createListing(id, { title, price: new Money(6000, 'USD') }),
  relationships: {
    author: { data: { id: new UUID('seller-1'), type: 'user' } },
    currentStock: { data: { id: new UUID(`stock-${id}`), type: 'stock' } },
  },
  stock: createStock(`stock-${id}`, { quantity }),
});

// A stand-in for Sharetribe: the account, and the listings that are still on the site
const makeSdk = ({ currentUser, listings }) => ({
  currentUser: {
    show: jest.fn(() => Promise.resolve({ data: { data: currentUser, included: [] } })),
  },
  listings: {
    query: jest.fn(params => {
      const found = listings.filter(l => params.ids.includes(l.id.uuid));
      return Promise.resolve({
        data: {
          data: found.map(({ stock, ...rest }) => rest),
          included: [createUser('seller-1'), ...found.map(l => l.stock)],
        },
      });
    }),
  },
  // The sign-in check that rides along with reading the account
  authInfo: jest.fn(() => Promise.resolve({ isAnonymous: false, scopes: ['user'] })),
});

/**
 * Runs the page's own loader against the stand-in, then shows the page with what it loaded.
 */
const renderPage = async ({
  on = true,
  follows = false,
  currentUser = member({}),
  listings = [],
} = {}) => {
  const sdk = makeSdk({ currentUser, listings });
  const base = configureStore({}).getState();
  const store = configureStore({
    initialState: {
      ...base,
      auth: { ...base.auth, isAuthenticated: true },
      capeswapBuying: { switches: { alerts: on, followSellers: follows } },
    },
    sdk,
  });
  await store.dispatch(loadData({}, '', loadConfig));
  const state = store.getState();
  const view = render(<CapeSwapAlertsPage />, {
    messages,
    routeConfiguration: getRouteConfiguration(),
    initialState: {
      ...state,
      capeswapBuying: { switches: { alerts: on, followSellers: follows } },
    },
  });
  return { ...view, sdk, state };
};

const realFetch = window.fetch;
afterEach(() => {
  window.fetch = realFetch;
});

describe('Alerts page (Build 7)', () => {
  it('is not there while ALERTS is off', async () => {
    const { sdk } = await renderPage({ on: false, currentUser: member({ saved: [SEARCH] }) });
    // Nothing is even asked for
    expect(sdk.currentUser.show).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Your alerts' })).not.toBeInTheDocument();
    expect(screen.queryByText('lego toothless · Building sets')).not.toBeInTheDocument();
  });

  it('says how to start when there is nothing yet', async () => {
    const { container } = await renderPage();
    expect(
      await screen.findByText(
        'No alerts yet. Search for an item, then press “Tell me when one is listed”.'
      )
    ).toBeInTheDocument();
    expect(screen.getByText('0 of 25')).toBeInTheDocument();
    expect(
      screen.getByText('Nothing yet. When a listing fits, it shows here and we email you.')
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Email settings' })).toHaveAttribute(
      'href',
      '/email-settings'
    );
    expect(container.textContent).not.toMatch(BANNED);
  });

  it('lists the saved alerts with what kind they are', async () => {
    await renderPage({ currentUser: member({ saved: [SEARCH, ITEM] }) });
    expect(await screen.findByText('2 of 25')).toBeInTheDocument();
    const rows = screen.getAllByRole('listitem').filter(li => within(li).queryByText('Delete'));
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText('lego toothless · Building sets')).toBeInTheDocument();
    expect(within(rows[0]).getByText('Saved search')).toBeInTheDocument();
    expect(within(rows[0]).getByRole('link', { name: 'See what is listed now' })).toHaveAttribute(
      'href',
      '/s?keywords=lego%20toothless&pub_categoryLevel1=building-sets'
    );
    expect(within(rows[1]).getByText('Another one of a sold item')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Paused')).toBeInTheDocument();
    // Each button says which alert it is for
    expect(
      screen.getByRole('button', { name: 'Pause the alert: lego toothless · Building sets' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Turn on the alert: Marvel X-Men #1' })
    ).toBeInTheDocument();
  });

  it('pauses, turns back on and deletes through the server', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(() => answer({}));
    await renderPage({ currentUser: member({ saved: [SEARCH, ITEM] }) });

    await user.click(
      await screen.findByRole('button', { name: 'Pause the alert: lego toothless · Building sets' })
    );
    await waitFor(() => expect(callsTo('/api/capeswap/alerts/pause')).toHaveLength(1));
    expect(JSON.parse(callsTo('/api/capeswap/alerts/pause')[0][1].body)).toEqual({
      id: 'aaaaaaaa01',
      paused: true,
    });

    await user.click(screen.getByRole('button', { name: 'Turn on the alert: Marvel X-Men #1' }));
    await waitFor(() => expect(callsTo('/api/capeswap/alerts/pause')).toHaveLength(2));
    expect(JSON.parse(callsTo('/api/capeswap/alerts/pause')[1][1].body)).toEqual({
      id: 'bbbbbbbb01',
      paused: false,
    });

    await user.click(screen.getByRole('button', { name: 'Delete the alert: Marvel X-Men #1' }));
    await waitFor(() => expect(callsTo('/api/capeswap/alerts/remove')).toHaveLength(1));
    expect(JSON.parse(callsTo('/api/capeswap/alerts/remove')[0][1].body)).toEqual({
      id: 'bbbbbbbb01',
    });
  });

  it('says so when a change did not save', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(() => answer({ error: 'failed' }, 502));
    await renderPage({ currentUser: member({ saved: [SEARCH] }) });
    await user.click(
      await screen.findByRole('button', {
        name: 'Delete the alert: lego toothless · Building sets',
      })
    );
    expect(await screen.findByText('That did not save. Please try again.')).toBeInTheDocument();
  });

  it('shows what was found, newest first, with why', async () => {
    const alerts = {
      saved: [SEARCH],
      matches: [
        { k: 'a:aaaaaaaa01', l: L1, r: 'new', t: AT },
        { k: `h:${L2}`, l: L2, r: 'drop', t: LATER, p: 5400 },
        { k: 'w:wish-1', l: L3, r: 'new', t: AT },
      ],
    };
    const wishlist = [{ id: 'wish-1', title: 'Jean Grey cover', category: null, maxPrice: null }];
    const { sdk } = await renderPage({
      currentUser: member(alerts, { wishlist }),
      // L3 was closed since it was found: Sharetribe did not hand it back
      listings: [listing(L1, 'LEGO Icons Toothless 10375'), listing(L2, 'Storm figure')],
    });
    // One call for all of them, the newest find first
    expect(sdk.listings.query).toHaveBeenCalledTimes(1);
    expect(sdk.listings.query.mock.calls[0][0].ids).toEqual([L3, L2, L1]);
    const cards = (await screen.findAllByRole('listitem')).filter(li =>
      within(li).queryByText(/New listing|Price went down/)
    );
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByText('Price went down')).toBeInTheDocument();
    expect(within(cards[0]).getByText('You hearted this')).toBeInTheDocument();
    expect(within(cards[0]).getByText('Storm figure')).toBeInTheDocument();
    expect(within(cards[1]).getByText('New listing')).toBeInTheDocument();
    expect(
      within(cards[1]).getByText('For your alert: lego toothless · Building sets')
    ).toBeInTheDocument();
    expect(within(cards[1]).getByText('LEGO Icons Toothless 10375')).toBeInTheDocument();
    expect(screen.queryByText(/Jean Grey cover/)).not.toBeInTheDocument();
  });

  describe('a find from a seller the member follows (FOLLOW_SELLERS)', () => {
    const SELLER = '00000000-0000-4000-8000-0000000000c1';
    const alerts = { matches: [{ k: `f:${SELLER}`, l: L1, r: 'new', t: AT }] };
    const listings = [listing(L1, 'LEGO Icons Toothless 10375')];
    const cardsOf = () =>
      screen.queryAllByRole('listitem').filter(li => within(li).queryByText('New listing'));

    it('shows it with "From a seller you follow"', async () => {
      const { container } = await renderPage({
        follows: true,
        currentUser: member(alerts, { capeswapFollowing: [SELLER] }),
        listings,
      });
      await waitFor(() => expect(cardsOf()).toHaveLength(1));
      expect(within(cardsOf()[0]).getByText('From a seller you follow')).toBeInTheDocument();
      expect(within(cardsOf()[0]).getByText('LEGO Icons Toothless 10375')).toBeInTheDocument();
      expect(container.textContent).not.toMatch(BANNED);
    });

    it('leaves it out once the member no longer follows that seller', async () => {
      await renderPage({ follows: true, currentUser: member(alerts), listings });
      expect(
        await screen.findByText('Nothing yet. When a listing fits, it shows here and we email you.')
      ).toBeInTheDocument();
      expect(cardsOf()).toHaveLength(0);
    });

    it('leaves it out when there is a block between the two', async () => {
      await renderPage({
        follows: true,
        currentUser: member(alerts, { capeswapFollowing: [SELLER], capeswapBlockedBy: [SELLER] }),
        listings,
      });
      expect(
        await screen.findByText('Nothing yet. When a listing fits, it shows here and we email you.')
      ).toBeInTheDocument();
    });

    it('leaves it out while FOLLOW_SELLERS is off', async () => {
      await renderPage({
        currentUser: member(alerts, { capeswapFollowing: [SELLER] }),
        listings,
      });
      expect(
        await screen.findByText('Nothing yet. When a listing fits, it shows here and we email you.')
      ).toBeInTheDocument();
      expect(screen.queryByText('From a seller you follow')).not.toBeInTheDocument();
    });
  });

  it('knows which listings to load: each once, the newest find first', () => {
    const user = member({
      matches: [
        { k: 'a:aaaaaaaa01', l: L1, r: 'new', t: AT },
        { k: `h:${L2}`, l: L2, r: 'drop', t: AT },
        { k: 'a:bbbbbbbb01', l: L1, r: 'new', t: LATER },
      ],
    });
    expect(findListingIds(user)).toEqual([L1, L2]);
    expect(findListingIds(null)).toEqual([]);
  });
});
