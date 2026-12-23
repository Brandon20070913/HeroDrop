/**
 * CapeSwap Follow a seller (switch FOLLOW_SELLERS): the home shelf "From sellers you follow".
 */
import React from 'react';
import '@testing-library/jest-dom';

import {
  renderWithProviders as render,
  testingLibrary,
  withTrustSwitches,
} from '../../../../util/testHelpers';
import { createCurrentUser, createListing, createUser } from '../../../../util/testData';
import { updatedEntities } from '../../../../util/data';
import messages from '../../../../translations/en.json';

import { loadFollowedListings } from './followedListings';
import SectionFollowedSellers from './SectionFollowedSellers';

// The search itself is tested at the end of this file, with the real loader. Above that it
// answers what each test needs.
jest.mock('./followedListings', () => ({
  ...jest.requireActual('./followedListings'),
  loadFollowedListings: jest.fn(),
}));

const { screen, userEvent, within, waitFor } = testingLibrary;
const BANNED = /authentic|verified|official|licensed|guaranteed real/i;

const id = n => `00000000-0000-4000-8000-${`${n}`.padStart(12, '0')}`;
const ME = id(1);
const S1 = id(11);
const S2 = id(12);

const listing = (n, more = {}) => ({
  ...createListing(`item-${n}`, { title: `Item ${n}`, publicData: {}, ...more }),
  relationships: { author: { data: { id: { uuid: S1 }, type: 'user' } } },
});
const listings = [...Array(3).keys()].map(i => listing(i));
const seller = createUser(S1, { profile: { displayName: 'vaultkid', abbreviatedName: 'V' } });

const member = (privateData = {}) => {
  const user = createCurrentUser(ME);
  return {
    ...user,
    attributes: { ...user.attributes, profile: { ...user.attributes.profile, privateData } },
  };
};

const stateOf = ({
  on = true,
  signedIn = true,
  following = [S1],
  more = {},
  data = listings,
  author = seller,
} = {}) => ({
  auth: { isAuthenticated: signedIn },
  user: { currentUser: signedIn ? member({ capeswapFollowing: following, ...more }) : null },
  capeswapBuying: { switches: { followSellers: on } },
  marketplaceData: { entities: updatedEntities({}, { data, included: [author] }) },
});

const answer = result => () => () => Promise.resolve(result);
const show = options =>
  render(<SectionFollowedSellers sectionId="followed-sellers" />, {
    messages,
    initialState: stateOf(options),
  });

beforeEach(() => {
  loadFollowedListings.mockReset();
  loadFollowedListings.mockImplementation(answer({ ids: listings.map(l => l.id), failed: false }));
});

describe('SectionFollowedSellers', () => {
  it('draws nothing, and asks for nothing, while FOLLOW_SELLERS is off', async () => {
    const { container } = show({ on: false });
    await Promise.resolve();
    expect(container).toBeEmptyDOMElement();
    expect(loadFollowedListings).not.toHaveBeenCalled();
  });

  it('draws nothing for a signed-out visitor', async () => {
    const { container } = show({ signedIn: false });
    await Promise.resolve();
    expect(container).toBeEmptyDOMElement();
    expect(loadFollowedListings).not.toHaveBeenCalled();
  });

  it('draws nothing for a member who follows nobody', async () => {
    const { container } = show({ following: [] });
    await Promise.resolve();
    expect(container).toBeEmptyDOMElement();
    expect(loadFollowedListings).not.toHaveBeenCalled();
  });

  it('draws nothing when the only followed seller has a block with the member', async () => {
    const { container } = show({ more: { capeswapBlockedBy: [S1] } });
    await Promise.resolve();
    expect(container).toBeEmptyDOMElement();
    expect(loadFollowedListings).not.toHaveBeenCalled();
  });

  it('shows gray cards while it looks, then the listings as cards', async () => {
    let resolve;
    loadFollowedListings.mockImplementation(() => () => new Promise(r => (resolve = r)));
    const { container } = show();

    const section = await screen.findByRole('region', { name: 'From sellers you follow' });
    expect(section).toHaveAttribute('id', 'followed-sellers');
    expect(section).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('status')).toHaveTextContent(
      'Loading listings from the sellers you follow'
    );
    expect(within(section).getAllByRole('listitem')).toHaveLength(6);

    resolve({ ids: listings.map(l => l.id), failed: false });
    await waitFor(() => expect(within(section).getAllByRole('listitem')).toHaveLength(3));
    expect(section).toHaveAttribute('aria-busy', 'false');
    expect(
      screen.getByText('The newest listings from the sellers you follow.')
    ).toBeInTheDocument();

    const card = within(section).getAllByRole('listitem')[0];
    expect(within(card).getByText('Item 0')).toBeInTheDocument();
    expect(within(card).getByText('@vaultkid')).toBeInTheDocument();
    expect(within(card).getByRole('link')).toHaveAttribute('href', '/l/item-0/item-0');
    expect(screen.getByRole('link', { name: 'See the sellers you follow' })).toHaveAttribute(
      'href',
      '/account/following'
    );
    expect(container.textContent).not.toMatch(BANNED);
  });

  describe('the rank (RR-5)', () => {
    withTrustSwitches({ ranks: true });

    it("shows a Hero seller's rank after their name", async () => {
      const profile = {
        displayName: 'vaultkid',
        abbreviatedName: 'V',
        metadata: { rank: { level: 'hero' } },
      };
      show({ author: createUser(S1, { profile }) });
      expect(await screen.findAllByText('Hero')).toHaveLength(listings.length);
    });
  });

  it('asks for the sellers followed last first', async () => {
    show({ following: [S1, S2] });
    await waitFor(() => expect(loadFollowedListings).toHaveBeenCalledTimes(1));
    expect(loadFollowedListings.mock.calls[0][0].sellerIds).toEqual([S2, S1]);
    expect(loadFollowedListings.mock.calls[0][0].settings.shelfSellers).toBe(6);
  });

  it('shows even one listing', async () => {
    loadFollowedListings.mockImplementation(answer({ ids: [listings[0].id], failed: false }));
    show();
    const section = await screen.findByRole('region', { name: 'From sellers you follow' });
    await waitFor(() => expect(within(section).getAllByRole('listitem')).toHaveLength(1));
  });

  it('says so in one line when those sellers have nothing for sale', async () => {
    loadFollowedListings.mockImplementation(answer({ ids: [], failed: false }));
    show();
    const note = await screen.findByTestId('followed-sellers-empty');
    expect(note).toHaveTextContent('Nothing for sale from the sellers you follow right now.');
    expect(within(note).getByRole('link', { name: 'Sellers you follow' })).toHaveAttribute(
      'href',
      '/account/following'
    );
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('says when it could not load, and tries again', async () => {
    const user = userEvent.setup();
    loadFollowedListings.mockImplementation(answer({ ids: [], failed: true }));
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "We couldn't load listings from the sellers you follow."
    );
    loadFollowedListings.mockImplementation(
      answer({ ids: listings.map(l => l.id), failed: false })
    );
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    const section = screen.getByRole('region', { name: 'From sellers you follow' });
    await waitFor(() => expect(within(section).getAllByRole('listitem')).toHaveLength(3));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(loadFollowedListings).toHaveBeenCalledTimes(2);
  });

  it('leaves mature listings out while Family Mode is on', async () => {
    const data = [listing(0), listing(1, { publicData: { mature: true } })];
    loadFollowedListings.mockImplementation(answer({ ids: data.map(l => l.id), failed: false }));
    render(<SectionFollowedSellers />, {
      messages,
      initialState: {
        ...stateOf({ data }),
        capeswapFirsts: { switches: { familyMode: true }, familyMode: true },
      },
    });
    const section = await screen.findByRole('region', { name: 'From sellers you follow' });
    await waitFor(() => expect(section).toHaveAttribute('aria-busy', 'false'));
    expect(within(section).getByText('Item 0')).toBeInTheDocument();
    expect(within(section).queryByText('Item 1')).not.toBeInTheDocument();
    expect(within(section).getAllByRole('listitem')).toHaveLength(1);
  });
});

describe('finding the followed sellers’ listings', () => {
  const { loadFollowedListings: realLoader } = jest.requireActual('./followedListings');
  const config = { layout: { listingImage: {} }, listing: { listingTypes: [] } };
  const from = (sellerId, n, createdAt) => ({
    id: { uuid: `l-${n}` },
    type: 'listing',
    attributes: { title: `Listing ${n}`, createdAt },
    relationships: { author: { data: { id: { uuid: sellerId }, type: 'user' } } },
  });
  const pageOf = (sellerId, items) => ({
    data: {
      data: items,
      included: [{ id: { uuid: sellerId }, type: 'user', attributes: { profile: {} } }],
    },
  });
  const run = (sdk, params) =>
    realLoader({ config, ...params })(jest.fn(), () => ({}), sdk).then(found => ({
      ...found,
      ids: found.ids.map(ref => ref.uuid),
    }));

  it('asks once for each seller, for what can be bought, newest first', async () => {
    const sdk = { listings: { query: jest.fn(() => Promise.resolve(pageOf(S1, []))) } };
    await run(sdk, { sellerIds: [S1, S2], settings: { shelfPerSeller: 4 } });
    expect(sdk.listings.query).toHaveBeenCalledTimes(2);
    const asked = sdk.listings.query.mock.calls[0][0];
    expect(asked.author_id).toBe(S1);
    expect(asked.minStock).toBe(1);
    expect(asked.sort).toBe('createdAt');
    expect(asked.perPage).toBe(4);
    expect(sdk.listings.query.mock.calls[1][0].author_id).toBe(S2);
  });

  it('puts every seller’s listings together, newest first, each once, 12 at most', async () => {
    const sdk = {
      listings: {
        query: jest.fn(({ author_id }) =>
          Promise.resolve(
            author_id === S1
              ? pageOf(S1, [
                  from(S1, 1, '2026-12-10T10:00:00Z'),
                  from(S1, 2, '2026-12-17T10:00:00Z'),
                ])
              : pageOf(S2, [
                  from(S2, 3, '2026-12-15T10:00:00Z'),
                  from(S2, 3, '2026-12-15T10:00:00Z'),
                ])
          )
        ),
      },
    };
    const found = await run(sdk, { sellerIds: [S1, S2] });
    expect(found).toEqual({ ids: ['l-2', 'l-3', 'l-1'], failed: false });
    const few = await run(sdk, { sellerIds: [S1, S2], settings: { shelfCount: 2 } });
    expect(few.ids).toEqual(['l-2', 'l-3']);
  });

  it('asks for the first 6 sellers only', async () => {
    const sdk = { listings: { query: jest.fn(() => Promise.resolve(pageOf(S1, []))) } };
    const many = Array.from({ length: 9 }, (_, i) => id(200 + i));
    await run(sdk, { sellerIds: many });
    expect(sdk.listings.query).toHaveBeenCalledTimes(6);
  });

  it('leaves out a listing that is not from a followed seller', async () => {
    const sdk = {
      listings: {
        query: jest.fn(() => Promise.resolve(pageOf(S2, [from(S2, 9, '2026-12-17T10:00:00Z')]))),
      },
    };
    expect((await run(sdk, { sellerIds: [S1] })).ids).toEqual([]);
  });

  it('keeps the other sellers when one search fails, and says "failed" only when all did', async () => {
    const sdk = {
      listings: {
        query: jest.fn(({ author_id }) =>
          author_id === S1
            ? Promise.reject(new Error('down'))
            : Promise.resolve(pageOf(S2, [from(S2, 3, '2026-12-15T10:00:00Z')]))
        ),
      },
    };
    expect(await run(sdk, { sellerIds: [S1, S2] })).toEqual({ ids: ['l-3'], failed: false });
    expect(await run(sdk, { sellerIds: [S1] })).toEqual({ ids: [], failed: true });
    // Without a connection at all it still answers
    expect(await run({}, { sellerIds: [S1] })).toEqual({ ids: [], failed: true });
  });

  it('asks for nothing without sellers', async () => {
    const sdk = { listings: { query: jest.fn() } };
    expect(await run(sdk, { sellerIds: [] })).toEqual({ ids: [], failed: false });
    expect(sdk.listings.query).not.toHaveBeenCalled();
  });
});
