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
  OLD_TRUST_LOOK,
  withTrustSwitches,
} from '../../util/testHelpers';
import en from '../../translations/en.json';

import trustConfig from '../../config/configCapeSwapTrust';

import ProfileHeader from './ProfileHeader';
import ProfilePage from './ProfilePage';

const { screen, within } = testingLibrary;

// CapeSwap: the seller profile (reference/collection.html). These tests read the English texts.

const SELLER_ID = 'seller1';
const COLLECTION = 'capeswap-collection';
const config = getHostedConfiguration();

const sellerProfile = ({
  sales,
  rating,
  ships,
  showValues,
  badgeStyle,
  trust,
  buyerBadges,
  rank,
} = {}) => ({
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
          qualifyingSales: sales,
          sellerStatus: sales >= 10 ? 'trusted-seller' : 'new-seller',
        }
      : {}),
    ...(rating ? { sellerRating: rating } : {}),
    ...(ships ? { shipDays: ships } : {}),
    // Trust rebuild: what the server job saves
    ...(trust ? { sellerTrust: trust } : {}),
    ...(buyerBadges ? { buyerBadges } : {}),
    ...(rank ? { rank } : {}),
  },
});

const usd = amount => ({ amount, currency: 'USD' });
const daysAgo = n => new Date(Date.now() - n * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

const collectionItem = (
  id,
  {
    owner,
    shownValue,
    category = 'comics',
    estimate = 125000,
    paid = 40000,
    history,
    state = 'published',
    sold = false,
  } = {}
) => {
  const attributes = {
    title: `${id} title`,
    state,
    publicData: {
      listingType: COLLECTION,
      collectionCategory: category,
      ...(shownValue ? { shownValue: usd(estimate), shownValueSource: 'estimate' } : {}),
      ...(sold ? { collectionState: 'sold' } : {}),
    },
    ...(owner
      ? {
          privateData: {
            ...(paid != null ? { paidPrice: usd(paid) } : {}),
            ...(estimate != null ? { estimatedValue: usd(estimate) } : {}),
            ...(history ? { valueHistory: history } : {}),
            ...(sold ? { soldAt: daysAgo(1) } : {}),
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
const stateFor = ({
  viewer,
  profile = {},
  reviews = [],
  showValues = false,
  ownItems,
  history,
} = {}) => {
  const profileAttributes = sellerProfile({ ...profile, showValues });
  const seller = createUser(SELLER_ID, { profile: profileAttributes });
  const forSale = createListing('sale1');
  const publicItem = collectionItem('item1', { shownValue: showValues });
  const owned = ownItems || [collectionItem('item1', { owner: true, shownValue: showValues })];

  const currentUser =
    viewer === 'owner'
      ? createCurrentUser(SELLER_ID, {
          profile: {
            ...profileAttributes,
            firstName: 'V',
            lastName: 'K',
            privateData: history ? { collectionHistory: history } : {},
          },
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
      ownCollectionRefs:
        viewer === 'owner' ? owned.map(item => ({ id: item.id, type: 'ownListing' })) : [],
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
        ownListing: owned.reduce((all, item) => ({ ...all, [item.id.uuid]: item }), {}),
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
  // The look before Stage 3; the new look has its own tests below
  withTrustSwitches(OLD_TRUST_LOOK);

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
      screen.getByText('7 of 10 qualifying sales to your Trusted Seller badge.')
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

  it('the owner sees the value, its source, what they paid and the gain, with Edit value, Edit and Sell this', async () => {
    await renderProfile(stateFor({ viewer: 'owner' }), '?tab=collection');

    expect(screen.getByRole('button', { name: 'Add an item' })).toBeInTheDocument();
    expect(screen.getAllByText('$1,250').length).toBeGreaterThan(0);
    expect(screen.getByText('Your estimate')).toBeInTheDocument();
    expect(screen.getByText(/You paid \$400/)).toBeInTheDocument();
    expect(screen.getByText('Up $850 (213%)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit value' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sell this' })).toBeInTheDocument();
  });

  it('a visitor sees each value with its source, and never the total, the chart or what was paid', async () => {
    await renderProfile(stateFor({ viewer: 'visitor', showValues: true }), '?tab=collection');

    expect(screen.getByText('$1,250')).toBeInTheDocument();
    expect(screen.getByText("Owner's estimate")).toBeInTheDocument();
    expect(screen.queryByText('Your collection is worth')).toBeNull();
    expect(screen.queryByText('Where the value is')).toBeNull();
    expect(screen.queryByRole('img', { name: /Line chart/ })).toBeNull();
    expect(screen.queryByText(/this year|since you started/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit value' })).toBeNull();
  });
});

describe('CapeSwap profile: the two value cards', () => {
  it('match the mockup: total, chart, "12 months ago" line, small print and the breakdown', async () => {
    const ownItems = [
      collectionItem('c1', { owner: true, category: 'comics', estimate: 690000 }),
      collectionItem('f1', { owner: true, category: 'action-figures', estimate: 260000 }),
      collectionItem('s1', { owner: true, category: 'statues', estimate: 190000 }),
      collectionItem('t1', { owner: true, category: 'trading-cards', estimate: 108000 }),
    ];
    await renderProfile(stateFor({ viewer: 'owner', ownItems }));

    expect(screen.getByText('$12,480')).toBeInTheDocument();
    expect(screen.getByText('Estimates, not appraisals.')).toBeInTheDocument();
    expect(screen.getByText('Today · only you can see your value')).toBeInTheDocument();
    // Too few weekly points yet: a flat line
    expect(screen.getByText('Your chart fills in week by week.')).toBeInTheDocument();
    const rows = screen
      .getAllByRole('button', { name: /of your collection value/ })
      .map(b => b.getAttribute('aria-label'));
    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatch(/\$6,900, 55% of your collection value/);
    expect(rows[3]).toMatch(/\$1,080, 9% of your collection value/);
  });

  it('with no items: the empty card with Add to collection, no chip and no breakdown', async () => {
    await renderProfile(stateFor({ viewer: 'owner', ownItems: [] }));

    expect(
      screen.getByText('Add your first item to see what your collection is worth')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add to collection' })).toBeInTheDocument();
    expect(screen.queryByText('Where the value is')).toBeNull();
    expect(screen.queryByText(/this year|since you started/)).toBeNull();
  });

  it('items without a value count as $0, say "Add a value", and are counted above the total', async () => {
    const ownItems = [
      collectionItem('v1', { owner: true, estimate: 50000 }),
      collectionItem('n1', { owner: true, estimate: null, paid: null }),
    ];
    await renderProfile(stateFor({ viewer: 'owner', ownItems }), '?tab=collection');

    expect(screen.getByText('1 item has no value yet.')).toBeInTheDocument();
    expect(screen.getAllByText('$500').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Add a value' })).toBeInTheDocument();
  });

  it('one category gives one full bar', async () => {
    await renderProfile(stateFor({ viewer: 'owner' }));
    const rows = screen.getAllByRole('button', { name: /of your collection value/ });
    expect(rows).toHaveLength(1);
    expect(rows[0].getAttribute('aria-label')).toMatch(/100% of your collection value/);
  });

  it('a collection under 12 months old shows the change "since you started"', async () => {
    const ownItems = [
      collectionItem('g1', {
        owner: true,
        estimate: 125000,
        history: [{ d: daysAgo(60), v: 100000 }, { d: daysAgo(10), v: 125000 }],
      }),
    ];
    await renderProfile(stateFor({ viewer: 'owner', ownItems }));
    expect(screen.getByText('Up $250 since you started')).toBeInTheDocument();
  });

  it('a dropping item: "Down" in the darker orange chip', async () => {
    const ownItems = [
      collectionItem('d1', {
        owner: true,
        estimate: 90000,
        history: [{ d: daysAgo(60), v: 100000 }, { d: daysAgo(5), v: 90000 }],
      }),
    ];
    await renderProfile(stateFor({ viewer: 'owner', ownItems }));
    const chip = screen.getByText('Down $100 since you started');
    expect(chip.className).toMatch(/chipDown/);
  });

  it('a sold item has left the collection: not in the tab, not in the total', async () => {
    const ownItems = [
      collectionItem('k1', { owner: true, estimate: 50000 }),
      collectionItem('s1', { owner: true, estimate: 70000, state: 'closed', sold: true }),
    ];
    await renderProfile(stateFor({ viewer: 'owner', ownItems }), '?tab=collection');

    expect(screen.getByRole('button', { name: 'Collection (1)' })).toBeInTheDocument();
    expect(screen.queryByText('s1 title')).toBeNull();
    expect(screen.getAllByText('$500').length).toBeGreaterThan(0);
    expect(screen.queryByText('$1,200')).toBeNull();
  });

  it('a row of "Where the value is" shows only that category in the Collection tab', async () => {
    const ownItems = [
      collectionItem('c1', { owner: true, category: 'comics', estimate: 50000 }),
      collectionItem('s1', { owner: true, category: 'statues', estimate: 30000 }),
    ];
    await renderProfile(
      stateFor({ viewer: 'owner', ownItems }),
      '?tab=collection&category=statues'
    );

    expect(screen.getByText('s1 title')).toBeInTheDocument();
    expect(screen.queryByText('c1 title')).toBeNull();
    expect(screen.getByText(/^Showing .+ \(1\)$/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show all' })).toBeInTheDocument();
  });

  it('fits a total of a million dollars and more', async () => {
    const ownItems = [collectionItem('m1', { owner: true, estimate: 123456700 })];
    await renderProfile(stateFor({ viewer: 'owner', ownItems }));
    const total = screen.getAllByText('$1,234,567').find(el => el.className === 'total');
    // The letters get smaller with the number of characters (CollectionValue.module.css)
    expect(total.style.getPropertyValue('--hdValueChars')).toBe('10');
  });
});

describe('CapeSwap profile: values stay private', () => {
  const secretTexts = ['$400', 'paidPrice', 'estimatedValue', 'collectionHistory', 'valueHistory'];

  ['visitor', 'loggedOut'].forEach(viewer => {
    it(`a ${viewer} gets no value, paid price or snapshot in the page`, async () => {
      await renderProfile(stateFor({ viewer }), '?tab=collection');
      const html = document.documentElement.innerHTML;
      secretTexts.forEach(text => expect(html).not.toContain(text));
      expect(html).not.toContain('1,250');
      expect(screen.queryByText('Your collection is worth')).toBeNull();
    });

    it(`a ${viewer} sees per-item values only once Show values is on, and still no paid price`, async () => {
      await renderProfile(stateFor({ viewer, showValues: true }), '?tab=collection');
      const html = document.documentElement.innerHTML;
      expect(screen.getByText('$1,250')).toBeInTheDocument();
      secretTexts.forEach(text => expect(html).not.toContain(text));
      expect(screen.queryByText('Your collection is worth')).toBeNull();
    });
  });

  it('the link preview never has a value, even with Show values on', async () => {
    await renderProfile(stateFor({ viewer: 'loggedOut', showValues: true }));
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    const preview = Array.from(document.head.querySelectorAll('meta'))
      .map(m => m.getAttribute('content') || '')
      .join(' ');
    expect(preview).not.toMatch(/\$|1,250|1250/);
  });
});

describe('CapeSwap profile: stats line and badge', () => {
  // The look before Stage 3; the new look has its own tests below
  withTrustSwitches(OLD_TRUST_LOOK);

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
      screen.getByText('9 of 10 qualifying sales to your Trusted Seller badge.')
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
    await renderProfile(
      stateFor({ viewer: 'owner', profile: { sales: 42, badgeStyle: 'kitbash' } })
    );

    expect(screen.getByText('You earned it. Pick your mini hero.')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Sellers get this badge after 10 qualifying sales. You have 42. It shows right after your @name on your shop and on every listing.'
      )
    ).toBeInTheDocument();
    expect(screen.getByText('Trusted Seller badge · Kitbash')).toBeInTheDocument();
    const picker = screen.getByRole('group', { name: 'Pick your mini hero' });
    const choices = within(picker).getAllByRole('button');
    expect(choices.map(c => c.textContent)).toEqual([
      'Keeper',
      'Kitbash',
      'Longbox',
      'Airmail',
      'Sketch',
      'Cameo',
    ]);
    // Each style shows its drawing
    expect(choices.map(c => c.querySelector('img').getAttribute('src'))).toEqual([
      'badge-cape.svg',
      'badge-jet.svg',
      'badge-ace.svg',
      'badge-bot.svg',
      'badge-spark.svg',
      'badge-ninja.svg',
    ]);
    expect(within(picker).getByRole('button', { name: 'Kitbash' })).toHaveAttribute(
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

  it('shows "No reviews yet" in the Reviews tab when nothing is saved', async () => {
    await renderProfile(stateFor({ viewer: 'visitor' }), '?tab=reviews');
    expect(screen.getByText('No reviews yet')).toBeInTheDocument();
  });

  it('shows "% positive" of the last 20 reviews, as the server job saved it', async () => {
    const trust = { sales: 30, positivePercent: 95, positiveOf: 20, reviewCount: 24, badges: {} };
    await renderProfile(stateFor({ viewer: 'visitor', profile: { trust } }), '?tab=reviews');
    expect(screen.getByText('95% positive')).toBeInTheDocument();
    expect(screen.getByText('last 20 reviews')).toBeInTheDocument();
  });

  it('a buyer review shows its answer, the comment, @name, date, and the item and its grade', async () => {
    const reviews = [
      reviewOf('r1', 5, 2, 'Fast and well packed.'),
      reviewOf('r2', 1, 20, 'Worse than listed'),
      reviewOf('r3', 4, 11, 'As described.'),
    ];
    await renderProfile(stateFor({ viewer: 'visitor', reviews }), '?tab=reviews');

    expect(screen.getAllByText('Matched the listing')).toHaveLength(2);
    // The answer's own words, saved because there was no comment, are not shown as a comment
    expect(screen.getAllByText('Worse than listed')).toHaveLength(1);
    const comments = screen
      .getAllByText(/Fast and well packed\.|As described\./)
      .map(el => el.textContent);
    expect(comments).toEqual(['As described.', 'Fast and well packed.']);
    expect(screen.getByText('@r2buyer')).toBeInTheDocument();
    expect(screen.getByText('November 20, 2026')).toBeInTheDocument();
    expect(screen.getByText('Bought: r2item title')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /out of 5/ })).not.toBeInTheDocument();
  });

  it('with the review answers switch off: stars, as before', async () => {
    const before = trustConfig.switches.reviewAnswers;
    trustConfig.switches.reviewAnswers = false;
    try {
      await renderProfile(stateFor({ viewer: 'visitor' }), '?tab=reviews');
      expect(screen.getAllByText('No ratings yet').length).toBeGreaterThan(0);
    } finally {
      trustConfig.switches.reviewAnswers = before;
    }
  });

  it('lists reviews newest first with stars, comment, @name, date and the item bought (switch off)', async () => {
    const before = trustConfig.switches.reviewAnswers;
    trustConfig.switches.reviewAnswers = false;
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
    trustConfig.switches.reviewAnswers = before;
  });
});

describe('Trust rebuild 3-1: the seller profile in the mockup order', () => {
  const trust = {
    sales: 48,
    positivePercent: 98,
    positiveOf: 20,
    reviewCount: 24,
    shipDays: 1,
    claims90: 0,
    newSeller: false,
    badges: {
      'truth-teller': { earned: true },
      'id-verified': { earned: true },
      speedster: { earned: false, have: 2, need: 1, note: 'slow' },
      'on-patrol': { earned: true },
      'fan-favorite': { earned: true },
      'team-up': { earned: false, have: 2, need: 3, note: 'repeat-buyers' },
    },
  };

  it('header (name, badges, four numbers), then listings, reviews and how the badges are earned', async () => {
    const state = stateFor({ viewer: 'visitor', profile: { sales: 48, trust } });
    state.marketplaceData.entities.user[SELLER_ID].attributes.createdAt = new Date(
      Date.UTC(2027, 1, 3)
    );
    await renderProfile(state);

    const header = screen.getByRole('heading', { level: 1, name: '@vaultkid' }).closest('section');
    expect(within(header).getByText('Truth Teller')).toBeInTheDocument();
    expect(within(header).getByText('Accurate descriptions')).toBeInTheDocument();
    expect(within(header).queryByText('Team-Up')).not.toBeInTheDocument();
    const numbers = within(within(header).getByRole('list', { name: 'Seller numbers' }))
      .getAllByRole('listitem')
      .map(li => li.textContent);
    expect(numbers).toEqual([
      '48sales',
      '98%positive (last 20)',
      '1 dayavg. to ship',
      '0claims in 90 days',
    ]);
    expect(within(header).getByText('Member since Feb 2027')).toBeInTheDocument();

    const shop = screen.getByRole('group', { name: 'Shop view' });
    const reviews = screen.getByRole('heading', { name: 'Reviews' });
    const rules = screen.getByRole('heading', { name: 'How this seller earned their badges' });
    const follows = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(header, shop)).toBe(true);
    expect(follows(shop, reviews)).toBe(true);
    expect(follows(reviews, rules)).toBe(true);
    expect(
      screen.getByText('Only buyers with a completed order can leave one.')
    ).toBeInTheDocument();
  });

  it('reviews are a section, not a tab; an old Reviews link opens the shop with the section', async () => {
    await renderProfile(stateFor({ viewer: 'visitor', profile: { trust } }), '?tab=reviews');
    expect(tabNames()).toEqual(['For sale (1)', 'Collection (1)']);
    expect(screen.getByRole('heading', { name: 'Reviews' })).toBeInTheDocument();
  });

  it('no Trusted Seller badge, no stars and no "Badge style" card, even with 42 sales', async () => {
    await renderProfile(
      stateFor({
        viewer: 'owner',
        profile: { sales: 42, rating: { average: 4.9, count: 38 }, trust },
      })
    );
    expect(screen.queryByText('Trusted Seller')).not.toBeInTheDocument();
    expect(screen.queryByText(/★ 4\.9/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Trusted Seller badge/)).not.toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /Trusted Seller/ })).not.toBeInTheDocument();
  });

  it('a seller with nothing saved, no badges and nothing for sale: the page still works', async () => {
    const state = stateFor({ viewer: 'visitor' });
    state.ProfilePage.userListingRefs = [];
    await renderProfile(state);
    expect(screen.getByRole('heading', { level: 1, name: '@vaultkid' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Seller numbers' })).not.toBeInTheDocument();
    expect(screen.getByText('No reviews yet')).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'How this seller earned their badges' })
    ).not.toBeInTheDocument();
  });

  it('a new seller gets the "New seller" label and the Guarantee note', async () => {
    const fresh = {
      ...trust,
      sales: 1,
      newSeller: true,
      positivePercent: null,
      positiveOf: 0,
      shipDays: null,
      badges: {},
    };
    await renderProfile(stateFor({ viewer: 'visitor', profile: { trust: fresh } }));
    const header = screen.getByRole('heading', { level: 1, name: '@vaultkid' }).closest('section');
    expect(within(header).getByText('New seller')).toBeInTheDocument();
    expect(within(header).getByText(/covered by the CapeSwap Guarantee/)).toBeInTheDocument();
  });
});

describe('Trust rebuild 3-4: how the badges are earned', () => {
  const trust = {
    sales: 6,
    positivePercent: 100,
    positiveOf: 4,
    reviewCount: 4,
    shipDays: 0.5,
    claims90: 0,
    newSeller: false,
    badges: {
      'truth-teller': { earned: true },
      'id-verified': { earned: false, note: 'unchecked' },
      speedster: { earned: true },
      'on-patrol': { earned: false, have: 3, need: 5, note: 'recent-sales' },
      'fan-favorite': { earned: false, have: 4, need: 20, note: 'reviews' },
      'team-up': { earned: false, have: 0, need: 3, note: 'repeat-buyers' },
    },
  };

  it('shows visitors each earned badge with its rule at the bottom of the profile, no progress', async () => {
    await renderProfile(stateFor({ viewer: 'visitor', profile: { trust } }));
    const section = screen
      .getByRole('heading', { name: 'How this seller earned their badges' })
      .closest('section');
    expect(within(section).getAllByText('Earned')).toHaveLength(2);
    expect(within(section).getAllByRole('listitem')).toHaveLength(2);
    expect(within(section).queryByText(/needed/)).not.toBeInTheDocument();
  });

  it('shows the seller every badge on their own profile, with progress (Rival Radar fixes)', async () => {
    await renderProfile(stateFor({ viewer: 'owner', profile: { trust } }));
    const section = screen
      .getByRole('heading', { name: 'How this seller earned their badges' })
      .closest('section');
    expect(within(section).getAllByText('Earned')).toHaveLength(2);
    expect(within(section).getByText(/4 of 20 reviews needed/)).toBeInTheDocument();
    expect(within(section).getByText(/3 of 5 needed/)).toBeInTheDocument();
  });

  it('has no badge section for a member with nothing saved', async () => {
    await renderProfile(stateFor({ viewer: 'visitor' }));
    expect(
      screen.queryByRole('heading', { name: 'How this seller earned their badges' })
    ).not.toBeInTheDocument();
  });
});

describe('Trust rebuild 6-2: buyer badges on the profile', () => {
  withTrustSwitches({ buyerBadges: true });

  it('shows the buyer badges the member holds, with their meaning, and no amount', async () => {
    await renderProfile(
      stateFor({
        viewer: 'visitor',
        profile: {
          buyerBadges: {
            'billionaire-by-day': true,
            completionist: false,
            eyewitness: false,
            'good-citizen': true,
            'lightning-hands': false,
          },
        },
      })
    );
    const list = screen.getByRole('list', { name: 'Buyer badges' });
    const items = within(list).getAllByRole('listitem');
    expect(items.map(item => item.textContent)).toEqual([
      expect.stringContaining('Good Citizen'),
      expect.stringContaining('Billionaire by Day'),
    ]);
    expect(list).toHaveTextContent('Big spender');
    expect(list.textContent).not.toMatch(/\$|\d/);
  });

  it('shows nothing for a member who holds none', async () => {
    await renderProfile(
      stateFor({ viewer: 'visitor', profile: { buyerBadges: { 'good-citizen': false } } })
    );
    expect(screen.queryByRole('list', { name: 'Buyer badges' })).toBeNull();
  });
});

describe('Trust rebuild 6-3: the rank frame on the profile', () => {
  withTrustSwitches({ ranks: true });

  it('a Legend has the Legend frame around the photo', async () => {
    await renderProfile(
      stateFor({
        viewer: 'visitor',
        profile: { rank: { level: 'legend', seller: 'rookie', buyer: 'legend' } },
      })
    );
    expect(screen.getByText('Legend rank')).toBeInTheDocument();
  });

  it('a Rookie has no frame', async () => {
    await renderProfile(stateFor({ viewer: 'visitor', profile: { rank: { level: 'rookie' } } }));
    expect(screen.queryByText(/ rank$/)).toBeNull();
  });
});

describe('Follow a seller (FOLLOW_SELLERS) on the seller page', () => {
  // Real members have UUIDs; the Follow button shows for nothing else
  const SELLER_UUID = '00000000-0000-4000-8000-0000000000c1';
  const VISITOR_UUID = '00000000-0000-4000-8000-0000000000b1';
  const seller = more =>
    createUser(SELLER_UUID, {
      profile: { displayName: 'vaultkid', abbreviatedName: 'V' },
      ...more,
    });
  const header = ({ viewerId = null, on = true, user = seller() } = {}) =>
    render(
      <ProfileHeader
        user={user}
        view={{}}
        reviews={[]}
        forSaleCount={1}
        collectionCount={0}
        rootUrl="http://localhost:3000"
        marketplaceName="CapeSwap"
      />,
      {
        initialState: {
          user: { currentUser: viewerId ? createCurrentUser(viewerId) : null },
          capeswapBuying: { switches: { followSellers: on } },
        },
        config,
        messages: en,
      }
    );
  const followCalls = () =>
    window.fetch.mock.calls.filter(call => `${call[0]}`.includes('/follows/'));
  const answer = body =>
    Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, ...body }) });
  const realFetch = window.fetch;
  beforeEach(() => {
    window.fetch = jest.fn(() => answer({ followers: 4 }));
  });
  afterEach(() => {
    window.fetch = realFetch;
  });

  it('shows a visitor the Follow button, and never a follower count', async () => {
    header({ viewerId: VISITOR_UUID });
    expect(await screen.findByRole('button', { name: 'Follow @vaultkid' })).toBeInTheDocument();
    expect(screen.queryByTestId('follower-count')).not.toBeInTheDocument();
    expect(screen.queryByText(/followers?\b/i)).not.toBeInTheDocument();
    // Nobody else's number is ever asked for
    expect(followCalls()).toEqual([]);
  });

  it('shows a signed-out visitor the Follow button too', async () => {
    header();
    expect(await screen.findByRole('button', { name: 'Follow @vaultkid' })).toBeInTheDocument();
    expect(screen.queryByTestId('follower-count')).not.toBeInTheDocument();
    expect(followCalls()).toEqual([]);
  });

  it('shows the seller their own follower count, and no Follow button', async () => {
    header({ viewerId: SELLER_UUID });
    expect(await screen.findByTestId('follower-count')).toHaveTextContent(
      '4 followers. Only you see this number.'
    );
    expect(screen.queryByTestId('follow-button')).not.toBeInTheDocument();
  });

  it('has no Follow button on the page of a banned member', async () => {
    header({ viewerId: VISITOR_UUID, user: seller({ banned: true }) });
    await act(async () => {});
    expect(screen.queryByTestId('follow-button')).not.toBeInTheDocument();
  });

  it('shows neither while the switch is off', async () => {
    header({ viewerId: SELLER_UUID, on: false });
    header({ viewerId: VISITOR_UUID, on: false });
    await act(async () => {});
    expect(screen.queryByTestId('follow-button')).not.toBeInTheDocument();
    expect(screen.queryByTestId('follower-count')).not.toBeInTheDocument();
    expect(followCalls()).toEqual([]);
  });
});

describe('CapeSwap profile: link preview', () => {
  it('fix round 2: names the tab after the heading, and the link preview "@vaultkid on CapeSwap"', async () => {
    await renderProfile(
      stateFor({ viewer: 'loggedOut', profile: { sales: 42, rating: { average: 4.9, count: 38 } } })
    );
    // react-helmet-async writes the title after the render
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    // (the test setup's site name is MarketplaceX)
    expect(document.title).toBe('@vaultkid | MarketplaceX');
    expect(document.querySelector('meta[property="og:title"]').getAttribute('content')).toBe(
      '@vaultkid on CapeSwap'
    );
  });
});

describe('CapeSwap profile: fields never shown', () => {
  const { isHiddenUserField } = require('./ProfilePage');

  it('hides the badge style, the seller stats and anything about where someone lives', () => {
    [
      'badgeStyle',
      'sellerStatus',
      'successfulSales',
      'qualifyingSales',
      'sellerRating',
      'shipDays',
    ].forEach(key => expect(isHiddenUserField(key)).toBe(true));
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
