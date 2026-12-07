import React, { act } from 'react';
import '@testing-library/jest-dom';

import {
  createCurrentUser,
  createListing,
  createOwnListing,
  createReview,
  createUser,
} from '../../util/testData';
import {
  getHostedConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../util/testHelpers';
import en from '../../translations/en.json';

import ProfilePage from './ProfilePage';

const { screen, within } = testingLibrary;

// CapeSwap: the seller profile (reference/collection.html). These tests read the English texts.

const SELLER_ID = 'seller1';
const COLLECTION = 'capeswap-collection';
const config = getHostedConfiguration();

const sellerProfile = ({ sales, rating, ships, showValues, badgeStyle } = {}) => ({
  displayName: 'vaultkid',
  abbreviatedName: 'VK',
  bio: 'Golden age comics and vinyl.',
  publicData: {
    userType: 'a',
    ...(showValues ? { showCollectionValues: true } : {}),
    ...(badgeStyle ? { badgeStyle } : {}),
    // Never shown, even with a value
    city: 'Springfield',
  },
  metadata: {
    ...(Number.isInteger(sales)
      ? {
          successfulSales: sales,
          sellerStatus: sales >= 10 ? 'trusted-seller' : 'new-seller',
        }
      : {}),
    ...(rating ? { sellerRating: rating } : {}),
    ...(ships ? { shipDays: ships } : {}),
  },
});

const collectionItem = (id, { owner, shownValue } = {}) => {
  const attributes = {
    title: `${id} title`,
    state: 'published',
    publicData: {
      listingType: COLLECTION,
      collectionCategory: 'comics',
      ...(shownValue ? { shownValue: { amount: 125000, currency: 'USD' } } : {}),
    },
    ...(owner
      ? {
          privateData: {
            paidPrice: { amount: 40000, currency: 'USD' },
            estimatedValue: { amount: 125000, currency: 'USD' },
          },
        }
      : {}),
  };
  return owner
    ? createOwnListing(id, { ...attributes, price: null })
    : createListing(id, { ...attributes, price: null });
};

/**
 * @param {Object} options
 * @param {'owner'|'visitor'|'loggedOut'} options.viewer
 */
const stateFor = ({ viewer, profile = {}, reviews = [], showValues = false } = {}) => {
  const profileAttributes = sellerProfile({ ...profile, showValues });
  const seller = createUser(SELLER_ID, { profile: profileAttributes });
  const forSale = createListing('sale1');
  const publicItem = collectionItem('item1', { shownValue: showValues });
  const ownItem = collectionItem('item1', { owner: true, shownValue: showValues });

  const currentUser =
    viewer === 'owner'
      ? createCurrentUser(SELLER_ID, {
          profile: { ...profileAttributes, firstName: 'V', lastName: 'K', privateData: {} },
        })
      : viewer === 'visitor'
      ? createCurrentUser('visitor1')
      : null;

  return {
    ProfilePage: {
      userId: seller.id,
      userListingRefs: [{ id: forSale.id, type: 'listing' }],
      forSaleCount: 1,
      userShowError: null,
      queryListingsError: null,
      reviews,
      queryReviewsError: null,
      collectionRefs: [{ id: publicItem.id, type: 'listing' }],
      collectionCount: 1,
      collectionLoaded: true,
      queryCollectionError: null,
      ownCollectionRefs: viewer === 'owner' ? [{ id: ownItem.id, type: 'ownListing' }] : [],
      ownCollectionLoaded: false,
    },
    user: {
      currentUser,
      currentUserHasListings: false,
      sendVerificationEmailInProgress: false,
    },
    marketplaceData: {
      entities: {
        user: { [SELLER_ID]: seller },
        listing: {
          sale1: { ...forSale, relationships: { author: seller } },
          item1: publicItem,
        },
        ownListing: { item1: ownItem },
      },
    },
  };
};

const renderProfile = async (state, search = '') => {
  await act(async () => {
    render(
      <ProfilePage
        params={{ id: SELLER_ID }}
        location={{ pathname: `/u/${SELLER_ID}`, search, hash: '' }}
        scrollingDisabled={false}
      />,
      { initialState: state, config, messages: en }
    );
  });
};

const tabNames = () =>
  within(screen.getByRole('group', { name: 'Shop view' }))
    .getAllByRole('button')
    .map(b => b.textContent);

describe('CapeSwap profile: who sees what', () => {
  it('the owner sees Edit shop, both share pills, the badge card, the values and the Wishlist tab', async () => {
    await renderProfile(stateFor({ viewer: 'owner', profile: { sales: 7 } }));

    expect(screen.getByRole('link', { name: 'Edit shop' })).toHaveAttribute(
      'href',
      '/profile-settings'
    );
    expect(screen.getByRole('button', { name: 'Share profile' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Share my collection' })).toBeInTheDocument();
    expect(tabNames()).toEqual(['For sale (1)', 'Collection (1)', 'Wishlist (0)', 'Reviews (0)']);
    // Not earned yet: the progress card
    expect(
      screen.getByText('7 of 10 successful sales to your Trusted Seller badge.')
    ).toBeInTheDocument();
    // The value cards, with the owner's own total
    expect(screen.getByRole('heading', { name: 'Your collection is worth' })).toBeInTheDocument();
    expect(screen.getByText('Where the value is')).toBeInTheDocument();
    expect(screen.getByText('Today · only you can see your value')).toBeInTheDocument();
  });

  it('a signed-in visitor sees the profile and Share profile, and nothing of the owner’s', async () => {
    await renderProfile(stateFor({ viewer: 'visitor', profile: { sales: 42 } }));

    expect(screen.getByRole('heading', { level: 1, name: '@vaultkid' })).toBeInTheDocument();
    expect(screen.getByText('Golden age comics and vinyl.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Share profile' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit shop' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Share my collection' })).toBeNull();
    expect(tabNames()).toEqual(['For sale (1)', 'Collection (1)', 'Reviews (0)']);
    expect(screen.queryByText(/Pick your mini hero/)).toBeNull();
    expect(screen.queryByText('Your collection is worth')).toBeNull();
    expect(screen.queryByText('Where the value is')).toBeNull();
  });

  it('a signed-out visitor sees the same as a signed-in visitor', async () => {
    await renderProfile(stateFor({ viewer: 'loggedOut', profile: { sales: 42 } }));

    expect(screen.getByRole('button', { name: 'Share profile' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit shop' })).toBeNull();
    expect(tabNames()).toEqual(['For sale (1)', 'Collection (1)', 'Reviews (0)']);
    expect(screen.queryByText('Your collection is worth')).toBeNull();
  });

  it('a visitor cannot open the Wishlist tab from the address', async () => {
    await renderProfile(stateFor({ viewer: 'visitor' }), '?tab=wishlist');

    expect(screen.getByRole('button', { name: 'For sale (1)' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('never shows a city, address or location', async () => {
    await renderProfile(stateFor({ viewer: 'visitor' }));
    expect(screen.queryByText(/Springfield/)).toBeNull();
  });
});

describe('CapeSwap profile: collection values', () => {
  it('a visitor sees collection items without values by default', async () => {
    await renderProfile(stateFor({ viewer: 'visitor' }), '?tab=collection');

    expect(screen.getByText('item1 title')).toBeInTheDocument();
    expect(screen.queryByText(/1,250/)).toBeNull();
    expect(screen.queryByText(/You paid/)).toBeNull();
    // Collection items are never buyable and never open a chat
    expect(screen.queryByRole('button', { name: /buy/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /message|chat/i })).toBeNull();
  });

  it('a visitor sees the value when the owner switched on Show values, never what was paid', async () => {
    await renderProfile(stateFor({ viewer: 'visitor', showValues: true }), '?tab=collection');

    expect(screen.getByText('$1,250')).toBeInTheDocument();
    expect(screen.queryByText(/You paid/)).toBeNull();
  });

  it('the owner sees the value and what they paid, with Edit and Sell this', async () => {
    await renderProfile(stateFor({ viewer: 'owner' }), '?tab=collection');

    expect(screen.getByRole('button', { name: 'Add an item' })).toBeInTheDocument();
    expect(screen.getAllByText('$1,250').length).toBeGreaterThan(0);
    expect(screen.getByText('You paid $400')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sell this' })).toBeInTheDocument();
  });
});

describe('CapeSwap profile: stats line and badge', () => {
  it('a seller with 0 sales and no reviews: no badge, no rating, no sales in the line', async () => {
    await renderProfile(stateFor({ viewer: 'visitor', profile: { sales: 0 } }));

    expect(screen.queryByRole('img', { name: 'HeroDrop.badge.trustedSellerAlt' })).toBeNull();
    expect(screen.queryByText('Trusted Seller')).toBeNull();
    expect(screen.queryByText(/★/)).toBeNull();
    expect(screen.queryByText(/successful sale/)).toBeNull();
    expect(screen.getByText('1 for sale')).toBeInTheDocument();
    expect(screen.getByText('1 in collection')).toBeInTheDocument();
  });

  it('a seller with 9 sales has no badge; the owner sees 9 of 10', async () => {
    await renderProfile(stateFor({ viewer: 'owner', profile: { sales: 9 } }));

    expect(screen.queryByText('Trusted Seller')).toBeNull();
    expect(screen.getByText('9 successful sales')).toBeInTheDocument();
    expect(
      screen.getByText('9 of 10 successful sales to your Trusted Seller badge.')
    ).toBeInTheDocument();
  });

  it('a seller with 42 sales, 38 ratings and quick shipping: the full stats line', async () => {
    await renderProfile(
      stateFor({
        viewer: 'visitor',
        profile: {
          sales: 42,
          rating: { average: 4.86, count: 38 },
          ships: { average: 2.2, orders: 20 },
        },
      })
    );

    expect(screen.getByText('Trusted Seller')).toBeInTheDocument();
    expect(screen.getByText('★ 4.9 (38 ratings)')).toBeInTheDocument();
    expect(screen.getByText('42 successful sales')).toBeInTheDocument();
    expect(screen.getByText('Ships in about 2 days')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reviews (38)' })).toBeInTheDocument();
  });

  it('the owner with 42 sales picks a mini hero from six', async () => {
    await renderProfile(stateFor({ viewer: 'owner', profile: { sales: 42, badgeStyle: 'jet' } }));

    expect(screen.getByText('You earned it. Pick your mini hero.')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Sellers get this badge after 10 successful sales. You have 42. It shows right after your @name on your shop and on every listing.'
      )
    ).toBeInTheDocument();
    expect(screen.getByText('Trusted Seller badge · Jet')).toBeInTheDocument();
    const picker = screen.getByRole('group', { name: 'Pick your mini hero' });
    const choices = within(picker).getAllByRole('button');
    expect(choices.map(c => c.textContent)).toEqual([
      'Cape',
      'Jet',
      'Ace',
      'Bot',
      'Spark',
      'Ninja',
    ]);
    expect(within(picker).getByRole('button', { name: 'Jet' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });
});

describe('CapeSwap profile: reviews', () => {
  const reviewOf = (id, rating, day, content) =>
    createReview(
      id,
      { rating, content, createdAt: new Date(Date.UTC(2026, 10, day, 12)) },
      {
        author: createUser(`${id}buyer`, { profile: { displayName: `${id}buyer` } }),
        listing: createListing(`${id}item`),
      }
    );

  it('shows "No ratings yet" when there are none, in the stats line and the Reviews tab', async () => {
    await renderProfile(stateFor({ viewer: 'visitor' }), '?tab=reviews');
    expect(screen.getAllByText('No ratings yet')).toHaveLength(2);
  });

  it('lists reviews newest first with stars, comment, @name, date and the item bought', async () => {
    const reviews = [
      reviewOf('r1', 5, 2, 'Fast and well packed.'),
      reviewOf('r2', 4, 20, 'Great copy.'),
      reviewOf('r3', 5, 11, 'As described.'),
    ];
    await renderProfile(stateFor({ viewer: 'visitor', reviews }), '?tab=reviews');

    // Average of 5, 4 and 5, one decimal
    expect(screen.getByText('4.7')).toBeInTheDocument();
    expect(screen.getByText('3 ratings')).toBeInTheDocument();

    const comments = screen
      .getAllByText(/Fast and well packed\.|Great copy\.|As described\./)
      .map(el => el.textContent);
    expect(comments).toEqual(['Great copy.', 'As described.', 'Fast and well packed.']);
    expect(screen.getByText('@r2buyer')).toBeInTheDocument();
    expect(screen.getByText('November 20, 2026')).toBeInTheDocument();
    expect(screen.getByText('Bought: r2item title')).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: 'Rated 5 out of 5' })).toHaveLength(2);
  });
});

describe('CapeSwap profile: link preview', () => {
  it('titles the page "@vaultkid on CapeSwap"', async () => {
    await renderProfile(
      stateFor({ viewer: 'loggedOut', profile: { sales: 42, rating: { average: 4.9, count: 38 } } })
    );
    // react-helmet-async writes the title after the render
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expect(document.title).toBe('@vaultkid on CapeSwap');
  });
});

describe('CapeSwap profile: fields never shown', () => {
  const { isHiddenUserField } = require('./ProfilePage');

  it('hides the badge style, the seller stats and anything about where someone lives', () => {
    ['badgeStyle', 'sellerStatus', 'successfulSales', 'sellerRating', 'shipDays'].forEach(key =>
      expect(isHiddenUserField(key)).toBe(true)
    );
    [
      'city',
      'homeCity',
      'location',
      'address',
      'country',
      'zipCode',
      'postalCode',
      'region',
    ].forEach(key => expect(isHiddenUserField(key)).toBe(true));
    ['favoriteHero', 'collectingSince'].forEach(key => expect(isHiddenUserField(key)).toBe(false));
  });
});
