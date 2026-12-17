/**
 * CapeSwap Price Check (Build 5, PRICE_CHECK): the "Sold" switch on the whole search page.
 * With the build off the page is as before, whatever the address says. With it on, the switch
 * swaps the items for sale and the sold items. Family Mode leaves the switch out.
 * In tests a message shows as its own name.
 */
import React from 'react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';

import { createListing } from '../../../util/testData';
import {
  renderWithProviders as render,
  testingLibrary,
  getHostedConfiguration,
  getRouteConfiguration,
} from '../../../util/testHelpers';
import { useSoldItems } from '../../../util/capeswapPriceCheck';
import { FAMILY_MODE_CLASS, FAMILY_MODE_STORAGE_KEY } from '../../../util/capeswapFamilyMode';

import SearchPageWithGrid from '../SearchPageWithGrid';

jest.mock('../../../util/capeswapPriceCheck', () => ({
  ...jest.requireActual('../../../util/capeswapPriceCheck'),
  useSoldItems: jest.fn(),
}));

const { screen, userEvent, waitFor, within } = testingLibrary;
const noop = () => null;

const hostedConfig = getHostedConfiguration();
const config = {
  ...hostedConfig,
  layout: { ...hostedConfig.layout, searchPage: { variantType: 'grid' } },
};
const routeConfiguration = getRouteConfiguration(config.layout);

const l1 = createListing('l1');
const l2 = createListing('l2');

const searchState = {
  SearchPage: {
    currentPageResultIds: [l1.id, l2.id],
    pagination: { page: 1, perPage: 24, totalItems: 2, totalPages: 1 },
    searchInProgress: false,
    searchListingsError: null,
    searchParams: null,
    activeListingId: null,
  },
  marketplaceData: { entities: { listing: { l1, l2 } } },
};
const PRICE_CHECK_ON = { capeswapBuying: { switches: { buyerPriceCheck: true } } };
const PRICE_CHECK_OFF = { capeswapBuying: { switches: { buyerPriceCheck: false } } };
// The Family Mode feature is on. Whether this visitor turned it on is read from the browser
// once the page runs (the header does that), as on the real site.
const FAMILY_MODE_FEATURE = {
  capeswapFirsts: { switches: { familyMode: true }, familyMode: false },
};

const SOLD_ITEM = {
  title: 'A sold figure',
  category: 'action-figures',
  universe: 'marvel',
  facts: {},
  amount: 4000,
  soldOn: '2026-12-01',
  photoUrl: null,
};

// The page is put at an address of its own, inside the test's usual wrappers
const renderPageAt = (address, switches = {}) =>
  render(
    <MemoryRouter initialEntries={[address]}>
      <SearchPageWithGrid
        scrollingDisabled={false}
        onActivateListing={noop}
        onManageDisableScrolling={noop}
      />
    </MemoryRouter>,
    { initialState: { ...searchState, ...switches }, config, routeConfiguration }
  );

const theToggle = () => screen.queryByRole('button', { name: 'HeroDrop.priceCheck.sold.toggle' });
const soldResults = () => screen.queryByTestId('capeswap-sold-results');

describe('the search page and the "Sold" switch (Price Check)', () => {
  beforeEach(() => {
    useSoldItems.mockReturnValue({
      loading: false,
      failed: false,
      items: [SOLD_ITEM],
      page: 1,
      pages: 1,
      total: 1,
    });
  });
  afterEach(() => {
    useSoldItems.mockReset();
    window.localStorage.removeItem(FAMILY_MODE_STORAGE_KEY);
    document.documentElement.classList.remove(FAMILY_MODE_CLASS);
  });

  it('shows the items for sale as before with the build off, even with sold=1 in the address', async () => {
    renderPageAt('/s?sold=1', PRICE_CHECK_OFF);
    await waitFor(() => {
      expect(screen.getByText('l1 title')).toBeInTheDocument();
      expect(screen.getByText('l2 title')).toBeInTheDocument();
    });
    expect(screen.getByText('MainPanelHeader.foundResults')).toBeInTheDocument();
    expect(theToggle()).not.toBeInTheDocument();
    expect(soldResults()).not.toBeInTheDocument();
    expect(screen.queryByText('A sold figure')).not.toBeInTheDocument();
    expect(useSoldItems).not.toHaveBeenCalled();
  });

  it('is as before too when the server sent no switches', async () => {
    renderPageAt('/s?sold=1');
    await waitFor(() => expect(screen.getByText('l1 title')).toBeInTheDocument());
    expect(theToggle()).not.toBeInTheDocument();
    expect(soldResults()).not.toBeInTheDocument();
  });

  it('offers the switch with the build on, and swaps the items for sale and the sold items', async () => {
    const user = userEvent.setup();
    renderPageAt('/s', PRICE_CHECK_ON);
    await waitFor(() => expect(screen.getByText('l1 title')).toBeInTheDocument());
    expect(theToggle()).toHaveAttribute('aria-pressed', 'false');
    expect(soldResults()).not.toBeInTheDocument();
    expect(screen.getByText('MainPanelHeader.foundResults')).toBeInTheDocument();

    await user.click(theToggle());
    expect(theToggle()).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.getByRole('heading', { level: 2, name: 'HeroDrop.priceCheck.sold.heading' })
    ).toBeInTheDocument();
    expect(
      within(soldResults()).getByRole('heading', { level: 3, name: 'A sold figure' })
    ).toBeInTheDocument();
    // The items for sale, their count and their page numbers are gone
    expect(screen.queryByText('l1 title')).not.toBeInTheDocument();
    expect(screen.queryByText('l2 title')).not.toBeInTheDocument();
    expect(screen.queryByText('MainPanelHeader.foundResults')).not.toBeInTheDocument();
    // The header and the filter column stay
    expect(
      screen.getByRole('heading', { level: 1, name: 'HeroDrop.browse.shopAll' })
    ).toBeInTheDocument();
    expect(screen.getByTestId('filterColumnAside')).toBeInTheDocument();

    // "Back to items for sale"
    await user.click(screen.getByRole('link', { name: 'HeroDrop.priceCheck.sold.back' }));
    expect(soldResults()).not.toBeInTheDocument();
    expect(screen.getByText('l1 title')).toBeInTheDocument();
    expect(theToggle()).toHaveAttribute('aria-pressed', 'false');
  });

  it('opens on the sold items when the address has sold=1, and the switch brings the sale back', async () => {
    const user = userEvent.setup();
    renderPageAt('/s?sold=1', PRICE_CHECK_ON);
    await waitFor(() => expect(soldResults()).toBeInTheDocument());
    expect(theToggle()).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText('l1 title')).not.toBeInTheDocument();

    await user.click(theToggle());
    expect(soldResults()).not.toBeInTheDocument();
    expect(screen.getByText('l1 title')).toBeInTheDocument();
  });

  it('keeps the switch for a visitor who has Family Mode off', async () => {
    renderPageAt('/s?sold=1', { ...PRICE_CHECK_ON, ...FAMILY_MODE_FEATURE });
    await waitFor(() => expect(soldResults()).toBeInTheDocument());
    expect(theToggle()).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement).not.toHaveClass(FAMILY_MODE_CLASS);
  });

  // Last in this file: the visitor's Family Mode choice outlives a test's page
  it('leaves the switch out and ignores sold=1 while the visitor has Family Mode on', async () => {
    window.localStorage.setItem(FAMILY_MODE_STORAGE_KEY, 'on');
    renderPageAt('/s?sold=1', { ...PRICE_CHECK_ON, ...FAMILY_MODE_FEATURE });
    await waitFor(() => {
      expect(screen.getByText('l1 title')).toBeInTheDocument();
      expect(screen.getByText('l2 title')).toBeInTheDocument();
    });
    expect(document.documentElement).toHaveClass(FAMILY_MODE_CLASS);
    expect(theToggle()).not.toBeInTheDocument();
    expect(soldResults()).not.toBeInTheDocument();
    expect(screen.queryByText('A sold figure')).not.toBeInTheDocument();
  });
});
