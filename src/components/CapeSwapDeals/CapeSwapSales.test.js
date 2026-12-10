import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { createCurrentUser, createListing, createUser } from '../../util/testData';
import { types as sdkTypes } from '../../util/sdkLoader';
import { today } from '../../util/capeswapDeals';
import { sellerGroupTotals } from '../../util/heroDropCart';
import {
  codeProblem,
  loadSaleListings,
  saleProblem,
  saveSale,
  saveShopCodes,
  shopCodesOf,
} from '../../util/capeswapShopSales';
import { ListingCard } from '../ListingCard/ListingCard';
import { ItemPrice } from '../../containers/ListingPage/ItemParts';

import SalesPanel from './SalesPanel';

// The site's real texts, where a test reads a price inside a sentence
const messages = require('../../translations/en.json');

const { Money } = sdkTypes;
const { screen, waitFor, fireEvent } = testingLibrary;

// Noon in Los Angeles on December 15, 2026
const now = new Date('2026-12-15T20:00:00Z');
const running = () => ({ percent: 20, startsAt: today(), endsAt: today() });
const switchesOn = { capeswapFeatures22: { switches: { shopSales: true } } };

const ID_A = '6b190789-554f-43a0-8ef8-fdd6eff553f7';
const ID_B = '6b18d244-0000-4000-8000-000000000002';
const ID_C = '6b17c842-0000-4000-8000-000000000003';

describe('CapeSwap Shop sales: the sale price', () => {
  const listing = createListing(
    'listing1',
    { price: new Money(10000, 'USD'), publicData: { capeswapSale: running() } },
    { author: createUser('user1') }
  );

  it('shows on a card with the old price crossed out, and in the card’s label', () => {
    const { container, getByRole } = render(<ListingCard listing={listing} />, {
      initialState: switchesOn,
      messages,
    });
    expect(screen.getByText('$80')).toBeInTheDocument();
    const was = container.querySelector('s');
    expect(was).toHaveTextContent('$100');
    expect(screen.getByText('20% off')).toBeInTheDocument();
    expect(getByRole('link').getAttribute('aria-label')).toContain('$80, 20% off, was $100');
  });

  it('does not show while the feature is off, or once the sale has ended', () => {
    const off = render(<ListingCard listing={listing} />, {
      initialState: { capeswapFeatures22: { switches: { shopSales: false } } },
      messages,
    });
    expect(screen.getByText('$100')).toBeInTheDocument();
    expect(off.container.querySelector('s')).toBeNull();
    off.unmount();

    const ended = createListing('listing2', {
      price: new Money(10000, 'USD'),
      publicData: { capeswapSale: { percent: 20, startsAt: '2026-01-01', endsAt: '2026-01-05' } },
    });
    const { container } = render(<ListingCard listing={ended} />, {
      initialState: switchesOn,
      messages,
    });
    expect(screen.getByText('$100')).toBeInTheDocument();
    expect(container.querySelector('s')).toBeNull();
  });

  it('shows on the listing page, with the last day', () => {
    const props = {
      price: new Money(10000, 'USD'),
      publicData: { listingType: 'sell-new-products', capeswapSale: running() },
      validListingTypes: [
        { listingType: 'sell-new-products', defaultListingFields: { price: true } },
      ],
      marketplaceCurrency: 'USD',
    };
    const { container } = render(<ItemPrice {...props} />, {
      initialState: switchesOn,
      messages,
    });
    expect(screen.getByText('$80')).toBeInTheDocument();
    expect(container.querySelector('s')).toHaveTextContent('$100');
    expect(container).toHaveTextContent(/20% off Was \$100\. Sale ends \w+ \d+\./);
  });

  it('is what a seller’s group in the cart adds up', () => {
    const other = createListing('listing3', { price: new Money(5000, 'USD') });
    const totals = sellerGroupTotals(
      [listing, other],
      () => true,
      l => (l === listing ? 8000 : l.attributes.price.amount)
    );
    expect(totals.itemsCents).toBe(13000);
    expect(sellerGroupTotals([listing, other]).itemsCents).toBe(15000);
  });
});

describe('CapeSwap Shop sales: what a seller may save', () => {
  const sale = { percent: 20, startsAt: '2026-12-15', endsAt: '2026-12-31' };

  it('checks a sale', () => {
    expect(saleProblem(sale, now)).toBe(null);
    expect(saleProblem({ ...sale, percent: 4 }, now)).toBe('percent');
    expect(saleProblem({ ...sale, percent: NaN }, now)).toBe('percent');
    expect(saleProblem({ ...sale, endsAt: '' }, now)).toBe('dates');
    expect(saleProblem({ ...sale, endsAt: '2026-12-14' }, now)).toBe('dates');
    expect(saleProblem({ ...sale, startsAt: '2026-12-01', endsAt: '2026-12-10' }, now)).toBe(
      'past'
    );
    expect(saleProblem({ ...sale, endsAt: '2027-03-31' }, now)).toBe('tooLong');
  });

  it('checks a code', () => {
    const entry = { code: 'FIGUREFAN10', percent: 10, endsAt: null, limit: null };
    expect(codeProblem(entry, [], now)).toBe(null);
    expect(codeProblem({ ...entry, endsAt: '2026-12-31', limit: 5 }, [], now)).toBe(null);
    expect(codeProblem({ ...entry, code: 'AB' }, [], now)).toBe('text');
    expect(codeProblem({ ...entry, code: 'FAN-10' }, [], now)).toBe('text');
    expect(codeProblem(entry, [{ code: 'FIGUREFAN10' }], now)).toBe('taken');
    expect(codeProblem({ ...entry, percent: 80 }, [], now)).toBe('percent');
    expect(codeProblem({ ...entry, endsAt: '2026-12-01' }, [], now)).toBe('endPast');
    expect(codeProblem({ ...entry, limit: 0 }, [], now)).toBe('limit');
    expect(codeProblem({ ...entry, limit: NaN }, [], now)).toBe('limit');
    const ten = Array.from({ length: 10 }, (_, i) => ({ code: `CODE${i}` }));
    expect(codeProblem(entry, ten, now)).toBe('max');
  });

  it('reads a seller’s codes with the server’s use counts', () => {
    const user = createCurrentUser('me');
    user.attributes.profile.privateData = {
      capeswapShopCodes: [
        { code: 'FIGUREFAN10', percent: 10, endsAt: '2026-12-31', limit: 3 },
        { code: 'OLDCODE', percent: 10, endsAt: '2026-12-01', limit: null },
        { code: 'FULL', percent: 15, endsAt: null, limit: 2 },
      ],
    };
    user.attributes.profile.metadata = { capeswapShopCodeUses: { FIGUREFAN10: 1, FULL: 2 } };
    expect(shopCodesOf(user, now).map(c => [c.code, c.uses, c.state])).toEqual([
      ['FIGUREFAN10', 1, 'on'],
      ['OLDCODE', 0, 'ended'],
      ['FULL', 2, 'usedUp'],
    ]);
  });
});

describe('CapeSwap Shop sales: saving', () => {
  const own = (id, sale) => ({
    id: { uuid: id },
    attributes: {
      title: `Listing ${id.slice(0, 4)}`,
      price: new Money(10000, 'USD'),
      publicData: sale ? { capeswapSale: sale } : {},
    },
  });
  const fakeSdk = (pages, calls = []) => ({
    calls,
    ownListings: {
      query: async params => ({
        data: { data: pages[params.page - 1] || [], meta: { totalPages: pages.length } },
      }),
      update: async (body, options) => {
        calls.push({ id: body.id.uuid, publicData: body.publicData, options });
        if (body.id.uuid === ID_C) {
          throw new Error('nope');
        }
        return {};
      },
    },
  });

  it('loads every page of the seller’s listings with the sale each has', async () => {
    const sale = running();
    const sdk = fakeSdk([[own(ID_A, sale)], [own(ID_B, { percent: 99 })]]);
    const listings = await loadSaleListings({})(() => {}, () => ({}), sdk);
    expect(listings.map(l => [l.id, l.state, l.hasLeftover])).toEqual([
      [ID_A, 'on', false],
      [ID_B, 'none', true],
    ]);
    expect(await loadSaleListings({})(() => {}, () => ({}), null)).toBe(null);
  });

  it('writes only the listings that change, and says how many failed', async () => {
    const sale = running();
    const sdk = fakeSdk([]);
    const listings = [{ id: ID_A, sale }, { id: ID_B, sale: null }, { id: ID_C, sale: null }];
    const progress = [];
    const result = await saveSale({
      sale,
      chosenIds: [ID_A, ID_B, ID_C],
      listings,
      onProgress: (done, total) => progress.push(`${done}/${total}`),
    })(() => {}, () => ({}), sdk);
    expect(sdk.calls.map(c => c.id)).toEqual([ID_B, ID_C]);
    expect(sdk.calls[0].publicData).toEqual({ capeswapSale: sale });
    expect(result).toEqual({ ok: false, saved: 1, failed: 1, sales: { [ID_B]: sale } });
    expect(progress).toEqual(['1/2', '2/2']);
  });

  it('ends a sale by taking it off every listing that has one', async () => {
    const sdk = fakeSdk([]);
    const listings = [{ id: ID_A, sale: running() }, { id: ID_B, sale: null }];
    const result = await saveSale({ sale: null, chosenIds: [], listings })(
      () => {},
      () => ({}),
      sdk
    );
    expect(sdk.calls).toHaveLength(1);
    expect(sdk.calls[0].publicData).toEqual({ capeswapSale: null });
    expect(result.ok).toBe(true);
  });

  it('saves codes in the seller’s private data, cleaned', async () => {
    const saved = [];
    const sdk = {
      currentUser: {
        updateProfile: async body => {
          saved.push(body);
          return {};
        },
      },
    };
    const result = await saveShopCodes([
      { code: ' figurefan10 ', percent: 10, endsAt: null, limit: null, uses: 4, state: 'on' },
      { code: 'no', percent: 10 },
    ])(async () => ({}), () => ({}), sdk);
    expect(result).toEqual({ ok: true });
    expect(saved).toEqual([
      {
        privateData: {
          capeswapShopCodes: [{ code: 'FIGUREFAN10', percent: 10, endsAt: null, limit: null }],
        },
      },
    ]);
  });
});

describe('CapeSwap Shop sales: the seller’s panel', () => {
  const state = () => {
    const user = createCurrentUser('me');
    user.attributes.profile.privateData = {
      capeswapShopCodes: [{ code: 'FIGUREFAN10', percent: 10, endsAt: null, limit: 3 }],
    };
    user.attributes.profile.metadata = { capeswapShopCodeUses: { FIGUREFAN10: 1 } };
    return { ...switchesOn, user: { currentUser: user } };
  };

  it('lists the seller’s codes, and says when the listings can’t be loaded', async () => {
    // The test store has no connection to Sharetribe, so loading fails
    render(<SalesPanel />, { initialState: state() });
    expect(screen.getByText('FIGUREFAN10')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.shopCode.rowUses')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'HeroDrop.shopCode.removeLabel' })
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('HeroDrop.sale.loadFailed')).toBeInTheDocument());
  });

  it('refuses a code that breaks the rules before anything is saved', async () => {
    render(<SalesPanel />, { initialState: state() });
    fireEvent.change(screen.getByLabelText('HeroDrop.shopCode.codeLabel'), {
      target: { value: 'figurefan10' },
    });
    fireEvent.change(screen.getByLabelText('HeroDrop.sale.percentLabel'), {
      target: { value: '10' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'HeroDrop.shopCode.add' }));
    expect(screen.getByText('HeroDrop.shopCode.error.taken')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('HeroDrop.sale.loadFailed')).toBeInTheDocument());
  });
});
