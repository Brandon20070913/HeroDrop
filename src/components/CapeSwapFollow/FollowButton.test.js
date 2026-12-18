/**
 * CapeSwap Follow a seller (switch FOLLOW_SELLERS): the Follow button and the seller's own
 * follower count.
 */
import React from 'react';
import '@testing-library/jest-dom';
import { Route } from 'react-router-dom';

import { createCurrentUser } from '../../util/testData';
import {
  getRouteConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../util/testHelpers';
import messages from '../../translations/en.json';

import { FollowButton, FollowerCount } from './FollowButton';

const { screen, userEvent, waitFor } = testingLibrary;

const SELLER = '00000000-0000-4000-8000-0000000000c1';
const OTHER = '00000000-0000-4000-8000-0000000000c2';
const ME = '00000000-0000-4000-8000-0000000000b1';
const BANNED = /authentic|verified|official|licensed|guaranteed real/i;

const answer = (body, status = 200) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve({ ok: status < 400, ...body }),
  });
const callsTo = path => window.fetch.mock.calls.filter(call => `${call[0]}`.includes(path));
const bodyOf = call => JSON.parse(call[1].body);

const member = (privateData = {}, id = ME) => {
  const user = createCurrentUser(id);
  return {
    ...user,
    attributes: {
      ...user.attributes,
      profile: { ...user.attributes.profile, privateData },
    },
  };
};

const stateOf = ({ on = true, currentUser = null } = {}) => ({
  auth: { isAuthenticated: !!currentUser },
  user: { currentUser },
  capeswapBuying: { switches: { followSellers: on } },
});

// Shows where the router is, so a test can see a visitor being sent to the sign-in page
const Where = () => (
  <Route
    render={({ location }) => (
      <p data-testid="where">
        {location.pathname}|{location.state?.from || ''}
      </p>
    )}
  />
);

const show = (options = {}, props = {}) =>
  render(
    <>
      <FollowButton sellerId={SELLER} sellerName="@vaultkid" {...props} />
      <Where />
    </>,
    { messages, routeConfiguration: getRouteConfiguration(), initialState: stateOf(options) }
  );

const realFetch = window.fetch;
beforeEach(() => {
  window.fetch = jest.fn(() => answer({ count: 1, max: 100 }));
});
afterEach(() => {
  window.fetch = realFetch;
});

describe('Follow button', () => {
  it('shows nothing while FOLLOW_SELLERS is off', () => {
    const { container } = show({ on: false, currentUser: member() });
    expect(screen.queryByTestId('follow-button')).not.toBeInTheDocument();
    expect(container.querySelector('button')).toBeNull();
  });

  it('says "Follow" to a member who does not follow the seller', () => {
    const { container } = show({ currentUser: member() });
    const button = screen.getByRole('button', { name: 'Follow @vaultkid' });
    expect(button).toHaveTextContent('Follow');
    expect(button).toHaveAttribute('data-following', 'false');
    expect(container.textContent).not.toMatch(BANNED);
  });

  it('says "Following" to a member who follows the seller', () => {
    show({ currentUser: member({ capeswapFollowing: [OTHER, SELLER] }) });
    const button = screen.getByRole('button', {
      name: 'Following @vaultkid. Press to unfollow.',
    });
    expect(button).toHaveTextContent('Following');
    expect(button).toHaveAttribute('data-following', 'true');
  });

  it('follows through the server and says "Following" right away', async () => {
    const user = userEvent.setup();
    show({ currentUser: member() });
    await user.click(screen.getByRole('button', { name: 'Follow @vaultkid' }));
    await waitFor(() => expect(callsTo('/api/capeswap/follows/follow')).toHaveLength(1));
    expect(bodyOf(callsTo('/api/capeswap/follows/follow')[0])).toEqual({ userId: SELLER });
    expect(
      await screen.findByRole('button', { name: 'Following @vaultkid. Press to unfollow.' })
    ).toBeInTheDocument();
  });

  it('unfollows through the server and says "Follow" again', async () => {
    const user = userEvent.setup();
    show({ currentUser: member({ capeswapFollowing: [SELLER] }) });
    await user.click(
      screen.getByRole('button', { name: 'Following @vaultkid. Press to unfollow.' })
    );
    await waitFor(() => expect(callsTo('/api/capeswap/follows/unfollow')).toHaveLength(1));
    expect(bodyOf(callsTo('/api/capeswap/follows/unfollow')[0])).toEqual({ userId: SELLER });
    expect(await screen.findByRole('button', { name: 'Follow @vaultkid' })).toBeInTheDocument();
  });

  it('works from the keyboard', async () => {
    const user = userEvent.setup();
    show({ currentUser: member() });
    await user.tab();
    expect(screen.getByRole('button', { name: 'Follow @vaultkid' })).toHaveFocus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(callsTo('/api/capeswap/follows/follow')).toHaveLength(1));
    // The keyboard stays on the button
    expect(
      await screen.findByRole('button', { name: 'Following @vaultkid. Press to unfollow.' })
    ).toHaveFocus();
  });

  it('sends one request for a double click', async () => {
    const user = userEvent.setup();
    let finish;
    window.fetch = jest.fn(() => new Promise(resolve => (finish = resolve)));
    show({ currentUser: member() });
    const button = screen.getByRole('button', { name: 'Follow @vaultkid' });
    await user.click(button);
    await user.click(button);
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(callsTo('/api/capeswap/follows/follow')).toHaveLength(1);
    finish({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) });
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'));
  });

  it('says so when the member follows 100 sellers already, and stays "Follow"', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(() => answer({ error: 'limit', max: 100 }, 409));
    show({ currentUser: member() });
    await user.click(screen.getByRole('button', { name: 'Follow @vaultkid' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You follow 100 sellers, the most you can. Unfollow one to follow another.'
    );
    expect(screen.getByRole('button', { name: 'Follow @vaultkid' })).toBeInTheDocument();
  });

  it('says only that it cannot be followed when the server refuses for a block', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(() => answer({ error: 'cannot-follow' }, 403));
    show({ currentUser: member() });
    await user.click(screen.getByRole('button', { name: 'Follow @vaultkid' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("You can't follow this seller.");
    expect(screen.getByRole('alert').textContent).not.toMatch(/block/i);
  });

  it('says it did not work when the server cannot be reached, and can be tried again', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(() => Promise.reject(new Error('offline')));
    show({ currentUser: member() });
    await user.click(screen.getByRole('button', { name: 'Follow @vaultkid' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "That didn't work. Check your connection and try again."
    );
    window.fetch = jest.fn(() => answer({ count: 1 }));
    await user.click(screen.getByRole('button', { name: 'Follow @vaultkid' }));
    expect(
      await screen.findByRole('button', { name: 'Following @vaultkid. Press to unfollow.' })
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeEmptyDOMElement();
  });

  it('sends a signed-out visitor to the sign-in page, to come back to the same page', async () => {
    const user = userEvent.setup();
    show({ currentUser: null });
    await user.click(screen.getByRole('button', { name: 'Follow @vaultkid' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/login|/');
    expect(window.fetch).not.toHaveBeenCalled();
  });

  it("shows nothing on the member's own page", () => {
    show({ currentUser: member({}, SELLER) });
    expect(screen.queryByTestId('follow-button')).not.toBeInTheDocument();
  });

  it('shows nothing when there is a block between the two, either way', () => {
    const blockedBySeller = show({ currentUser: member({ capeswapBlockedBy: [SELLER] }) });
    expect(screen.queryByTestId('follow-button')).not.toBeInTheDocument();
    blockedBySeller.unmount();
    show({ currentUser: member({ capeswapBlocked: [SELLER], capeswapFollowing: [SELLER] }) });
    expect(screen.queryByTestId('follow-button')).not.toBeInTheDocument();
  });

  it('shows nothing without a seller', () => {
    show({ currentUser: member() }, { sellerId: undefined });
    expect(screen.queryByTestId('follow-button')).not.toBeInTheDocument();
  });

  it('names "this seller" when the page has no name for them', () => {
    show({ currentUser: member() }, { sellerName: '' });
    expect(screen.getByRole('button', { name: 'Follow this seller' })).toBeInTheDocument();
  });
});

describe("A seller's own follower count", () => {
  const showCount = (options, props = {}) =>
    render(<FollowerCount userId={ME} {...props} />, {
      messages,
      initialState: stateOf(options),
    });

  it('shows the member their own number, and says only they see it', async () => {
    window.fetch = jest.fn(() => answer({ followers: 12 }));
    showCount({ currentUser: member() });
    const line = await screen.findByTestId('follower-count');
    expect(line).toHaveTextContent('12 followers. Only you see this number.');
    expect(callsTo('/api/capeswap/follows/mine')).toHaveLength(1);
    // A GET: nothing is sent that names anyone
    expect(callsTo('/api/capeswap/follows/mine')[0][1].method).toBeUndefined();
  });

  it('says "1 follower" and "No followers yet"', async () => {
    window.fetch = jest.fn(() => answer({ followers: 1 }));
    const one = showCount({ currentUser: member() });
    expect(await screen.findByTestId('follower-count')).toHaveTextContent('1 follower.');
    one.unmount();
    window.fetch = jest.fn(() => answer({ followers: 0 }));
    showCount({ currentUser: member() });
    expect(await screen.findByTestId('follower-count')).toHaveTextContent('No followers yet.');
  });

  it('can leave out "No followers yet"', async () => {
    window.fetch = jest.fn(() => answer({ followers: 0 }));
    showCount({ currentUser: member() }, { hideZero: true });
    await waitFor(() => expect(callsTo('/api/capeswap/follows/mine')).toHaveLength(1));
    expect(screen.queryByTestId('follower-count')).not.toBeInTheDocument();
  });

  it("never asks, and shows nothing, on somebody else's page", async () => {
    window.fetch = jest.fn(() => answer({ followers: 12 }));
    showCount({ currentUser: member() }, { userId: SELLER });
    showCount({ currentUser: null });
    await Promise.resolve();
    expect(window.fetch).not.toHaveBeenCalled();
    expect(screen.queryByTestId('follower-count')).not.toBeInTheDocument();
  });

  it('never asks while FOLLOW_SELLERS is off', async () => {
    window.fetch = jest.fn(() => answer({ followers: 12 }));
    showCount({ on: false, currentUser: member() });
    await Promise.resolve();
    expect(window.fetch).not.toHaveBeenCalled();
    expect(screen.queryByTestId('follower-count')).not.toBeInTheDocument();
  });

  it('shows nothing, not a wrong number, when it cannot be read', async () => {
    window.fetch = jest.fn(() => answer({ followers: null }));
    const none = showCount({ currentUser: member() });
    await waitFor(() => expect(callsTo('/api/capeswap/follows/mine')).toHaveLength(1));
    expect(screen.queryByTestId('follower-count')).not.toBeInTheDocument();
    none.unmount();
    window.fetch = jest.fn(() => answer({ error: 'failed' }, 502));
    showCount({ currentUser: member() });
    await waitFor(() => expect(callsTo('/api/capeswap/follows/mine')).toHaveLength(1));
    expect(screen.queryByTestId('follower-count')).not.toBeInTheDocument();
  });
});
