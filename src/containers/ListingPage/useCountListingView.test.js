import React from 'react';

import { renderWithProviders as render } from '../../util/testHelpers';

import useCountListingView from './useCountListingView';

const Counter = ({ listing, isOwnListing }) => {
  useCountListingView(listing, isOwnListing);
  return null;
};

const listingOf = (uuid, state = 'published') => ({
  id: { uuid },
  attributes: { state, publicData: {} },
});

describe('useCountListingView (fix #33)', () => {
  const realFetch = window.fetch;
  let calls;
  beforeEach(() => {
    calls = [];
    window.fetch = jest.fn((url, options) => {
      calls.push({ url, body: JSON.parse(options.body) });
      return Promise.resolve({ ok: true });
    });
    window.sessionStorage.clear();
  });
  afterEach(() => {
    window.fetch = realFetch;
  });

  it('sends one view per tab, with only the listing ID', () => {
    const listing = listingOf('aaaaaaaa-0000-4000-8000-000000000001');
    const first = render(<Counter listing={listing} isOwnListing={false} />);
    first.unmount();
    render(<Counter listing={listing} isOwnListing={false} />);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toMatch(/\/api\/capeswap\/listing-view$/);
    expect(calls[0].body).toEqual({ listingId: 'aaaaaaaa-0000-4000-8000-000000000001' });
  });

  it("doesn't count the seller, a closed listing, or before the signed-in user is known", () => {
    render(<Counter listing={listingOf('aaaaaaaa-0000-4000-8000-000000000002')} isOwnListing />);
    render(
      <Counter
        listing={listingOf('aaaaaaaa-0000-4000-8000-000000000003', 'closed')}
        isOwnListing={false}
      />
    );
    render(
      <Counter listing={listingOf('aaaaaaaa-0000-4000-8000-000000000004')} isOwnListing={false} />,
      { initialState: { auth: { isAuthenticated: true }, user: { currentUser: null } } }
    );
    expect(calls).toHaveLength(0);
  });
});
