import React, { act } from 'react';
import '@testing-library/jest-dom';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';

import configureStore from '../../store';
import { types as sdkTypes } from '../../util/sdkLoader';
import { createCurrentUser, createListing, createStock, createUser } from '../../util/testData';
import { getHostedConfiguration, testingLibrary, TestProvider } from '../../util/testHelpers';

import ListingPage from './ListingPageCarousel';

// The item page is a big page: give it time when the whole test suite runs at once
jest.setTimeout(20000);

const { within } = testingLibrary;
const { UUID } = sdkTypes;

const SELLER = 'seller-1';
const SOLD_OUT = 'sold-out-listing';
const IN_STOCK = 'in-stock-listing';
// What the buy column of a sold listing shows a shopper (these tests draw text keys)
const MORE_LINK = 'HeroDrop.closestMatches.more';
const TELL_ME = 'HeroDrop.alerts.tell.another';

const config = (() => {
  const hostedConfig = getHostedConfiguration();
  return {
    ...hostedConfig,
    listingTypes: {
      listingTypes: [
        {
          id: 'sell-collectibles',
          label: 'Sell collectibles',
          transactionProcess: { name: 'default-purchase', alias: 'default-purchase/release-1' },
          unitType: 'item',
        },
      ],
    },
    layout: { ...hostedConfig.layout, listingPage: { variantType: 'carousel' } },
  };
})();

const listingWithStock = (id, quantity) =>
  createListing(
    id,
    {
      title: 'LEGO Compound Battle',
      publicData: {
        listingType: 'sell-collectibles',
        transactionProcessAlias: 'default-purchase/release-1',
        unitType: 'item',
      },
    },
    {
      author: createUser(SELLER),
      currentStock: createStock(`${id}-stock`, { quantity }),
    }
  );

// What the server works out and hands to the browser: nobody signed in, and the listing as
// anyone can see it. "Tell me when another one is listed" (ALERTS) is switched on, and other
// switches can be added (PRICE_CHECK lays the buy column out as a buy box).
const serverState = (listingId, switches = {}) => {
  const base = configureStore({}).getState();
  return {
    ...base,
    ListingPage: {
      ...base.ListingPage,
      id: new UUID(listingId),
      reviews: [],
    },
    marketplaceData: {
      ...base.marketplaceData,
      entities: {
        listing: {
          [SOLD_OUT]: listingWithStock(SOLD_OUT, 0),
          [IN_STOCK]: listingWithStock(IN_STOCK, 1),
        },
      },
    },
    capeswapBuying: { ...base.capeswapBuying, switches: { alerts: true, ...switches } },
  };
};

// Before its first draw the browser asks who is signed in (src/index.js): here, the seller
const signedInAsSeller = state => ({
  ...state,
  auth: { ...state.auth, isAuthenticated: true },
  user: { ...state.user, currentUser: createCurrentUser(SELLER) },
});

const page = (state, listingId) => (
  <TestProvider initialState={state} config={config}>
    <ListingPage params={{ id: listingId, slug: 'lego-compound-battle' }} />
  </TestProvider>
);
const drawn = (state, listingId) => renderToString(page(state, listingId));

// The server draws every page signed out, and the item page never knows on the server whose
// listing it is. The seller's browser knows on its first draw, and that draw must be the same
// as the server's, or React throws the server's page away and draws it again (errors 418 and
// 423 in the browser console).
describe('ListingPage: when the page wakes up in the browser', () => {
  // Here the server's draw is made where a browser window exists, so React warns that layout
  // effects do nothing on the server. That says nothing about the page, so it is kept out of
  // the test output. Anything else React complains about is kept, and every test expects none.
  let complaints;
  let consoleError;
  const realFetch = window.fetch;
  beforeEach(() => {
    complaints = [];
    consoleError = jest.spyOn(console, 'error').mockImplementation((...args) => {
      if (!String(args[0]).includes('useLayoutEffect does nothing on the server')) {
        complaints.push(args);
      }
    });
    // Nothing the page asks this site's server for after it is drawn is there
    window.fetch = jest.fn(() => Promise.resolve({ ok: false, json: () => Promise.resolve({}) }));
  });
  afterEach(() => {
    consoleError.mockRestore();
    window.fetch = realFetch;
  });

  // The browser takes over the page the server drew
  const wakeUp = async (browserState, listingId, server = serverState(listingId)) => {
    const container = document.createElement('div');
    container.innerHTML = drawn(server, listingId);
    document.body.appendChild(container);
    const serverMain = container.querySelector('main');
    const recoverableErrors = [];
    let root;
    await act(async () => {
      root = hydrateRoot(container, page(browserState, listingId), {
        onRecoverableError: e => recoverableErrors.push(e),
      });
    });
    const close = () => {
      act(() => root.unmount());
      container.remove();
    };
    return { container, serverMain, recoverableErrors, close };
  };

  it('the server draws the way on from a sold-out listing', () => {
    const onServer = drawn(serverState(SOLD_OUT), SOLD_OUT);
    expect(onServer).toContain(MORE_LINK);
    expect(onServer).toContain(TELL_ME);
    expect(complaints).toEqual([]);
  });

  it('first draws a sold-out listing for its seller exactly as the server drew it', () => {
    const server = serverState(SOLD_OUT);
    expect(drawn(signedInAsSeller(server), SOLD_OUT)).toEqual(drawn(server, SOLD_OUT));
    expect(complaints).toEqual([]);
  });

  it('keeps the server’s page of a sold-out listing for its seller, then hides the shopper’s parts', async () => {
    const view = await wakeUp(signedInAsSeller(serverState(SOLD_OUT)), SOLD_OUT);
    expect(view.recoverableErrors).toEqual([]);
    expect(complaints).toEqual([]);
    // The very page the server drew is still there: nothing was drawn again
    expect(view.container.querySelector('main')).toBe(view.serverMain);
    const main = within(view.serverMain);
    expect(main.getAllByRole('heading', { level: 1, name: 'ListingPage.orderTitle' })).not.toEqual(
      []
    );
    // The seller is not offered more of the same, or an alert for their own item
    expect(main.queryByRole('link', { name: MORE_LINK })).toBeNull();
    expect(main.queryByRole('button', { name: TELL_ME })).toBeNull();
    view.close();
  });

  it('keeps the server’s page of a sold-out listing for its seller with the Price Check buy box', async () => {
    const server = serverState(SOLD_OUT, { buyerPriceCheck: true });
    expect(drawn(server, SOLD_OUT)).toContain('buyBox');
    const view = await wakeUp(signedInAsSeller(server), SOLD_OUT, server);
    expect(view.recoverableErrors).toEqual([]);
    expect(complaints).toEqual([]);
    expect(view.container.querySelector('main')).toBe(view.serverMain);
    const main = within(view.serverMain);
    expect(main.queryByRole('link', { name: MORE_LINK })).toBeNull();
    expect(main.queryByRole('button', { name: TELL_ME })).toBeNull();
    view.close();
  });

  it('keeps the server’s page of a sold-out listing for a visitor, with the way on', async () => {
    const view = await wakeUp(serverState(SOLD_OUT), SOLD_OUT);
    expect(view.recoverableErrors).toEqual([]);
    expect(complaints).toEqual([]);
    expect(view.container.querySelector('main')).toBe(view.serverMain);
    const main = within(view.serverMain);
    expect(main.getByRole('link', { name: MORE_LINK })).toBeInTheDocument();
    expect(main.getByRole('button', { name: TELL_ME })).toBeInTheDocument();
    view.close();
  });

  it('keeps the server’s page of a listing in stock for its seller', async () => {
    const view = await wakeUp(signedInAsSeller(serverState(IN_STOCK)), IN_STOCK);
    expect(view.recoverableErrors).toEqual([]);
    expect(complaints).toEqual([]);
    expect(view.container.querySelector('main')).toBe(view.serverMain);
    const main = within(view.serverMain);
    expect(main.queryByRole('link', { name: MORE_LINK })).toBeNull();
    expect(main.queryByRole('button', { name: TELL_ME })).toBeNull();
    view.close();
  });
});
