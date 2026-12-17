/**
 * CapeSwap alerts (Build 7, switch ALERTS): the "Tell me" button on search pages and on a sold
 * listing.
 */
import React from 'react';
import '@testing-library/jest-dom';

import { createCurrentUser, createListing, createStock, createUser } from '../../util/testData';
import {
  getRouteConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../util/testHelpers';
import {
  searchLabelOf,
  searchOfAlert,
  searchQueryOf,
  savedSearchOf,
  alertsOfUser,
} from '../../util/capeswapAlerts';
import messages from '../../translations/en.json';

import { SoldAlert, TellMe } from './index';

const { screen, userEvent } = testingLibrary;

const LISTING_ID = '00000000-0000-4000-8000-0000000000a1';
const BANNED = /authentic|verified|official|licensed|guaranteed real/i;
const SAVED_AT = '2026-12-17T10:00:00.000Z';

const answer = (body, status = 200) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve({ ok: status < 400, ...body }),
  });

const callsTo = path => window.fetch.mock.calls.filter(call => `${call[0]}`.includes(path));

const member = (saved = []) => {
  const user = createCurrentUser('buyer-1');
  return {
    ...user,
    attributes: {
      ...user.attributes,
      profile: { ...user.attributes.profile, privateData: { capeswapAlerts: { saved } } },
    },
  };
};

const stateWith = ({ on = true, currentUser = member() } = {}) => ({
  messages,
  routeConfiguration: getRouteConfiguration(),
  initialState: {
    capeswapBuying: { switches: { alerts: on } },
    auth: { isAuthenticated: !!currentUser },
    user: { currentUser },
  },
});

const QUERY = { keywords: 'lego toothless' };

const realFetch = window.fetch;
afterEach(() => {
  window.fetch = realFetch;
});

describe('"Tell me when one is listed" (search)', () => {
  it('is not there while ALERTS is off, or when the page looks for nothing', () => {
    const off = render(
      <TellMe kind="search" query={QUERY} label="lego" />,
      stateWith({ on: false })
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    off.unmount();
    render(<TellMe kind="search" query={null} label="" />, stateWith());
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('saves the search with one press and says the alert is on', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(() => answer({ id: 'aaaaaaaa01', existed: false, count: 1, max: 25 }));
    const { container } = render(
      <TellMe kind="search" query={QUERY} label="lego toothless" />,
      stateWith()
    );
    await user.click(await screen.findByRole('button', { name: 'Tell me when one is listed' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Alert on. We will tell you when one is listed.'
    );
    expect(screen.getByRole('link', { name: 'See your alerts' })).toHaveAttribute(
      'href',
      '/account/alerts'
    );
    const [call] = callsTo('/api/capeswap/alerts/save');
    expect(JSON.parse(call[1].body)).toEqual({
      kind: 'search',
      query: QUERY,
      label: 'lego toothless',
    });
    expect(container.textContent).not.toMatch(BANNED);
  });

  it('shows the alert as on when the member already has it', async () => {
    window.fetch = jest.fn();
    const saved = [
      {
        id: 'aaaaaaaa01',
        kind: 'search',
        label: 'x',
        query: { keywords: 'LEGO Toothless' },
        at: SAVED_AT,
      },
    ];
    render(
      <TellMe kind="search" query={QUERY} label="lego" />,
      stateWith({ currentUser: member(saved) })
    );
    expect(await screen.findByRole('status')).toHaveTextContent('Alert on.');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(callsTo('/api/capeswap/alerts/')).toEqual([]);
  });

  it('says so at 25 alerts, with the way to the Alerts page', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(() => answer({ error: 'limit', max: 25 }, 409));
    render(<TellMe kind="search" query={QUERY} label="lego" />, stateWith());
    await user.click(await screen.findByRole('button', { name: 'Tell me when one is listed' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You have 25 alerts, the most you can save. Delete one to save a new one.'
    );
    expect(screen.getByRole('link', { name: 'See your alerts' })).toBeInTheDocument();
    // The button is still there to try again
    expect(screen.getByRole('button', { name: 'Tell me when one is listed' })).toBeEnabled();
  });

  it('says so when it could not be saved', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(() => answer({ error: 'failed' }, 502));
    render(<TellMe kind="search" query={QUERY} label="lego" />, stateWith());
    await user.click(await screen.findByRole('button', { name: 'Tell me when one is listed' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That did not save. Please try again.'
    );
  });

  it('saves nothing for a visitor who is not signed in', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn();
    render(<TellMe kind="search" query={QUERY} label="lego" />, stateWith({ currentUser: null }));
    await user.click(screen.getByRole('button', { name: 'Tell me when one is listed' }));
    expect(callsTo('/api/capeswap/alerts/')).toEqual([]);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

describe('"Tell me when another one is listed" (sold listing)', () => {
  const listingWith = quantity =>
    createListing(
      LISTING_ID,
      {},
      { author: createUser('seller'), currentStock: createStock('stock', { quantity }) }
    );

  it('shows on a sold listing and saves by the listing’s ID', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(() => answer({ id: 'bbbbbbbb01', existed: false, count: 1, max: 25 }));
    render(<SoldAlert listing={listingWith(0)} isOwnListing={false} />, stateWith());
    await user.click(
      await screen.findByRole('button', { name: 'Tell me when another one is listed' })
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Alert on. We will tell you when another one is listed.'
    );
    const [call] = callsTo('/api/capeswap/alerts/save');
    expect(JSON.parse(call[1].body)).toEqual({ kind: 'item', listingId: LISTING_ID });
  });

  it('is not on a listing that can be bought, on the seller’s own, or while ALERTS is off', () => {
    const live = render(<SoldAlert listing={listingWith(1)} isOwnListing={false} />, stateWith());
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    live.unmount();
    const own = render(<SoldAlert listing={listingWith(0)} isOwnListing />, stateWith());
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    own.unmount();
    render(<SoldAlert listing={listingWith(0)} isOwnListing={false} />, stateWith({ on: false }));
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('what a search page saves', () => {
  // A small stand-in for the site's text tool: the text with its values put in
  const intl = {
    formatMessage: ({ id }, values = {}) =>
      id === 'HeroDrop.alerts.label.filters'
        ? `${values.count} filter${values.count === 1 ? '' : 's'}`
        : Object.keys(values).reduce(
            (text, key) => text.split(`{${key}}`).join(values[key]),
            messages[id]
          ),
  };

  it('keeps the words and filters, not the sorting or the page', () => {
    expect(
      searchQueryOf(
        {
          keywords: 'lego',
          pub_categoryLevel1: 'building-sets',
          sort: 'createdAt',
          price: '10,200',
        },
        '10375'
      )
    ).toEqual({
      exact: '10375',
      keywords: 'lego',
      price: '10,200',
      pub_categoryLevel1: 'building-sets',
    });
    expect(searchQueryOf({ sort: 'createdAt' }, '')).toBe(null);
    expect(searchQueryOf({}, '')).toBe(null);
  });

  it('names the alert in the member’s own words', () => {
    expect(
      searchLabelOf({
        query: {
          keywords: 'lego toothless',
          pub_categoryLevel1: 'building-sets',
          price: '10,200',
          pub_universe: 'x',
        },
        categoryPath: [{ id: 'building-sets', name: 'Building sets' }],
        intl,
        formatPrice: n => `$${n}`,
      })
    ).toBe('lego toothless · Building sets · $10 to $200 · 1 filter');
    expect(searchLabelOf({ query: { pub_categoryLevel1: 'x' }, categoryPath: [], intl })).toBe(
      'Saved search'
    );
  });

  it('finds the member’s alert for the same search, and builds its address', () => {
    const alerts = alertsOfUser(
      member([
        {
          id: 'aaaaaaaa01',
          kind: 'search',
          label: 'x',
          query: { keywords: 'lego', price: '10,200' },
          at: SAVED_AT,
        },
      ])
    );
    expect(savedSearchOf(alerts, { price: '10,200', keywords: 'LEGO' }).id).toBe('aaaaaaaa01');
    expect(savedSearchOf(alerts, { keywords: 'batman' })).toBe(null);
    expect(searchOfAlert(alerts.saved[0])).toBe('keywords=lego&price=10%2C200');
  });
});
