/**
 * @jest-environment node
 */

// HeroDrop: the item page must render on the server, where there is no browser window.
// This test renders it the way the server does, with a listing already in the store.

import React from 'react';
import ReactDOMServer from 'react-dom/server';

import { createListing, createReview, createUser } from '../../util/testData';
import {
  TestProvider,
  getHostedConfiguration,
  getRouteConfiguration,
} from '../../util/testHelpers';

import ListingPage from './ListingPageCarousel';

const noop = () => null;

const listingTypes = [
  {
    id: 'sell-new-products',
    label: 'Buy Now',
    transactionProcess: { name: 'default-purchase', alias: 'default-purchase/release-1' },
    unitType: 'item',
  },
];

const categories = [{ id: 'comics', name: 'Comics', subcategories: [] }];

const enumField = (key, label, options, indexForSearch = true) => ({
  key,
  label,
  scope: 'public',
  schemaType: 'enum',
  enumOptions: options.map(([option, optionLabel]) => ({ option, label: optionLabel })),
  filterConfig: { indexForSearch, label },
  showConfig: { label, isDetail: true },
});

const listingFields = [
  enumField('universe', 'Universe', [['marvel', 'Marvel']]),
  enumField('condition', 'Condition', [['graded', 'Graded']]),
  enumField('grade', 'Grade', [['grade-10', '10']]),
];

const getConfig = () => {
  const hostedConfig = getHostedConfiguration();
  return {
    ...hostedConfig,
    listingTypes: { listingTypes },
    listingFields: { listingFields },
    categories: { categories },
    layout: { ...hostedConfig.layout, listingPage: { variantType: 'carousel' } },
  };
};

const id = 'listing1';
const publicData = {
  listingType: 'sell-new-products',
  transactionProcessAlias: 'default-purchase/release-1',
  unitType: 'item',
  categoryLevel1: 'comics',
  universe: 'marvel',
  condition: 'graded',
  grade: 'grade-10',
  shippingEnabled: true,
};
const listing1 = createListing(id, { publicData }, { author: createUser('user-1') });
const review = createReview(
  'review-id',
  { rating: 4, type: 'ofProvider', content: 'It was awesome!' },
  { author: createUser('reviewerA'), listing: listing1 }
);

const getInitialState = reviews => ({
  ListingPage: {
    id: listing1.id,
    showListingError: null,
    reviews,
    fetchReviewsError: null,
    monthlyTimeSlots: {},
    lineItems: null,
    fetchLineItemsInProgress: false,
    fetchLineItemsError: null,
    sendInquiryInProgress: false,
    sendInquiryError: null,
    inquiryModalOpenForListingId: null,
  },
  marketplaceData: { entities: { listing: { listing1 } } },
});

const renderOnServer = reviews => {
  const config = getConfig();
  const routeConfiguration = getRouteConfiguration(config.layout);
  return ReactDOMServer.renderToString(
    <TestProvider
      initialState={getInitialState(reviews)}
      config={config}
      routeConfiguration={routeConfiguration}
    >
      <ListingPage
        params={{ id, slug: 'listing1-title' }}
        scrollingDisabled={false}
        onManageDisableScrolling={noop}
        callSetInitialValues={noop}
        setInitialValues={noop}
        onFetchTransactionLineItems={noop}
        onSendInquiry={noop}
        onInitializeCardPaymentData={noop}
        onFetchTimeSlots={noop}
      />
    </TestProvider>
  );
};

describe('Item page - node environment', () => {
  it('renders on the server without a browser window', () => {
    expect(typeof window).toEqual('undefined');
    const html = renderOnServer([review]);

    // The breadcrumb, the chips and the details come from the listing's Console fields
    expect(html).toContain('aria-label="HeroDrop.browse.breadcrumbLabel"');
    expect(html).toContain('href="/s?pub_categoryLevel1=comics&amp;pub_universe=marvel"');
    expect(html).toContain('HeroDrop.item.buyNowLabel');
    expect(html).toContain('HeroDrop.item.viewShop');
    expect(html).toContain('HeroDrop.item.guarantee');
    expect(html).toContain('HeroDrop.item.chatNote');
    expect(html).toContain('ListingPage.reviewsTitle');

    // No way to message the seller before a purchase
    expect(html).not.toContain('UserCard.contactUser');
    expect(html).not.toContain('ProductOrderForm.finePrintNoStockLinkText');
  });

  it('leaves the reviews section out while the listing has no reviews', () => {
    const html = renderOnServer([]);
    expect(html).toContain('HeroDrop.item.viewShop');
    expect(html).not.toContain('ListingPage.reviewsTitle');
  });
});
