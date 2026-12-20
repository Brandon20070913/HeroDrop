import React from 'react';
import '@testing-library/jest-dom';

import configureStore from '../../store';
import { types as sdkTypes } from '../../util/sdkLoader';
import {
  createUser,
  createCurrentUser,
  createListing,
  createOwnListing,
  createReview,
} from '../../util/testData';
import {
  renderWithProviders as render,
  testingLibrary,
  getRouteConfiguration,
  getHostedConfiguration,
} from '../../util/testHelpers';

import { storableError } from '../../util/errors';

import {
  LISTING_STATE_PENDING_APPROVAL,
  LISTING_STATE_PUBLISHED,
  LISTING_STATE_CLOSED,
} from '../../util/types';

import { addMarketplaceEntities } from '../../ducks/marketplaceData.duck';

import reducer, {
  showListing,
  loadData,
  setInitialValues,
  getShowListingImageParams,
} from './ListingPage.duck';

import ActionBar from './Notifications/ActionBar';

// The item page is a big page. When the computer is busy (the whole test suite runs at once),
// drawing it can take longer than Testing Library's usual 1 second, and a test then failed
// though nothing was wrong. In this file every wait may take up to 10 seconds, and each test up
// to 20. A wait still ends as soon as the page is there, so passing tests are no slower.
testingLibrary.configure({ asyncUtilTimeout: 10000 });
jest.setTimeout(20000);

// The links to the policy pages are switched off for these tests, whichever way the real
// switch stands. ItemParts.policy.test.js has the item page's guarantee line with the link.
jest.mock('../../config/configHeroDropPolicy', () => ({
  __esModule: true,
  default: { linksOn: false, pages: {} },
}));

const { UUID, Money } = sdkTypes;
const { screen, waitFor, within } = testingLibrary;
const noop = () => null;

const logger = actions => () => {
  return next => action => {
    actions.push(action);
    // Call the next dispatch method in the middleware chain.
    return next(action);
  };
};

const listingTypes = [
  {
    id: 'sell-bicycles',
    label: 'Sell bicycles',
    transactionProcess: {
      name: 'default-purchase',
      alias: 'default-purchase/release-1',
    },
    unitType: 'item',
  },
  {
    id: 'rent-bicycles-nightly',
    label: 'Rent bicycles nightly',
    transactionProcess: {
      name: 'default-booking',
      alias: 'default-booking/release-1',
    },
    unitType: 'night',
  },
];

const capitalizeFirstLetter = str => str.charAt(0).toUpperCase() + str.slice(1);
const addSpaces = str => str.split('-').join(' ');
const labelize = str => addSpaces(capitalizeFirstLetter(str));

const generateCategories = optionStrings => {
  return optionStrings.reduce((converted, entry) => {
    const isArray = Array.isArray(entry);
    const option = isArray
      ? { id: entry[0], name: labelize(entry[0]), subcategories: generateCategories(entry[1]) }
      : { id: entry, name: labelize(entry) };
    return [...converted, option];
  }, []);
};
const categories = generateCategories([
  ['dogs', ['labradors', 'poodles']],
  ['cats', ['burmese', 'egyptian-mau']],
  ['fish', [['freshwater', ['grayling', 'arctic-char', 'pike']], 'saltwater']],
  ['birds', ['parrot', 'macaw']],
]);
//console.log(JSON.stringify(categories, null, 2));

const listingFields = [
  {
    key: 'cat',
    label: 'Cat',
    scope: 'public',
    listingTypeConfig: {
      limitToListingTypeIds: true,
      listingTypeIds: ['sell-bicycles'],
    },
    categoryConfig: {
      limitToCategoryIds: true,
      categoryIds: ['cats'],
    },
    schemaType: 'enum',
    enumOptions: [{ option: 'cat_1', label: 'Cat 1' }, { option: 'cat_2', label: 'Cat 2' }],
    filterConfig: {
      showFilter: true,
    },
    showConfig: {
      label: 'Cat',
      isDetail: true,
    },
  },
  {
    key: 'amenities',
    label: 'Amenities',
    scope: 'public',
    listingTypeConfig: {
      limitToListingTypeIds: true,
      listingTypeIds: ['rent-bicycles-daily', 'rent-bicycles-nightly', 'rent-bicycles-hourly'],
    },
    schemaType: 'multi-enum',
    enumOptions: [
      { option: 'feat_1', label: 'Feat 1' },
      { option: 'feat_2', label: 'Feat 2' },
      { option: 'feat_3', label: 'Feat 3' },
    ],
    filterConfig: {
      showFilter: true,
    },
    showConfig: {
      label: 'Amenities',
      searchMode: 'has_all',
      group: 'secondary',
    },
  },
];

const getConfig = variantType => {
  const hostedConfig = getHostedConfiguration();
  return {
    ...hostedConfig,
    listingTypes: {
      listingTypes,
    },
    listingFields: {
      listingFields,
    },
    categories: { categories },
    layout: {
      ...hostedConfig.layout,
      listingPage: { variantType },
    },
  };
};

const id = 'listing1';
const slug = 'listing1-title';
const publicData = {
  listingType: 'sell-bicycles', // Ensure listing field can be tied to listing type
  transactionProcessAlias: 'default-purchase/release-1',
  unitType: 'item',
  categoryLevel1: 'cats', // Ensure listing field can be tied to category
  cat: 'cat_1',
};
const listing1 = createListing(id, { publicData }, { author: createUser('user-1') });
const listing1Own = createOwnListing(id, {}, { author: createCurrentUser('user-1') });
const review = createReview(
  'review-id',
  {
    createdAt: new Date(Date.UTC(2023, 5, 19, 11, 34)),
    rating: 4,
    type: 'ofProvider',
    content: 'It was awesome!',
  },
  { author: createUser('reviewerA'), listing: listing1 }
);

// We'll initialize the store with relevant listing data
const initialState = {
  ListingPage: {
    id: listing1.id,
    showListingError: null,
    reviews: [review],
    fetchReviewsError: null,
    monthlyTimeSlots: {
      // '2022-03': {
      //   timeSlots: [],
      //   fetchTimeSlotsError: null,
      //   fetchTimeSlotsInProgress: null,
      // },
    },
    lineItems: null,
    fetchLineItemsInProgress: false,
    fetchLineItemsError: null,
    sendInquiryInProgress: false,
    sendInquiryError: null,
    inquiryModalOpenForListingId: null,
  },
  marketplaceData: {
    entities: {
      listing: {
        listing1,
      },
      ownListing: {
        listing1: listing1Own,
      },
    },
  },
};

describe('ListingPage variants', () => {
  const commonProps = {
    params: { id, slug },
    scrollingDisabled: false,
    onManageDisableScrolling: noop,
    callSetInitialValues: noop,
    setInitialValues: noop,
    onFetchTransactionLineItems: noop,
    onSendInquiry: noop,
    onInitializeCardPaymentData: noop,
    onFetchTimeSlots: noop,
  };

  it('has hero section in coverPhoto mode', async () => {
    // Select correct SearchPage variant according to route configuration
    const config = getConfig('coverPhoto');
    const routeConfiguration = getRouteConfiguration(config.layout);
    const props = { ...commonProps };
    const listingRouteConfig = routeConfiguration.find(conf => conf.name === 'ListingPage');
    const ListingPage = listingRouteConfig.component;

    const { getByPlaceholderText, getByRole, queryAllByRole, getByText } = render(
      <ListingPage {...props} />,
      {
        initialState,
        config,
        routeConfiguration,
      }
    );

    await waitFor(() => {
      // Has main search in Topbar and it's a location search.
      expect(getByPlaceholderText('TopbarSearchForm.placeholder')).toBeInTheDocument();
      expect(screen.getByTestId('location-search')).toBeInTheDocument();

      // Has hero (coverPhoto) section
      expect(screen.getByTestId('hero')).toBeInTheDocument();
      expect(screen.queryByTestId('carousel')).not.toBeInTheDocument();

      // Has order title (rendered for )
      const orderTitle = queryAllByRole('heading', { name: 'ListingPage.orderTitle' });
      expect(orderTitle).toHaveLength(3);

      // Has details section title and selected category info
      expect(getByRole('heading', { name: 'ListingPage.detailsTitle' })).toBeInTheDocument();
      expect(getByText('Cat')).toBeInTheDocument();
      expect(getByText('Cat 1')).toBeInTheDocument();

      // Has details location title
      expect(getByRole('heading', { name: 'ListingPage.locationTitle' })).toBeInTheDocument();

      // Has details reviews title
      const reviewsTitle = getByRole('heading', { name: 'ListingPage.reviewsTitle' });
      expect(reviewsTitle).toBeInTheDocument();
      const sectionReviews = within(reviewsTitle.parentNode.parentNode);
      expect(sectionReviews.getByText('It was awesome!')).toBeInTheDocument();
      expect(sectionReviews.getByText('reviewerA display name')).toBeInTheDocument();
      expect(sectionReviews.getByText('June 2023')).toBeInTheDocument();
      // Trust rebuild 3-2: 4 stars reads as "Matched the listing"
      expect(sectionReviews.getByText('HeroDrop.reviewAnswer.matched')).toBeInTheDocument();

      // Has details provider/author title
      expect(getByRole('heading', { name: 'ListingPage.aboutProviderTitle' })).toBeInTheDocument();
      // Has link to provider's profile
      expect(getByRole('link', { name: 'UserCard.viewProfileLink' })).toBeInTheDocument();
      // HeroDrop: no page shows a way to message a seller before a purchase
      expect(
        screen.queryByRole('button', { name: 'UserCard.contactUser' })
      ).not.toBeInTheDocument();
    });
  });

  it('has carousel on carousel mode', async () => {
    // Select correct SearchPage variant according to route configuration
    const config = getConfig('carousel');
    const routeConfiguration = getRouteConfiguration(config.layout);
    const props = { ...commonProps };
    const listingRouteConfig = routeConfiguration.find(conf => conf.name === 'ListingPage');
    const ListingPage = listingRouteConfig.component;

    const { getByPlaceholderText, getByRole, queryAllByRole, getByText } = render(
      <ListingPage {...props} />,
      {
        initialState,
        config,
        routeConfiguration,
      }
    );
    await waitFor(() => {
      // Has main search in Topbar and it's a location search.
      expect(getByPlaceholderText('TopbarSearchForm.placeholder')).toBeInTheDocument();
      expect(screen.getByTestId('location-search')).toBeInTheDocument();

      // Does not have hero (coverPhoto) section on carousel mode
      expect(screen.getByTestId('carousel')).toBeInTheDocument();
      expect(screen.queryByTestId('hero')).not.toBeInTheDocument();

      // HeroDrop: the page's own title, and the title of the phone's order modal
      const orderTitle = queryAllByRole('heading', { name: 'ListingPage.orderTitle' });
      expect(orderTitle).toHaveLength(2);
      expect(queryAllByRole('heading', { name: 'ListingPage.orderTitle', level: 1 })).toHaveLength(
        2
      );

      // Has details section title and selected category info
      expect(getByRole('heading', { name: 'ListingPage.detailsTitle' })).toBeInTheDocument();
      expect(getByText('Cat')).toBeInTheDocument();
      expect(getByText('Cat 1')).toBeInTheDocument();

      // Has details location title
      expect(getByRole('heading', { name: 'ListingPage.locationTitle' })).toBeInTheDocument();

      // Has details reviews title
      const reviewsTitle = getByRole('heading', { name: 'ListingPage.reviewsTitle' });
      expect(reviewsTitle).toBeInTheDocument();
      const sectionReviews = within(reviewsTitle.parentNode.parentNode);
      expect(sectionReviews.getByText('It was awesome!')).toBeInTheDocument();
      expect(sectionReviews.getByText('reviewerA display name')).toBeInTheDocument();
      expect(sectionReviews.getByText('June 2023')).toBeInTheDocument();
      // Trust rebuild 3-2: 4 stars reads as "Matched the listing"
      expect(sectionReviews.getByText('HeroDrop.reviewAnswer.matched')).toBeInTheDocument();

      // HeroDrop: the seller card links to the seller's profile page ("View shop")
      const viewShop = getByRole('link', { name: 'HeroDrop.item.viewShop' });
      expect(viewShop).toBeInTheDocument();
      expect(viewShop.getAttribute('href')).toMatch(/^\/u\//);
      // The template's "About the seller" section is not part of the HeroDrop item page
      expect(
        screen.queryByRole('heading', { name: 'ListingPage.aboutProviderTitle' })
      ).not.toBeInTheDocument();
      // HeroDrop: no page shows a way to message a seller before a purchase
      expect(
        screen.queryByRole('button', { name: 'UserCard.contactUser' })
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText('ProductOrderForm.finePrintNoStockLinkText')
      ).not.toBeInTheDocument();

      // HeroDrop: breadcrumb, price label, notes and the two info tiles
      const breadcrumb = getByRole('navigation', { name: 'HeroDrop.browse.breadcrumbLabel' });
      expect(
        within(breadcrumb).getByRole('link', { name: 'HeroDrop.browse.home' })
      ).toBeInTheDocument();
      expect(getByText('HeroDrop.item.buyerNote')).toBeInTheDocument();
      expect(getByRole('link', { name: 'HeroDrop.item.buyerNoteLink' })).toBeInTheDocument();
      expect(getByText('HeroDrop.item.guarantee')).toBeInTheDocument();
      expect(getByText('HeroDrop.item.chatNote')).toBeInTheDocument();
    });

    // CapeSwap trust rebuild (1-1): photos, then the buy column (title, price), then the
    // description, then the seller. On a phone the page reads in this order.
    const before = (a, b) =>
      // eslint-disable-next-line no-bitwise
      !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const photos = screen.getByTestId('carousel');
    // The page's own title (the other one is in the phone's order modal)
    const title = screen
      .getAllByRole('heading', { name: 'ListingPage.orderTitle', level: 1 })
      .find(h => h.className === 'title');
    const description = getByRole('heading', { name: 'ListingPage.detailsTitle' });
    const seller = getByRole('link', { name: 'HeroDrop.item.viewShop' });
    const reviews = getByRole('heading', { name: 'ListingPage.reviewsTitle' });
    expect(before(photos, title)).toBe(true);
    expect(before(title, description)).toBe(true);
    expect(before(description, seller)).toBe(true);
    expect(before(seller, reviews)).toBe(true);
  });
});

describe('CapeSwap: a collection item has no listing page', () => {
  it.each(['carousel', 'coverPhoto'])(
    'sends the %s page to the owner’s Collection tab, with no way to buy',
    async layout => {
      const config = getConfig(layout);
      const routeConfiguration = getRouteConfiguration(config.layout);
      const ListingPage = routeConfiguration.find(conf => conf.name === 'ListingPage').component;
      const item = createListing(
        id,
        { price: null, publicData: { listingType: 'capeswap-collection' } },
        { author: createUser('owner-1') }
      );
      const state = {
        ...initialState,
        marketplaceData: { entities: { listing: { [id]: item } } },
      };

      const { Route } = require('react-router-dom');
      render(
        <>
          <ListingPage
            params={{ id, slug }}
            scrollingDisabled={false}
            onManageDisableScrolling={noop}
            callSetInitialValues={noop}
            setInitialValues={noop}
            onFetchTransactionLineItems={noop}
            onSendInquiry={noop}
            onInitializeCardPaymentData={noop}
            onFetchTimeSlots={noop}
          />
          <Route
            path="*"
            render={({ location }) => (
              <span data-testid="where">{`${location.pathname}${location.search}`}</span>
            )}
          />
        </>,
        { initialState: state, config, routeConfiguration }
      );

      await waitFor(() => {
        expect(screen.getByTestId('where')).toHaveTextContent('/u/owner-1?tab=collection');
      });
      expect(screen.queryByRole('button', { name: /buy|cart|order/i })).toBeNull();
    }
  );
});

// CapeSwap Price Check (Build 5, PRICE_CHECK). The sales here are made up for the test only.
describe('CapeSwap Price Check: the buy box on the item page', () => {
  const PRICE_CHECK_ANSWER = {
    ok: true,
    available: true,
    matched: true,
    canMatch: true,
    graded: false,
    days: 365,
    compare: {
      count: 4,
      middle: 5000,
      low: 4000,
      high: 6500,
      from: '2026-06-02',
      to: '2026-12-01',
    },
    lastSold: [{ soldOn: '2026-12-01', amount: 5500, facts: { condition: 'very-good' } }],
    suggested: null,
    active: null,
    retail: null,
    history: [],
    hearts: null,
  };
  const renderItemPage = switches => {
    const config = getConfig('carousel');
    const routeConfiguration = getRouteConfiguration(config.layout);
    const ListingPage = routeConfiguration.find(conf => conf.name === 'ListingPage').component;
    return render(
      <ListingPage
        params={{ id, slug }}
        scrollingDisabled={false}
        onManageDisableScrolling={noop}
        callSetInitialValues={noop}
        setInitialValues={noop}
        onFetchTransactionLineItems={noop}
        onSendInquiry={noop}
        onInitializeCardPaymentData={noop}
        onFetchTimeSlots={noop}
      />,
      {
        initialState: { ...initialState, capeswapBuying: { switches } },
        config,
        routeConfiguration,
      }
    );
  };
  const before = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  const realFetch = window.fetch;

  beforeEach(() => {
    require('../../util/capeswapPriceCheck').clearPriceCheckForTests();
    window.fetch = jest.fn(url =>
      `${url}`.includes('/api/capeswap/price-check?')
        ? Promise.resolve({ ok: true, json: () => Promise.resolve(PRICE_CHECK_ANSWER) })
        : Promise.resolve({ ok: false, json: () => Promise.resolve(null) })
    );
  });
  afterEach(() => {
    window.fetch = realFetch;
  });

  it('switch off: no Price Check, no buy box, and the server is not asked', async () => {
    const { container } = renderItemPage({ buyerPriceCheck: false });
    await waitFor(() => {
      expect(screen.getByTestId('carousel')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('capeswap-price-check-summary')).not.toBeInTheDocument();
    expect(screen.queryByTestId('capeswap-price-check')).not.toBeInTheDocument();
    expect(container.querySelector('.buyBox')).toBeNull();
    expect(container.querySelector('.factsArea')).toBeNull();
    expect(container.querySelector('.infoColumn')).not.toBeNull();
    const asked = window.fetch.mock.calls.map(call => `${call[0]}`);
    expect(asked.filter(url => url.includes('price-check'))).toHaveLength(0);
  });

  it('switch on: the label sits between the price and the order form, the rest under them', async () => {
    const { container } = renderItemPage({ buyerPriceCheck: true });
    const summary = await screen.findByTestId('capeswap-price-check-summary');
    await waitFor(() => {
      // These tests draw text keys, not sentences: any of the three labels
      expect(summary).toHaveTextContent(/HeroDrop\.priceCheck\.label\./);
    });
    const buyBox = container.querySelector('.buyBox');
    const facts = container.querySelector('.factsArea');
    expect(buyBox).not.toBeNull();
    expect(facts).not.toBeNull();
    // One page title in the box, then the price, then the label, then the order form
    const title = within(buyBox).getAllByRole('heading', { level: 1 })[0];
    const price = buyBox.querySelector('.priceBlock');
    const order = buyBox.querySelector('.orderPanel');
    expect(price).not.toBeNull();
    expect(order).not.toBeNull();
    expect(before(title, price)).toBe(true);
    expect(before(price, summary)).toBe(true);
    expect(before(summary, order)).toBe(true);
    // The rest of Price Check is in the box too, under the order form
    const details = await screen.findByTestId('capeswap-price-check');
    expect(buyBox.contains(details)).toBe(true);
    expect(before(order, details)).toBe(true);
    // The facts area follows the buy box, and the older sales line is not on the page twice
    expect(before(buyBox, facts)).toBe(true);
    expect(screen.queryByTestId('capeswap-recent-sales-line')).not.toBeInTheDocument();
    expect(screen.queryByTestId('capeswap-recent-sales')).not.toBeInTheDocument();
    // Asked once, for this listing
    const asked = window.fetch.mock.calls.map(call => `${call[0]}`);
    expect(asked.filter(url => url.includes('/api/capeswap/price-check?'))).toHaveLength(1);
  });
});

describe('Duck', () => {
  const listingFields = [];
  const config = {
    layout: {
      listingImage: {
        aspectWidth: 400,
        aspectHeight: 400,
        variantPrefix: 'listing-card',
      },
    },
    listing: {
      listingFields,
    },
    accessControl: { marketplace: { private: true } },
  };

  describe('reducer', () => {
    it('should have correct initial state', () => {
      const state = reducer(undefined, { type: '@@INIT' });
      expect(state).toEqual({
        id: null,
        showListingError: null,
        reviews: [],
        fetchReviewsError: null,
        monthlyTimeSlots: {},
        timeSlotsForDate: {},
        lineItems: null,
        fetchLineItemsInProgress: false,
        fetchLineItemsError: null,
        sendInquiryInProgress: false,
        sendInquiryError: null,
        inquiryModalOpenForListingId: null,
      });
    });

    it('should handle setInitialValues action', () => {
      // First set up a state with some data
      let state = reducer(undefined, { type: '@@INIT' });
      state = reducer(state, {
        type: 'ListingPage/showListing/rejected',
        payload: new Error('Test error'),
      });
      state = reducer(state, {
        type: 'ListingPage/fetchReviews/rejected',
        payload: new Error('Reviews error'),
      });
      state = reducer(state, {
        type: 'ListingPage/fetchTimeSlots/rejected',
        payload: new Error('TimeSlots error'),
        meta: {
          arg: {
            useFetchTimeSlotsForDate: false,
            start: new Date('2023-01-01'),
            timeZone: 'UTC',
          },
        },
      });
      state = reducer(state, {
        type: 'ListingPage/fetchTransactionLineItems/fulfilled',
        payload: { test: 'lineItems' },
      });

      // Now test setInitialValues - it should reset to initial state and apply payload
      state = reducer(
        state,
        setInitialValues({
          inquiryModalOpenForListingId: 'test-id',
        })
      );

      // Should reset all errors and clear lineItems
      expect(state.showListingError).toBeNull();
      expect(state.fetchReviewsError).toBeNull();
      expect(state.fetchLineItemsError).toBeNull();
      expect(state.sendInquiryError).toBeNull();
      expect(state.lineItems).toBeNull();
      expect(state.monthlyTimeSlots).toEqual({});
      expect(state.timeSlotsForDate).toEqual({});

      // Should apply the payload
      expect(state.inquiryModalOpenForListingId).toBe('test-id');
    });

    it('should handle showListingThunk.pending', () => {
      const initialState = reducer(undefined, { type: '@@INIT' });
      const state = reducer(initialState, {
        type: 'ListingPage/showListing/pending',
        meta: { arg: { listingId: 'test-listing-id' } },
      });

      expect(state.id).toBe('test-listing-id');
      expect(state.showListingError).toBeNull();
    });

    it('should handle showListingThunk.rejected', () => {
      const initialState = reducer(undefined, { type: '@@INIT' });
      const error = new Error('Test error');
      const state = reducer(initialState, {
        type: 'ListingPage/showListing/rejected',
        payload: error,
      });

      expect(state.showListingError).toBe(error);
    });

    it('should handle fetchReviewsThunk.pending', () => {
      const initialState = reducer(undefined, { type: '@@INIT' });
      const state = reducer(initialState, {
        type: 'ListingPage/fetchReviews/pending',
      });

      expect(state.fetchReviewsError).toBeNull();
    });

    it('should handle fetchReviewsThunk.fulfilled', () => {
      const initialState = reducer(undefined, { type: '@@INIT' });
      const reviews = [{ id: 'review1' }, { id: 'review2' }];
      const state = reducer(initialState, {
        type: 'ListingPage/fetchReviews/fulfilled',
        payload: reviews,
      });

      expect(state.reviews).toEqual(reviews);
    });

    it('should handle fetchReviewsThunk.rejected', () => {
      const initialState = reducer(undefined, { type: '@@INIT' });
      const error = new Error('Reviews error');
      const state = reducer(initialState, {
        type: 'ListingPage/fetchReviews/rejected',
        payload: error,
      });

      expect(state.fetchReviewsError).toBe(error);
    });
  });

  describe('getShowListingImageParams', () => {
    const listingImageConfig = { variantPrefix: 'listing-card', aspectRatio: 1 };

    it('returns a lean SSR set: two images, LCP/social/schema + base thumb crop', () => {
      const params = getShowListingImageParams(listingImageConfig, false);

      expect(params['limit.images']).toBe(2);
      expect(params['fields.image']).toEqual([
        'variants.scaled-small',
        'variants.scaled-medium',
        'variants.scaled-large',
        'variants.scaled-xlarge',
        'variants.listing-card',
        'variants.listing-card-2x',
        'variants.facebook',
        'variants.twitter',
        'variants.square-small',
        'variants.square-small2x',
      ]);
      expect(params['imageVariant.listing-card']).toBe('w:400;h:400;fit:crop');
      expect(params['imageVariant.listing-card-2x']).toBe('w:800;h:800;fit:crop');
      expect(params).not.toHaveProperty('imageVariant.listing-card-4x');
      expect(params).not.toHaveProperty('imageVariant.listing-card-6x');
      expect(params['fields.image']).not.toContain('variants.listing-card-4x');
      expect(params['fields.image']).not.toContain('variants.listing-card-6x');
    });

    it('returns the full browser set without oversized thumb crops', () => {
      const params = getShowListingImageParams(listingImageConfig, true);

      expect(params).not.toHaveProperty('limit.images');
      expect(params['fields.image']).toEqual([
        'variants.scaled-small',
        'variants.scaled-medium',
        'variants.scaled-large',
        'variants.scaled-xlarge',
        'variants.listing-card',
        'variants.listing-card-2x',
        'variants.facebook',
        'variants.twitter',
        'variants.square-small',
        'variants.square-small2x',
      ]);
      expect(params['imageVariant.listing-card']).toBe('w:400;h:400;fit:crop');
      expect(params['imageVariant.listing-card-2x']).toBe('w:800;h:800;fit:crop');
      expect(params).not.toHaveProperty('imageVariant.listing-card-4x');
      expect(params).not.toHaveProperty('imageVariant.listing-card-6x');
    });
  });

  describe('showListing thunk', () => {
    it('should dispatch success and fetch current user', () => {
      const id = new UUID('00000000-0000-0000-0000-000000000000');
      const response = { data: { data: listing1, include: [] } };
      const sdk = {
        listings: { show: jest.fn(() => Promise.resolve(response)) },
        currentUser: { show: jest.fn(() => Promise.resolve({})) },
        authInfo: jest.fn(() => Promise.resolve({})),
      };
      let actions = [];
      const store = configureStore({
        initialState: { ListingPage: reducer(undefined, { type: '@@INIT' }) },
        sdk,
        extraMiddlewares: [logger(actions)],
      });
      const dispatch = store.dispatch;
      const getState = store.getState;

      return showListing(id, config)(dispatch, getState, sdk).then(data => {
        // Jest runs in jsdom (browser), so showListing uses the full image set.
        expect(sdk.listings.show.mock.calls).toEqual([
          [
            expect.objectContaining({
              id,
              'imageVariant.listing-card': 'w:400;h:400;fit:crop',
              'imageVariant.listing-card-2x': 'w:800;h:800;fit:crop',
              include: ['author', 'author.profileImage', 'images', 'currentStock'],
            }),
          ],
        ]);
        expect(sdk.listings.show.mock.calls[0][0]).not.toHaveProperty(
          'imageVariant.listing-card-4x'
        );
        expect(sdk.listings.show.mock.calls[0][0]).not.toHaveProperty(
          'imageVariant.listing-card-6x'
        );
        expect(sdk.listings.show.mock.calls[0][0]).not.toHaveProperty('limit.images');

        const relevantActions = actions.filter(
          action => !action.type.startsWith('user/fetchCurrentUser/')
        );

        // Check that the expected action types are present
        expect(relevantActions[0].type).toBe('ListingPage/showListing/pending');
        expect(relevantActions[0].meta.arg).toEqual({ listingId: id, config, isOwn: false });

        expect(relevantActions[1].type).toBe('marketplaceData/addEntities');
        expect(relevantActions[2].type).toBe('ListingPage/showListing/fulfilled');
        expect(relevantActions[2].payload).toEqual(response);

        // fetchCurrentUser may complete after the main thunk resolves
        const fetchCurrentUserFulfilled = actions.find(
          action => action.type === 'user/fetchCurrentUser/fulfilled'
        );
        expect(fetchCurrentUserFulfilled).toBeDefined();
      });
    });

    it('should dispatch error', () => {
      const id = new UUID('00000000-0000-0000-0000-000000000000');
      const error = new Error('fail');
      const sdk = {
        listings: { show: jest.fn(() => Promise.reject(error)) },
        currentUser: { show: jest.fn(() => Promise.resolve({})) },
        authInfo: jest.fn(() => Promise.resolve({})),
      };
      let actions = [];
      const store = configureStore({
        initialState: { ListingPage: reducer(undefined, { type: '@@INIT' }) },
        sdk,
        extraMiddlewares: [logger(actions)],
      });
      const dispatch = store.dispatch;
      const getState = store.getState;

      return showListing(id, config)(dispatch, getState, sdk).catch(() => {
        expect(sdk.listings.show.mock.calls).toEqual([
          [
            expect.objectContaining({
              id,
              'imageVariant.listing-card': 'w:400;h:400;fit:crop',
              'imageVariant.listing-card-2x': 'w:800;h:800;fit:crop',
              include: ['author', 'author.profileImage', 'images', 'currentStock'],
            }),
          ],
        ]);

        const relevantActions = actions.filter(
          action => !action.type.startsWith('user/fetchCurrentUser/')
        );

        expect(relevantActions[0].type).toBe('ListingPage/showListing/pending');
        expect(relevantActions[0].meta.arg).toEqual({ listingId: id, config, isOwn: false });

        expect(relevantActions[1].type).toBe('ListingPage/showListing/rejected');
        expect(relevantActions[1].payload).toEqual(storableError(error));
      });
    });
  });

  // Shared parameters for viewing rights loadData tests
  const fakeResponse = resource => ({ data: { data: resource, include: [] } });
  const sdkFn = response => jest.fn(() => Promise.resolve(response));

  const sanitizeConfig = { listingFields };

  it("loadData() for currentUser with full viewing rights loads someone else's listing", () => {
    const currentUser = createCurrentUser('currentUser');
    const testInitialState = {
      ...initialState,
      user: { currentUser },
      auth: { isAuthenticated: true },
    };

    // For users with full viewing rights, ListingPage.showListing
    // uses listings.show endpoint
    const sdk = {
      listings: { show: sdkFn(fakeResponse(listing1)) },
      currentUser: { show: sdkFn(fakeResponse(currentUser)) },
      authInfo: sdkFn({}),
      reviews: { query: sdkFn(fakeResponse(review)) },
    };

    let actions = [];
    const store = configureStore({
      initialState: testInitialState,
      sdk,
      extraMiddlewares: [logger(actions)],
    });
    const dispatch = store.dispatch;
    const getState = store.getState;

    // Tests the actions that get dispatched to the Redux store when ListingPage.duck.js
    // loadData() function is called. If you make customizations to the loadData() logic,
    // update the dispatched actions list in this test accordingly!
    return loadData({ id }, null, config)(dispatch, getState, sdk).then(data => {
      const relevantActions = actions.filter(
        action => !action.type.startsWith('user/fetchCurrentUser/')
      );
      expect(relevantActions[0]).toEqual(
        setInitialValues({ inquiryModalOpenForListingId: null, lineItems: null })
      );
      expect(relevantActions[1].type).toBe('ListingPage/showListing/pending');
      expect(relevantActions[2].type).toBe('ListingPage/fetchReviews/pending');
      expect(relevantActions[3]).toEqual(
        addMarketplaceEntities(fakeResponse(listing1), sanitizeConfig)
      );
      expect(relevantActions[4].type).toBe('auth/authInfo/pending');
      expect(relevantActions[5].type).toBe('ListingPage/showListing/fulfilled');
      expect(relevantActions[6].type).toBe('ListingPage/fetchReviews/fulfilled');
      expect(relevantActions[7].type).toBe('auth/authInfo/fulfilled');
    });
  });

  it("loadData() for currentUser with no viewing rights does not load someone else's listing", () => {
    const currentUser = createCurrentUser('currentUser');
    currentUser.effectivePermissionSet.attributes.read = 'permission/deny';
    const testInitialState = {
      ...initialState,
      user: { currentUser },
      auth: { isAuthenticated: true },
    };

    const error = new Error('Request failed with status code 403');
    error.status = 403;
    error.apiErrors = [
      {
        id: new UUID('asdf'),
        status: 403,
        code: 'user-pending-approval',
        title: 'User pending approval',
      },
    ];

    // For viewing rights restricted users, ListingPage.showListing
    // uses ownListings.show endpoint, which throws 403 when accessing
    // a listing that is not the current user's own
    const sdk = {
      ownListings: { show: jest.fn(() => Promise.reject(error)) },
      listings: { show: jest.fn(() => Promise.reject(error)) },
      currentUser: { show: sdkFn(fakeResponse(currentUser)) },
      reviews: { query: jest.fn(() => Promise.reject(error)) },
      authInfo: sdkFn({}),
    };

    let actions = [];
    const store = configureStore({
      initialState: testInitialState,
      sdk,
      extraMiddlewares: [logger(actions)],
    });
    const dispatch = store.dispatch;
    const getState = store.getState;

    // Tests the actions that get dispatched to the Redux store when ListingPage.duck.js
    // loadData() function is called. If you make customizations to the loadData() logic,
    // update the dispatched actions list in this test accordingly!
    return loadData({ id }, null, config)(dispatch, getState, sdk).catch(e => {
      // Note: catch for loadData is on Routes.js component in practice.
      const relevantActions = actions.filter(
        action => !action.type.startsWith('user/fetchCurrentUser/')
      );
      expect(relevantActions[0]).toEqual(
        setInitialValues({ inquiryModalOpenForListingId: null, lineItems: null })
      );
      expect(relevantActions[2].type).toBe('auth/authInfo/pending');
      expect(relevantActions[3].type).toBe('ListingPage/showListing/rejected');
      expect(relevantActions[4].type).toBe('auth/authInfo/fulfilled');
    });
  });

  it("loadData() for currentUser with no viewing rights loads the user's own listing", () => {
    const currentUser = createCurrentUser('currentUser');
    currentUser.effectivePermissionSet.attributes.read = 'permission/deny';
    const testInitialState = {
      ...initialState,
      user: { currentUser },
      auth: { isAuthenticated: true },
    };
    const error = new Error('Request failed with status code 403');

    // For viewing rights restricted users, ListingPage.showListing
    // users ownListings.show endpoint, which fetches the user's
    // own listings successfully.
    const sdk = {
      ownListings: { show: sdkFn(fakeResponse(listing1Own)) },
      listings: { show: jest.fn(() => Promise.reject(error)) },
      currentUser: { show: sdkFn(fakeResponse(currentUser)) },
      authInfo: sdkFn({}),
    };

    let actions = [];
    const store = configureStore({
      initialState: testInitialState,
      sdk,
      extraMiddlewares: [logger(actions)],
    });
    const dispatch = store.dispatch;
    const getState = store.getState;

    // Tests the actions that get dispatched to the Redux store when ListingPage.duck.js
    // loadData() function is called. If you make customizations to the loadData() logic,
    // update the dispatched actions list in this test accordingly!
    return loadData({ id }, null, config)(dispatch, getState, sdk).then(data => {
      const relevantActions = actions.filter(
        action => !action.type.startsWith('user/fetchCurrentUser/')
      );
      expect(relevantActions[0]).toEqual(
        setInitialValues({ inquiryModalOpenForListingId: null, lineItems: null })
      );
      expect(relevantActions[1].type).toBe('ListingPage/showListing/pending');
      expect(relevantActions[2]).toEqual(
        addMarketplaceEntities(fakeResponse(listing1Own), sanitizeConfig)
      );
      expect(relevantActions[3].type).toBe('auth/authInfo/pending');
      expect(relevantActions[4].type).toBe('ListingPage/showListing/fulfilled');
      expect(relevantActions[5].type).toBe('auth/authInfo/fulfilled');
    });
  });
});

describe('ActionBar', () => {
  it('shows users own listing status', () => {
    const listing = createListing('listing-published', {
      state: LISTING_STATE_PUBLISHED,
    });
    render(
      <ActionBar
        isOwnListing
        listing={listing}
        editParams={{ id: 'id1', slug: 'asdf', type: 'edit', tab: 'details' }}
      />
    );

    expect(screen.getByText('ListingPage.ownListing')).toBeInTheDocument();
    expect(screen.getByText('ListingPage.editListing')).toBeInTheDocument();
  });

  it('shows users own pending listing status', () => {
    const listing = createListing('listing-published', {
      state: LISTING_STATE_PENDING_APPROVAL,
    });
    render(
      <ActionBar
        isOwnListing
        listing={listing}
        editParams={{ id: 'id1', slug: 'asdf', type: 'edit', tab: 'details' }}
      />
    );
    expect(screen.getByText('ListingPage.ownListingPendingApproval')).toBeInTheDocument();
    expect(screen.getByText('ListingPage.editListing')).toBeInTheDocument();
  });

  it('shows users own closed listing status', () => {
    const listing = createListing('listing-closed', {
      state: LISTING_STATE_CLOSED,
    });
    render(
      <ActionBar
        isOwnListing
        listing={listing}
        editParams={{ id: 'id1', slug: 'asdf', type: 'edit', tab: 'details' }}
      />
    );
    expect(screen.getByText('ListingPage.ownClosedListing')).toBeInTheDocument();
    expect(screen.getByText('ListingPage.editListing')).toBeInTheDocument();
  });

  it('shows closed listing status', () => {
    const listing = createListing('listing-closed', {
      state: LISTING_STATE_CLOSED,
    });
    render(
      <ActionBar
        isOwnListing={false}
        listing={listing}
        editParams={{ id: 'id1', slug: 'asdf', type: 'edit', tab: 'details' }}
      />
    );
    expect(screen.getByText('ListingPage.closedListing')).toBeInTheDocument();
  });

  it("is missing if listing is published but not user's own", () => {
    const listing = createListing('listing-published', {
      state: LISTING_STATE_PUBLISHED,
    });
    const actionBar = render(
      <ActionBar
        isOwnListing={false}
        listing={listing}
        editParams={{ id: 'id1', slug: 'asdf', type: 'edit', tab: 'details' }}
      />
    );
    expect(actionBar.asFragment().firstChild).toBeNull();
  });
});
