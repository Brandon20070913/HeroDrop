import { createOwnListing } from '../../util/testData';
import { countByStatus } from './ManageListingsPage';
import { getListingStatus } from './ManageListingCard/CardThumbnail';

// User friction #44: the state of each listing, and the heading's count by state
const listingIn = (id, state, quantity) => {
  const listing = createOwnListing(id, {
    state,
    publicData: { transactionProcessAlias: 'default-purchase/release-1' },
  });
  return quantity == null ? listing : { ...listing, currentStock: { attributes: { quantity } } };
};

describe('My listings states', () => {
  it('reads Live, Sold, Draft, Closed and Waiting for approval', () => {
    expect(getListingStatus(listingIn('a', 'published', 1))).toEqual('live');
    expect(getListingStatus(listingIn('b', 'published', 0))).toEqual('sold');
    expect(getListingStatus(listingIn('c', 'draft'))).toEqual('draft');
    expect(getListingStatus(listingIn('d', 'closed'))).toEqual('closed');
    expect(getListingStatus(listingIn('e', 'pendingApproval'))).toEqual('pendingApproval');
  });

  it('counts them in a fixed order, leaving out states with none', () => {
    const listings = [
      listingIn('a', 'published', 1),
      listingIn('b', 'published', 0),
      listingIn('c', 'published', 2),
      listingIn('d', 'draft'),
    ];
    expect(countByStatus(listings)).toEqual([
      { status: 'live', count: 2 },
      { status: 'sold', count: 1 },
      { status: 'draft', count: 1 },
    ]);
  });
});
