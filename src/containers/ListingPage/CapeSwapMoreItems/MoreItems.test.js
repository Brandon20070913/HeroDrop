import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { createListing, createStock, createUser } from '../../../util/testData';
import { COLLECTION_LISTING_TYPE } from '../../../util/capeswapCollection';
import { types as sdkTypes } from '../../../util/sdkLoader';
import messages from '../../../translations/en.json';
import MoreItems from './MoreItems';
import { loadMoreItems, pickMoreItems } from './moreItemsData';

// The tests' store has no connection to Sharetribe: the rows get this one
let mockSdk = null;
jest.mock('./moreItemsData', () => {
  const actual = jest.requireActual('./moreItemsData');
  return {
    ...actual,
    loadMoreItems: params => (dispatch, getState, sdk) =>
      actual.loadMoreItems(params)(dispatch, getState, sdk || mockSdk),
  };
});

const { screen, waitFor, within } = testingLibrary;
const { UUID } = sdkTypes;

const listingOf = (id, publicData = {}, { sellerId = 'seller-1', ...attributes } = {}) => ({
  ...createListing(
    id,
    {
      title: `Item ${id}`,
      state: 'published',
      publicData: { categoryLevel1: 'lego-sets', universe: 'marvel', ...publicData },
      ...attributes,
    },
    { author: createUser(sellerId) }
  ),
  currentStock: createStock(`stock-${id}`, { quantity: 1 }),
});
const many = (prefix, count, ...rest) =>
  Array.from({ length: count }, (_, i) => listingOf(`${prefix}${i + 1}`, ...rest));
const idsOf = listings => listings.map(l => l.id.uuid);

const config = { layout: { listingImage: {} }, listing: { listingTypes: [], listingFields: [] } };

describe('pickMoreItems', () => {
  const listing = listingOf('this');
  const others = { sellerId: 'seller-2' };

  it('shows up to 8 of the seller’s listings, never the listing itself', () => {
    const { sellerItems } = pickMoreItems({ listing, ofSeller: [listing, ...many('a', 12)] });
    expect(idsOf(sellerItems)).toEqual(['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8']);
  });

  it('shows similar items only with 3 that are not in the first row', () => {
    const ofSeller = many('a', 2);
    const two = [...ofSeller, ...many('b', 2, {}, others)];
    expect(pickMoreItems({ listing, ofSeller, similar: two }).similarItems).toEqual([]);
    const three = [...ofSeller, ...many('b', 3, {}, others)];
    expect(idsOf(pickMoreItems({ listing, ofSeller, similar: three }).similarItems)).toEqual([
      'b1',
      'b2',
      'b3',
    ]);
  });

  it('leaves out closed items, blocked sellers, and mature items in Family Mode', () => {
    const ofSeller = [
      listingOf('closed', {}, { state: 'closed' }),
      listingOf('mature', { mature: true }),
      listingOf('blocked', {}, { sellerId: 'blocked-seller' }),
      listingOf('collected', { listingType: COLLECTION_LISTING_TYPE }),
      listingOf('fine'),
    ];
    const isBlocked = id => id === 'blocked-seller';
    const shown = familyMode =>
      idsOf(pickMoreItems({ listing, ofSeller, isBlocked, familyMode }).sellerItems);
    expect(shown(true)).toEqual(['fine']);
    expect(shown(false)).toContain('mature');
    expect(shown(false)).not.toContain('closed');
    expect(shown(false)).not.toContain('blocked');
  });
});

describe('loadMoreItems', () => {
  const answer = listings => ({ data: { data: listings, included: [], meta: {} } });
  const listing = listingOf('this');

  it('puts the same category first, then the same universe, each listing once', async () => {
    const lego = listingOf('lego-dc', { universe: 'dc' });
    const legoMarvel = listingOf('lego-marvel');
    const marvelComic = listingOf('marvel-comic', { categoryLevel1: 'comics' });
    const query = jest.fn(params =>
      Promise.resolve(
        answer(
          params.author_id
            ? [listing, legoMarvel]
            : params.pub_categoryLevel1
            ? [listing, lego, legoMarvel]
            : [marvelComic, legoMarvel]
        )
      )
    );
    const dispatch = jest.fn();
    const result = await loadMoreItems({ listing, config, withSimilar: true })(dispatch, null, {
      listings: { query },
    });
    expect(result.sellerIds.map(id => id.uuid)).toEqual(['lego-marvel']);
    expect(result.similarIds.map(id => id.uuid)).toEqual([
      'lego-marvel',
      'lego-dc',
      'marvel-comic',
    ]);
    // Only items that can be bought are asked for
    query.mock.calls.forEach(([params]) => expect(params.minStock).toBe(1));
    // The page's own listing is never overwritten by these smaller copies
    dispatch.mock.calls.forEach(([action]) =>
      expect(JSON.stringify(action)).not.toContain('"Item this"')
    );
  });

  it('answers with nothing when the searches fail', async () => {
    const sdk = { listings: { query: () => Promise.reject(new Error('down')) } };
    const result = await loadMoreItems({ listing, config, withSimilar: true })(
      jest.fn(),
      null,
      sdk
    );
    expect(result).toEqual({ sellerIds: [], similarIds: [] });
  });
});

describe('MoreItems', () => {
  const listing = listingOf('this');
  // One card's data in the form Sharetribe sends it
  const asSent = l => ({
    id: new UUID(l.id.uuid),
    type: 'listing',
    attributes: l.attributes,
    relationships: { author: { data: { id: l.author.id, type: 'user' } } },
  });
  const sdkWith = ofSeller => ({
    listings: {
      query: jest.fn(params =>
        Promise.resolve({
          data: {
            data: params.author_id ? ofSeller.map(asSent) : [],
            included: [listing.author],
            meta: {},
          },
        })
      ),
    },
  });

  it('draws the seller’s row with a link to the shop, and no empty row', async () => {
    mockSdk = sdkWith([listing, listingOf('other')]);
    render(<MoreItems listing={listing} config={config} />, { messages });
    const row = await screen.findByRole('region', { name: 'More from this seller' });
    expect(within(row).getAllByRole('listitem')).toHaveLength(1);
    expect(within(row).getByRole('link', { name: /^View shop/ })).toHaveAttribute(
      'href',
      '/u/seller-1'
    );
    expect(screen.queryByRole('region', { name: 'Similar items' })).toBeNull();
  });

  it('draws nothing for a seller with one listing', async () => {
    mockSdk = sdkWith([listing]);
    render(<MoreItems listing={listing} config={config} />, { messages });
    await waitFor(() => expect(mockSdk.listings.query).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole('region')).toBeNull());
    expect(screen.queryByText('More from this seller')).toBeNull();
  });
});
