import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import messages from '../../../../translations/en.json';

import SectionFoundingSellers from './SectionFoundingSellers';
import {
  countLiveListingsBySeller,
  loadFoundingSellers,
  pickFoundingSellers,
} from './foundingSellers';

const { UUID } = sdkTypes;
const { screen, waitFor, within } = testingLibrary;

const user = (id, displayName, extra = {}) => ({
  id: new UUID(id),
  type: 'user',
  attributes: { banned: false, deleted: false, profile: { displayName, metadata: {} }, ...extra },
});
const listingBy = (author, listingType = 'sell') => ({
  id: new UUID(`l-${Math.random()}`),
  type: 'listing',
  attributes: { publicData: { listingType } },
  author,
});
const seller = (id, name, count) => ({ user: user(id, name), count });

describe('countLiveListingsBySeller()', () => {
  it('counts each seller once, leaving out collection items and banned or deleted accounts', () => {
    const ana = user('a', 'Ana');
    const ben = user('b', 'Ben');
    const gone = user('c', 'Gone', { deleted: true });
    const counts = countLiveListingsBySeller([
      listingBy(ana),
      listingBy(ana),
      listingBy(ana, 'capeswap-collection'),
      listingBy(ben),
      listingBy(gone),
    ]);
    expect(counts.map(s => [s.user.attributes.profile.displayName, s.count])).toEqual([
      ['Ana', 2],
      ['Ben', 1],
    ]);
  });
});

describe('pickFoundingSellers()', () => {
  it('shows nobody until 4 sellers have 3 or more live listings each', () => {
    const three = [
      seller('a', 'A', 5),
      seller('b', 'B', 3),
      seller('c', 'C', 9),
      seller('d', 'D', 2),
    ];
    expect(pickFoundingSellers(three)).toEqual([]);
  });

  it('then shows them, the most listings first, at most 8', () => {
    const many = Array.from({ length: 10 }, (_, i) => seller(`s${i}`, `S${i}`, 3 + i));
    const picked = pickFoundingSellers(many);
    expect(picked).toHaveLength(8);
    expect(picked.map(s => s.count)).toEqual([12, 11, 10, 9, 8, 7, 6, 5]);
  });

  it('follows the numbers in the settings', () => {
    const two = [seller('a', 'A', 1), seller('b', 'B', 1)];
    expect(pickFoundingSellers(two, { minListings: 1, minSellers: 2 })).toHaveLength(2);
  });
});

describe('loadFoundingSellers()', () => {
  const run = (sdk, settings) =>
    loadFoundingSellers({ listing: { listingTypes: [] } }, settings)(null, null, sdk);

  it('uses the counts as they are when every live listing fits in one page', async () => {
    const authors = ['a', 'b', 'c', 'd'].map(id => user(id, id.toUpperCase()));
    const response = {
      data: {
        data: authors.flatMap(a =>
          [1, 2, 3].map(n => ({
            id: new UUID(`${a.id.uuid}${n}`),
            type: 'listing',
            attributes: { publicData: { listingType: 'sell' } },
            relationships: { author: { data: { id: a.id, type: 'user' } } },
          }))
        ),
        included: authors,
        meta: { totalPages: 1 },
      },
    };
    const sdk = { listings: { query: jest.fn(() => Promise.resolve(response)) } };
    const found = await run(sdk);
    expect(found.map(s => s.count)).toEqual([3, 3, 3, 3]);
    expect(sdk.listings.query).toHaveBeenCalledTimes(1);
  });

  it('gives nothing, and does not fail, when the search fails', async () => {
    const sdk = { listings: { query: jest.fn(() => Promise.reject(new Error('down'))) } };
    await expect(run(sdk)).resolves.toEqual([]);
  });
});

describe('SectionFoundingSellers', () => {
  it('draws nothing while too few sellers qualify', async () => {
    const load = () => () => Promise.resolve([]);
    const { container } = render(
      <SectionFoundingSellers sectionId="founding-sellers" load={load} />,
      {
        messages,
      }
    );
    await waitFor(() => expect(container.querySelector('section')).toBeNull());
  });

  it('shows each seller with a link to the shop and the number of live listings', async () => {
    const found = [
      seller('a', 'Ana Ray', 7),
      seller('b', 'ben', 3),
      seller('c', 'Cy', 4),
      seller('d', 'Di', 1),
    ];
    const load = () => () => Promise.resolve(found);
    render(<SectionFoundingSellers sectionId="founding-sellers" load={load} />, { messages });

    const region = await screen.findByRole('region', { name: 'Founding sellers' });
    const cards = within(region).getAllByRole('listitem');
    expect(cards).toHaveLength(4);
    expect(cards[0]).toHaveTextContent('Ana Ray');
    expect(cards[0]).toHaveTextContent('7 live listings');
    expect(cards[3]).toHaveTextContent('1 live listing');
    // A one-word name is shown as the @name
    expect(cards[1]).toHaveTextContent('@ben');
    expect(within(cards[0]).getByRole('link')).toHaveAttribute('href', '/u/a');
  });
});
