/**
 * CapeSwap Follow a seller (switch FOLLOW_SELLERS): Account settings > Following.
 */
import React from 'react';
import '@testing-library/jest-dom';

import configureStore from '../../store';
import { updatedEntities } from '../../util/data';
import { createCurrentUser, createUser } from '../../util/testData';
import {
  getRouteConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../util/testHelpers';
import messages from '../../translations/en.json';

import CapeSwapFollowingPage from './CapeSwapFollowingPage';
import { loadFollowedSellers } from './followedSellers';

// Reading the sellers' profiles is tested at the end of this file, with the real loader.
// Above that it answers what each test needs.
jest.mock('./followedSellers', () => ({
  ...jest.requireActual('./followedSellers'),
  loadFollowedSellers: jest.fn(),
}));

const { screen, userEvent, waitFor, within } = testingLibrary;
const BANNED = /authentic|verified|official|licensed|guaranteed real/i;

const id = n => `00000000-0000-4000-8000-${`${n}`.padStart(12, '0')}`;
const ME = id(1);
const S1 = id(11);
const S2 = id(12);
const S3 = id(13);

const answer = (body, status = 200) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve({ ok: status < 400, ...body }),
  });
const callsTo = path => window.fetch.mock.calls.filter(call => `${call[0]}`.includes(path));
const bodyOf = call => JSON.parse(call[1].body);

const member = (privateData = {}) => {
  const user = createCurrentUser(ME);
  return {
    ...user,
    attributes: { ...user.attributes, profile: { ...user.attributes.profile, privateData } },
  };
};
const seller = (sellerId, displayName) =>
  createUser(sellerId, { profile: { displayName, abbreviatedName: displayName.slice(0, 2) } });

const SELLERS = [seller(S1, 'vaultkid'), seller(S2, 'Comic Cave'), seller(S3, 'brickyard')];

// Answers "ok" for every seller that is asked for, unless the test says otherwise
const loaderAnswering = (statuses = {}) => ids => () =>
  Promise.resolve(ids.reduce((all, i) => ({ ...all, [i]: statuses[i] || 'ok' }), {}));

const renderPage = ({
  on = true,
  alerts = false,
  following = [],
  more = {},
  hasListings = false,
  sellers = SELLERS,
} = {}) => {
  const base = configureStore({}).getState();
  return render(<CapeSwapFollowingPage />, {
    messages,
    routeConfiguration: getRouteConfiguration(),
    initialState: {
      ...base,
      auth: { ...base.auth, isAuthenticated: true },
      user: {
        ...base.user,
        currentUser: member({ capeswapFollowing: following, ...more }),
        currentUserHasListings: hasListings,
      },
      marketplaceData: { entities: updatedEntities({}, { data: sellers }) },
      capeswapBuying: { switches: { followSellers: on, alerts } },
    },
  });
};

const rows = () => screen.queryAllByTestId('following-row');

const realFetch = window.fetch;
beforeEach(() => {
  loadFollowedSellers.mockReset();
  loadFollowedSellers.mockImplementation(loaderAnswering());
  window.fetch = jest.fn(url =>
    `${url}`.includes('/follows/mine') ? answer({ followers: 0 }) : answer({ count: 0 })
  );
});
afterEach(() => {
  window.fetch = realFetch;
});

describe('Following page', () => {
  it('is not there while FOLLOW_SELLERS is off', async () => {
    renderPage({ on: false, following: [S1] });
    expect(screen.queryByRole('heading', { name: 'Following' })).not.toBeInTheDocument();
    expect(screen.queryByText('@vaultkid')).not.toBeInTheDocument();
    expect(loadFollowedSellers).not.toHaveBeenCalled();
    expect(window.fetch).not.toHaveBeenCalled();
  });

  it('says how to start when the member follows nobody', async () => {
    const { container } = renderPage();
    expect(await screen.findByText("You don't follow any sellers yet.")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Press Follow on a seller's page, or next to the seller's name on a listing."
      )
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse listings' })).toHaveAttribute('href', '/s');
    expect(screen.getByText('0 of 100')).toBeInTheDocument();
    expect(rows()).toHaveLength(0);
    expect(loadFollowedSellers).not.toHaveBeenCalled();
    expect(container.textContent).not.toMatch(BANNED);
  });

  it('lists the sellers, the newest follow first, each with a link and "Unfollow"', async () => {
    renderPage({ following: [S1, S2] });
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(screen.getByText('2 of 100')).toBeInTheDocument();
    expect(within(rows()[0]).getByRole('link', { name: 'Comic Cave' })).toHaveAttribute(
      'href',
      `/u/${S2}`
    );
    expect(within(rows()[1]).getByRole('link', { name: '@vaultkid' })).toHaveAttribute(
      'href',
      `/u/${S1}`
    );
    expect(within(rows()[1]).getByRole('link', { name: 'View shop' })).toHaveAttribute(
      'href',
      `/u/${S1}`
    );
    // Each button says which seller it is for
    expect(screen.getByRole('button', { name: 'Unfollow Comic Cave' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Unfollow @vaultkid' })).toBeInTheDocument();
    expect(loadFollowedSellers.mock.calls[0][0]).toEqual([S2, S1]);
  });

  it('has its own "Following" tab in Account settings', async () => {
    renderPage({ following: [S1] });
    await waitFor(() => expect(rows()).toHaveLength(1));
    const tab = document.getElementById('CapeSwapFollowingPageTab');
    expect(tab).not.toBeNull();
    expect(within(tab).getByRole('link', { name: 'Following' })).toHaveAttribute(
      'href',
      '/account/following'
    );
  });

  it('holds gray rows while the sellers are being read', async () => {
    let finish;
    loadFollowedSellers.mockImplementation(() => () => new Promise(resolve => (finish = resolve)));
    renderPage({ following: [S1, S2] });
    await waitFor(() => expect(screen.getAllByTestId('following-row-loading')).toHaveLength(2));
    expect(screen.getAllByRole('status').some(el => el.textContent === 'Loading…')).toBe(true);
    finish({ [S1]: 'ok', [S2]: 'ok' });
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(screen.queryByTestId('following-row-loading')).not.toBeInTheDocument();
  });

  it('unfollows through the server, takes the row away and offers "Follow again"', async () => {
    const user = userEvent.setup();
    renderPage({ following: [S1, S2] });
    await user.click(await screen.findByRole('button', { name: 'Unfollow @vaultkid' }));
    await waitFor(() => expect(callsTo('/api/capeswap/follows/unfollow')).toHaveLength(1));
    expect(bodyOf(callsTo('/api/capeswap/follows/unfollow')[0])).toEqual({ userId: S1 });
    await waitFor(() => expect(rows()).toHaveLength(1));
    const notice = screen.getByTestId('following-notice');
    await waitFor(() => expect(notice).toHaveTextContent('You no longer follow @vaultkid.'));
    // The keyboard lands on the line that says what happened
    await waitFor(() => expect(notice).toHaveFocus());
    expect(screen.getByText('1 of 100')).toBeInTheDocument();

    await user.click(within(notice).getByRole('button', { name: 'Follow again' }));
    await waitFor(() => expect(callsTo('/api/capeswap/follows/follow')).toHaveLength(1));
    expect(bodyOf(callsTo('/api/capeswap/follows/follow')[0])).toEqual({ userId: S1 });
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(notice).toBeEmptyDOMElement();
  });

  it('keeps the row and says so when unfollowing did not work', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(url =>
      `${url}`.includes('/follows/mine')
        ? answer({ followers: 0 })
        : answer({ error: 'failed' }, 502)
    );
    renderPage({ following: [S1] });
    await user.click(await screen.findByRole('button', { name: 'Unfollow @vaultkid' }));
    expect(
      await screen.findByText("That didn't work. Check your connection and try again.")
    ).toBeInTheDocument();
    expect(rows()).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Unfollow @vaultkid' })).toBeEnabled();
    expect(screen.getByTestId('following-notice')).toBeEmptyDOMElement();
  });

  it('offers "Remove" for a seller who is no longer on CapeSwap, with no link', async () => {
    const user = userEvent.setup();
    loadFollowedSellers.mockImplementation(loaderAnswering({ [S2]: 'gone' }));
    renderPage({ following: [S1, S2] });
    await waitFor(() => expect(rows()).toHaveLength(2));
    const gone = rows()[0];
    expect(within(gone).getByText('This seller is no longer on CapeSwap')).toBeInTheDocument();
    expect(within(gone).queryByRole('link')).not.toBeInTheDocument();
    await user.click(
      within(gone).getByRole('button', {
        name: 'Remove from the sellers you follow: This seller is no longer on CapeSwap',
      })
    );
    await waitFor(() => expect(callsTo('/api/capeswap/follows/unfollow')).toHaveLength(1));
    expect(bodyOf(callsTo('/api/capeswap/follows/unfollow')[0])).toEqual({ userId: S2 });
    await waitFor(() =>
      expect(screen.getByTestId('following-notice')).toHaveTextContent(
        'Removed from the sellers you follow.'
      )
    );
  });

  it('says when a seller could not be loaded, and tries again', async () => {
    const user = userEvent.setup();
    loadFollowedSellers.mockImplementation(loaderAnswering({ [S1]: 'failed' }));
    renderPage({ following: [S1, S2] });
    expect(await screen.findByText("Some sellers couldn't be loaded.")).toBeInTheDocument();
    expect(screen.getByText("We couldn't load this seller")).toBeInTheDocument();
    // The seller can still be unfollowed
    expect(
      screen.getByRole('button', { name: "Unfollow We couldn't load this seller" })
    ).toBeInTheDocument();

    loadFollowedSellers.mockImplementation(loaderAnswering());
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(screen.queryByText("Some sellers couldn't be loaded.")).not.toBeInTheDocument()
    );
    expect(loadFollowedSellers.mock.calls[loadFollowedSellers.mock.calls.length - 1][0]).toEqual([
      S1,
    ]);
    expect(screen.getByRole('link', { name: '@vaultkid' })).toBeInTheDocument();
  });

  it('shows 12 sellers, then more on "Show more"', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 15 }, (_, i) => id(100 + i));
    const sellers = many.map((sellerId, i) => seller(sellerId, `shop ${i}`));
    renderPage({ following: many, sellers });
    await waitFor(() => expect(rows()).toHaveLength(12));
    expect(screen.getByText('15 of 100')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show 3 more' }));
    await waitFor(() => expect(rows()).toHaveLength(15));
    expect(screen.queryByRole('button', { name: /Show .* more/ })).not.toBeInTheDocument();
    // Only the 3 new ones were read the second time
    expect(loadFollowedSellers.mock.calls[1][0]).toHaveLength(3);
  });

  it('leaves out a seller the member has a block with', async () => {
    renderPage({ following: [S1, S2], more: { capeswapBlockedBy: [S1] } });
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(screen.queryByText('@vaultkid')).not.toBeInTheDocument();
    expect(screen.getByText('1 of 100')).toBeInTheDocument();
  });

  it('says who can see what, and shows a seller their own follower count', async () => {
    window.fetch = jest.fn(() => answer({ followers: 7 }));
    renderPage({ following: [S1], hasListings: true });
    expect(
      screen.getByText(
        'Only you can see who you follow. A seller sees how many followers they have, never who they are.'
      )
    ).toBeInTheDocument();
    expect(await screen.findByTestId('follower-count')).toHaveTextContent(
      '7 followers. Only you see this number.'
    );
  });

  it('does not tell a member who has never listed anything that they have no followers', async () => {
    renderPage({ following: [S1] });
    await waitFor(() => expect(callsTo('/api/capeswap/follows/mine')).toHaveLength(1));
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(screen.queryByTestId('follower-count')).not.toBeInTheDocument();
  });

  it('explains the once-a-day email only while Alerts is on', async () => {
    const off = renderPage({ following: [S1] });
    expect(screen.queryByRole('heading', { name: 'Emails' })).not.toBeInTheDocument();
    off.unmount();
    renderPage({ following: [S1], alerts: true });
    expect(screen.getByRole('heading', { name: 'Emails' })).toBeInTheDocument();
    expect(
      screen.getByText(/We send at most one email a day about the sellers you follow\./)
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Email settings' })).toHaveAttribute(
      'href',
      '/email-settings'
    );
  });
});

describe('reading the followed sellers', () => {
  const { loadFollowedSellers: realLoader } = jest.requireActual('./followedSellers');
  const shown = attributes => ({ data: { data: { id: { uuid: S1 }, type: 'user', attributes } } });

  it('asks for each public profile and says which are there, gone or could not be read', async () => {
    const sdk = {
      users: {
        show: jest.fn(({ id: ref }) => {
          if (ref.uuid === S1) {
            return Promise.resolve(shown({ profile: { displayName: 'vaultkid' } }));
          }
          if (ref.uuid === S2) {
            return Promise.resolve(shown({ banned: true }));
          }
          if (ref.uuid === S3) {
            return Promise.reject(Object.assign(new Error('gone'), { status: 404 }));
          }
          return Promise.reject(Object.assign(new Error('down'), { status: 500 }));
        }),
      },
    };
    const dispatch = jest.fn();
    const found = await realLoader([S1, S2, S3, id(99)], {})(dispatch, () => ({}), sdk);
    expect(found).toEqual({ [S1]: 'ok', [S2]: 'gone', [S3]: 'gone', [id(99)]: 'failed' });
    expect(sdk.users.show).toHaveBeenCalledTimes(4);
    expect(sdk.users.show.mock.calls[0][0].include).toEqual(['profileImage']);
    // Only the seller who is there is kept with the loaded data
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it('answers nothing for nobody, and never throws without a connection', async () => {
    expect(await realLoader([], {})(jest.fn(), () => ({}), {})).toEqual({});
    expect(await realLoader([S1], {})(jest.fn(), () => ({}), {})).toEqual({ [S1]: 'failed' });
  });
});
