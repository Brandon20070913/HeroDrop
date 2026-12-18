import React, { act } from 'react';
import '@testing-library/jest-dom';
import { flushSync } from 'react-dom';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { useLocation } from 'react-router-dom';

import configureStore from '../../store';
import { types as sdkTypes } from '../../util/sdkLoader';
import { createCurrentUser, createListing, createStock, createUser } from '../../util/testData';
import {
  getHostedConfiguration,
  getRouteConfiguration,
  renderWithProviders as render,
  testingLibrary,
  TestProvider,
} from '../../util/testHelpers';
import messages from '../../translations/en.json';
import { writeGuestCart } from '../../util/heroDropGuestCart';
import { removeFromCart } from '../../ducks/cart.duck';

import CartPage from './CartPage';
import { loadData } from './CartPage.duck';

// The page's "Remove" links are checked here. The saving itself has its own tests in
// src/ducks/cart.duck.test.js.
jest.mock('../../ducks/cart.duck', () => {
  const actual = jest.requireActual('../../ducks/cart.duck');
  return {
    __esModule: true,
    ...actual,
    default: actual.default,
    removeFromCart: jest.fn(() => ({ type: 'test/removeFromCart' })),
  };
});

const { screen, userEvent, within } = testingLibrary;
const { UUID, Money } = sdkTypes;

const SHIELD = '11111111-1111-4111-8111-111111111111';
const HELMET = '22222222-2222-4222-8222-222222222222';
const CLOSED = '33333333-3333-4333-8333-333333333333';
const CAPE = '44444444-4444-4444-8444-444444444444';
const DELETED = '55555555-5555-4555-8555-555555555555';
const BOTH_WAYS = '66666666-6666-4666-8666-666666666666';
const OWN = '77777777-7777-4777-8777-777777777777';
// CapeSwap Bundle and save (22 features, 7): two items of a seller who offers bundles
const RING = '88888888-8888-4888-8888-888888888888';
const BOOK = '99999999-9999-4999-8999-999999999999';

// The cart's own texts, and the listing card's price text that the rows share
const cartMessages = Object.fromEntries(
  Object.entries(messages).filter(
    ([key]) => key.startsWith('HeroDrop.cart.') || key.startsWith('ListingCard.')
  )
);

// The Console listing fields the cart reads for "Universe · Condition"
const getCartConfig = () => {
  const hostedConfig = getHostedConfiguration();
  const enumField = (key, enumOptions) => ({
    key,
    label: key,
    scope: 'public',
    schemaType: 'enum',
    enumOptions,
    filterConfig: { indexForSearch: true },
    saveConfig: { required: false },
  });
  return {
    ...hostedConfig,
    listingFields: {
      listingFields: [
        enumField('universe', [{ option: 'marvel', label: 'Marvel' }]),
        enumField('condition', [{ option: 'like-new', label: 'Like new' }]),
      ],
    },
  };
};
const config = getCartConfig();
const loadConfig = { layout: { listingImage: { aspectWidth: 1, aspectHeight: 1 } } };

const userWith = cart => {
  const user = createCurrentUser('buyer-1');
  return {
    ...user,
    attributes: {
      ...user.attributes,
      profile: { ...user.attributes.profile, privateData: { cart } },
    },
  };
};

// A "Buy now" listing the way Sharetribe hands it over: its seller and its stock are separate
// records
const apiListing = (
  id,
  title,
  { seller = 'comicfan', stock = 1, publicData = {}, ...rest } = {}
) => {
  const listing = createListing(id, {
    title,
    publicData: {
      listingType: 'product-selling',
      transactionProcessAlias: 'default-purchase/release-1',
      unitType: 'item',
      shippingEnabled: true,
      universe: 'marvel',
      condition: 'like-new',
      ...publicData,
    },
    ...rest,
  });
  return {
    ...listing,
    relationships: {
      author: { data: { id: new UUID(seller), type: 'user' } },
      currentStock: { data: { id: new UUID(`stock-${id}`), type: 'stock' } },
    },
    seller,
    stock: createStock(`stock-${id}`, { quantity: stock }),
  };
};

const sellers = {
  comicfan: createUser('comicfan', { profile: { displayName: 'comicfan', abbreviatedName: 'C' } }),
  capes: createUser('capes', { profile: { displayName: 'Cape Town', abbreviatedName: 'CT' } }),
  'buyer-1': createUser('buyer-1', { profile: { displayName: 'me', abbreviatedName: 'M' } }),
  // 10% off 2 or more items, and $2 shipping for each extra item
  bundler: createUser('bundler', {
    profile: {
      displayName: 'bundler',
      abbreviatedName: 'B',
      publicData: { capeswapBundle: { percent: 10, extraShippingCents: 200 } },
    },
  }),
};

const answerWith = found => ({
  data: {
    data: found.map(({ stock, seller, ...listing }) => listing),
    included: [...new Set(found.map(l => l.seller))]
      .map(name => sellers[name])
      .concat(found.map(l => l.stock)),
  },
});

// A stand-in for Sharetribe: the account holds "cart", and "onSite" are the listings that can
// still be read. The list call hands back the published ones only. A closed one can be read
// one at a time. A deleted one cannot be read at all.
const makeSdk = ({ cart, onSite, failQuery = false }) => ({
  currentUser: {
    show: jest.fn(() => Promise.resolve({ data: { data: userWith(cart), included: [] } })),
  },
  listings: {
    query: jest.fn(params => {
      if (failQuery) {
        return Promise.reject(new Error('The query failed'));
      }
      const found = onSite.filter(
        l => params.ids.includes(l.id.uuid) && l.attributes.state === 'published'
      );
      return Promise.resolve(answerWith(found));
    }),
    show: jest.fn(params => {
      const found = onSite.find(l => l.id.uuid === params.id.uuid);
      if (!found) {
        return Promise.reject(new Error('Not found'));
      }
      const answer = answerWith([found]);
      return Promise.resolve({ data: { ...answer.data, data: answer.data.data[0] } });
    }),
  },
  // The sign-in check that rides along with reading the account
  authInfo: jest.fn(() => Promise.resolve({ isAnonymous: false, scopes: ['user'] })),
});

// Runs the page's loader against the stand-in and hands back the state the page then shows.
// "signedIn: false" is a visitor who is not signed in: their cart is the one in the browser.
const loadPageState = async ({ cart, onSite, failQuery, signedIn = true }) => {
  const sdk = makeSdk({ cart, onSite, failQuery });
  const base = configureStore({}).getState();
  const store = configureStore({
    initialState: { ...base, auth: { ...base.auth, isAuthenticated: signedIn } },
    sdk,
  });
  await store.dispatch(loadData({}, '', loadConfig));
  return { sdk, state: store.getState() };
};

const onSite = [
  apiListing(SHIELD, 'Blue shield'),
  apiListing(HELMET, 'Silver helmet', { stock: 0 }),
  apiListing(CLOSED, 'Old mask', { state: 'closed' }),
  apiListing(CAPE, 'Red cape', { seller: 'capes' }),
  apiListing(BOTH_WAYS, 'Gold ring', {
    seller: 'capes',
    publicData: { shippingEnabled: true, pickupEnabled: true },
  }),
  apiListing(OWN, 'My own poster', { seller: 'buyer-1' }),
  apiListing(RING, 'Bundle ring', {
    seller: 'bundler',
    price: new Money(10000, 'USD'),
    publicData: { shippingPriceInSubunitsOneItem: 800 },
  }),
  apiListing(BOOK, 'Bundle book', {
    seller: 'bundler',
    price: new Money(5000, 'USD'),
    publicData: { shippingPriceInSubunitsOneItem: 500 },
  }),
];

// Shows where the visitor is
const WhereAmI = () => {
  const location = useLocation();
  return <p data-testid="where">{location.pathname}</p>;
};

// The page, with a stand-in for the step that hands the item over to checkout
const renderPage = async state => {
  const setInitialValues = jest.fn(() => ({ type: 'test/checkoutInitialValues' }));
  const routeConfiguration = getRouteConfiguration().map(route =>
    route.name === 'CheckoutPage' ? { ...route, setInitialValues } : route
  );
  await act(async () => {
    render(
      <>
        <CartPage />
        <WhereAmI />
      </>,
      { initialState: state, config, messages: cartMessages, routeConfiguration }
    );
  });
  return { setInitialValues };
};

const rowOf = title =>
  screen.getAllByTestId('cart-row').find(row => within(row).queryByText(title) !== null);

const GUEST_NOTE =
  'Your cart is kept in this browser. When you log in or create an account, it moves to your account.';

describe('CartPage', () => {
  beforeEach(() => {
    window.localStorage.clear();
    // (The test runner clears stand-ins between tests, so this one is set up each time)
    removeFromCart.mockImplementation(() => ({ type: 'test/removeFromCart' }));
  });

  it('asks Sharetribe once for the whole cart, then reads a closed listing by itself', async () => {
    const cart = [SHIELD, HELMET, CLOSED, CAPE, DELETED];
    const { sdk, state } = await loadPageState({ cart, onSite });

    expect(sdk.currentUser.show).toHaveBeenCalledTimes(1);
    expect(sdk.listings.query).toHaveBeenCalledTimes(1);
    const [params] = sdk.listings.query.mock.calls[0];
    expect(params.ids).toEqual(cart);
    expect(params.include).toEqual(['author', 'author.profileImage', 'images', 'currentStock']);
    expect(params.perPage).toEqual(100);

    // The two that did not come back are read one at a time: the closed one is found, the
    // deleted one is not
    expect(sdk.listings.show).toHaveBeenCalledTimes(2);
    expect(sdk.listings.show.mock.calls.map(([p]) => p.id.uuid)).toEqual([CLOSED, DELETED]);
    expect([...state.CartPage.listingIds].sort()).toEqual([SHIELD, HELMET, CLOSED, CAPE].sort());
    expect(state.CartPage.askedIds).toEqual(cart);
    expect(state.CartPage.loadError).toBeNull();
  });

  it('does not ask for listings when the cart is empty', async () => {
    const { sdk, state } = await loadPageState({ cart: [], onSite });
    expect(sdk.listings.query).not.toHaveBeenCalled();
    expect(sdk.listings.show).not.toHaveBeenCalled();
    expect(state.CartPage.loaded).toBe(true);
  });

  it('shows the note, and one row per item in groups by seller, newest first', async () => {
    const { state } = await loadPageState({ cart: [SHIELD, CAPE, HELMET], onSite });
    await renderPage(state);

    expect(screen.getByRole('heading', { level: 1, name: 'Your cart' })).toBeInTheDocument();
    expect(screen.getByText('3 items')).toBeInTheDocument();
    expect(
      screen.getByText(
        "Each item is its own order, with its own shipping and its own charge. Items aren't reserved until you buy them."
      )
    ).toBeInTheDocument();

    // The helmet was added last, so its seller comes first
    const groups = screen.getAllByTestId('cart-group');
    expect(groups).toHaveLength(2);
    expect(within(groups[0]).getByRole('heading', { level: 2 })).toHaveTextContent(
      'From @comicfan'
    );
    expect(within(groups[1]).getByRole('heading', { level: 2 })).toHaveTextContent(
      'From Cape Town'
    );
    const titlesIn = group =>
      within(group)
        .getAllByTestId('cart-row')
        .map(row => row.querySelector('.rowTitle').textContent);
    expect(titlesIn(groups[0])).toEqual(['Silver helmet', 'Blue shield']);
    expect(titlesIn(groups[1])).toEqual(['Red cape']);
    // Each group adds up its items (fix #14)
    groups.forEach(group =>
      expect(within(group).getByTestId('cart-group-totals')).toHaveTextContent(/subtotal/i)
    );
  });

  it('shows the title, universe and condition, price, seller, "Buy now" and "Remove"', async () => {
    const { state } = await loadPageState({ cart: [SHIELD], onSite });
    await renderPage(state);

    const row = rowOf('Blue shield');
    expect(within(row).getByRole('link', { name: 'Blue shield' })).toHaveAttribute(
      'href',
      `/l/blue-shield/${SHIELD}`
    );
    expect(within(row).getByText('Marvel · Like new')).toBeInTheDocument();
    expect(within(row).getByText('@comicfan')).toBeInTheDocument();
    expect(row.querySelector('.rowPrice')).toHaveTextContent('$55');
    expect(within(row).getByRole('button', { name: 'Buy now: Blue shield' })).toHaveTextContent(
      'Buy now'
    );
    expect(
      within(row).getByRole('button', { name: 'Remove Blue shield from your cart' })
    ).toHaveTextContent('Remove');
  });

  it('"Buy now" hands the item to the normal checkout, like the item page does', async () => {
    const { state } = await loadPageState({ cart: [SHIELD], onSite });
    const { setInitialValues } = await renderPage(state);

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Buy now: Blue shield' }));

    // What checkout is given: the listing, one item, shipping. Saved for a page reload too.
    expect(setInitialValues).toHaveBeenCalledTimes(1);
    const [initialValues, saveToSessionStorage] = setInitialValues.mock.calls[0];
    expect(initialValues.listing.id.uuid).toEqual(SHIELD);
    expect(initialValues.listing.author.id.uuid).toEqual('comicfan');
    expect(initialValues.orderData).toEqual({ quantity: 1, deliveryMethod: 'shipping' });
    expect(initialValues.confirmPaymentError).toBeNull();
    expect(saveToSessionStorage).toBe(true);

    // The buyer is on the checkout page of that one item
    expect(screen.getByTestId('where')).toHaveTextContent(`/l/blue-shield/${SHIELD}/checkout`);
    // Buying does not touch the cart here
    expect(removeFromCart).not.toHaveBeenCalled();
  });

  it('shows a sold item and a closed item as "Sold", with no "Buy now"', async () => {
    const { state } = await loadPageState({ cart: [SHIELD, HELMET, CLOSED], onSite });
    await renderPage(state);

    [rowOf('Silver helmet'), rowOf('Old mask')].forEach(row => {
      expect(within(row).getByTestId('cart-sold')).toHaveTextContent('Sold');
      expect(within(row).queryByRole('button', { name: /^Buy/ })).not.toBeInTheDocument();
      expect(within(row).getByRole('button', { name: /^Remove/ })).toBeInTheDocument();
    });
    // The one that can still be bought keeps its button
    expect(within(rowOf('Blue shield')).queryByTestId('cart-sold')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Buy/ })).toHaveLength(1);
  });

  it('sends the buyer to the item page when there is something to choose first', async () => {
    const { state } = await loadPageState({ cart: [BOTH_WAYS], onSite });
    const { setInitialValues } = await renderPage(state);

    const row = rowOf('Gold ring');
    expect(within(row).queryByRole('button', { name: /^Buy/ })).not.toBeInTheDocument();
    expect(within(row).getByRole('link', { name: 'Choose options for Gold ring' })).toHaveAttribute(
      'href',
      `/l/gold-ring/${BOTH_WAYS}`
    );
    expect(setInitialValues).not.toHaveBeenCalled();
  });

  it('offers no "Buy now" for the user’s own listing', async () => {
    const { state } = await loadPageState({ cart: [OWN], onSite });
    await renderPage(state);

    const row = rowOf('My own poster');
    expect(within(row).getByText('Your own listing')).toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: /^Buy/ })).not.toBeInTheDocument();
  });

  it('"Remove" takes that one item out of the cart', async () => {
    const { state } = await loadPageState({ cart: [SHIELD, CAPE], onSite });
    await renderPage(state);

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Remove Red cape from your cart' }));
    expect(removeFromCart).toHaveBeenCalledTimes(1);
    expect(removeFromCart).toHaveBeenCalledWith([CAPE]);
  });

  it('says how many items are gone for good and offers to take them out', async () => {
    const { state } = await loadPageState({ cart: [SHIELD, DELETED], onSite });
    await renderPage(state);

    expect(screen.getAllByTestId('cart-row')).toHaveLength(1);
    expect(screen.getByText('1 item in your cart is no longer available.')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Remove it from my cart' }));
    expect(removeFromCart).toHaveBeenCalledWith([DELETED]);
  });

  it('shows a friendly message when the cart is empty', async () => {
    const { state } = await loadPageState({ cart: [], onSite });
    await renderPage(state);

    expect(
      screen.getByRole('heading', { level: 2, name: 'Your cart is empty' })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Shop all' })).toHaveAttribute('href', '/s');
    expect(screen.queryByTestId('cart-row')).not.toBeInTheDocument();
    // The note about paying one at a time is always there
    expect(
      screen.getByText(
        "Each item is its own order, with its own shipping and its own charge. Items aren't reserved until you buy them."
      )
    ).toBeInTheDocument();
  });

  it('says so when the cart could not be loaded', async () => {
    const { state } = await loadPageState({ cart: [SHIELD], onSite, failQuery: true });
    await renderPage(state);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'We could not load your cart. Refresh the page to try again.'
    );
    expect(screen.queryByText('Your cart is empty')).not.toBeInTheDocument();
  });
  describe('for a visitor who is not signed in', () => {
    it('loads the cart kept in this browser, without reading any account', async () => {
      writeGuestCart([SHIELD, CAPE]);
      const { sdk, state } = await loadPageState({ cart: [], onSite, signedIn: false });

      expect(sdk.currentUser.show).not.toHaveBeenCalled();
      expect(sdk.listings.query).toHaveBeenCalledTimes(1);
      expect(sdk.listings.query.mock.calls[0][0].ids).toEqual([SHIELD, CAPE]);
      expect(state.CartPage.askedIds).toEqual([SHIELD, CAPE]);
    });

    it('shows the items with "Buy now", and a line saying the cart is kept in this browser', async () => {
      writeGuestCart([SHIELD, CAPE]);
      const { state } = await loadPageState({ cart: [], onSite, signedIn: false });
      await renderPage(state);

      expect(screen.getByText('2 items')).toBeInTheDocument();
      expect(screen.getAllByTestId('cart-row')).toHaveLength(2);
      expect(
        within(rowOf('Blue shield')).getByRole('button', { name: 'Buy now: Blue shield' })
      ).toBeInTheDocument();
      expect(screen.getByText(GUEST_NOTE)).toBeInTheDocument();
    });

    it('"Buy now" starts the same checkout as for a signed-in buyer', async () => {
      writeGuestCart([SHIELD]);
      const { state } = await loadPageState({ cart: [], onSite, signedIn: false });
      const { setInitialValues } = await renderPage(state);
      const user = userEvent.setup();
      await user.click(
        within(rowOf('Blue shield')).getByRole('button', { name: 'Buy now: Blue shield' })
      );

      expect(setInitialValues).toHaveBeenCalledTimes(1);
      expect(setInitialValues.mock.calls[0][0].listing.id.uuid).toEqual(SHIELD);
      expect(screen.getByTestId('where')).toHaveTextContent(`/l/blue-shield/${SHIELD}/checkout`);
    });

    it('shows "Loading your cart", not "empty", until the browser’s cart is read', async () => {
      // What the server sends: it cannot see the browser's cart
      const { state } = await loadPageState({ cart: [], onSite, signedIn: false });
      const serverState = { ...state, guestCart: { ids: [], loaded: false } };
      await renderPage(serverState);

      expect(screen.getByRole('status')).toHaveTextContent('Loading your cart');
      expect(screen.queryByText('Your cart is empty')).not.toBeInTheDocument();
    });

    it('shows the empty cart when the browser holds nothing', async () => {
      const { state } = await loadPageState({ cart: [], onSite, signedIn: false });
      await renderPage(state);
      expect(
        screen.getByRole('heading', { level: 2, name: 'Your cart is empty' })
      ).toBeInTheDocument();
    });
  });

  it('does not show the browser line to a signed-in buyer', async () => {
    const { state } = await loadPageState({ cart: [SHIELD], onSite });
    await renderPage(state);
    expect(screen.queryByText(GUEST_NOTE)).not.toBeInTheDocument();
  });
});

describe('CartPage: CapeSwap Bundle and save (22 features, 7)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    removeFromCart.mockImplementation(() => ({ type: 'test/removeFromCart' }));
  });
  const withBundles = state => ({
    ...state,
    capeswapFeatures22: {
      switches: { ...(state.capeswapFeatures22?.switches || {}), bundles: true },
    },
  });

  it('offers a seller’s items as one bundle and hands them all to one checkout', async () => {
    const { state } = await loadPageState({ cart: [RING, BOOK, SHIELD], onSite });
    const { setInitialValues } = await renderPage(withBundles(state));

    // Only the seller who offers bundles gets the offer
    expect(screen.getAllByTestId('cart-bundle')).toHaveLength(1);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'HeroDrop.bundle.cart.button' }));

    // The newest item is the order's own listing; the other rides along by its ID
    expect(setInitialValues).toHaveBeenCalledTimes(1);
    const [initialValues] = setInitialValues.mock.calls[0];
    expect(initialValues.listing.id.uuid).toEqual(BOOK);
    expect(initialValues.orderData).toEqual({
      quantity: 1,
      deliveryMethod: 'shipping',
      bundleListingIds: [RING],
    });
    expect(screen.getByTestId('where')).toHaveTextContent(`/l/bundle-book/${BOOK}/checkout`);
  });

  it('offers nothing while the feature is off, or with one item of that seller', async () => {
    const two = await loadPageState({ cart: [RING, BOOK], onSite });
    await renderPage({
      ...two.state,
      capeswapFeatures22: {
        switches: { ...(two.state.capeswapFeatures22?.switches || {}), bundles: false },
      },
    });
    expect(screen.queryByTestId('cart-bundle')).not.toBeInTheDocument();
  });

  it('offers nothing with a single item of the seller in the cart', async () => {
    const one = await loadPageState({ cart: [RING, SHIELD], onSite });
    await renderPage(withBundles(one.state));
    expect(screen.queryByTestId('cart-bundle')).not.toBeInTheDocument();
  });
});

describe('CartPage: while buying is closed (LAUNCH_MODE sellers_only)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    removeFromCart.mockImplementation(() => ({ type: 'test/removeFromCart' }));
  });
  const closed = state => ({
    ...state,
    capeswapLaunchMode: { launch: { mode: 'sellers_only', buyingOpens: '2027-01-20' } },
  });

  it('says when buying opens and offers no "Buy now"', async () => {
    const { state } = await loadPageState({ cart: [SHIELD], onSite });
    await renderPage(closed(state));

    expect(screen.getByRole('status')).toHaveTextContent('HeroDrop.launchMode.closed.title');
    const row = rowOf('Blue shield');
    expect(within(row).queryByRole('button', { name: /Buy now/ })).not.toBeInTheDocument();
    // The item stays in the cart, and can still be taken out
    expect(within(row).getByRole('button', { name: /Remove/ })).toBeInTheDocument();
  });

  it('says nothing about opening day when the cart is empty', async () => {
    const { state } = await loadPageState({ cart: [], onSite });
    await renderPage(closed(state));

    expect(
      screen.getByRole('heading', { level: 2, name: 'Your cart is empty' })
    ).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.launchMode.closed.title')).not.toBeInTheDocument();
  });

  it('offers no bundle checkout while buying is closed', async () => {
    const { state } = await loadPageState({ cart: [RING, BOOK], onSite });
    const withBundles = {
      ...closed(state),
      capeswapFeatures22: {
        switches: { ...(state.capeswapFeatures22?.switches || {}), bundles: true },
      },
    };
    await renderPage(withBundles);
    expect(screen.queryByTestId('cart-bundle')).not.toBeInTheDocument();
  });
});

describe('CartPage: CapeSwap Cart reminder email (22 features, 11)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    removeFromCart.mockImplementation(() => ({ type: 'test/removeFromCart' }));
  });

  it('tells a signed-in buyer about the one reminder email, with a link to the settings', async () => {
    const { state } = await loadPageState({ cart: [SHIELD], onSite });
    await renderPage(state);
    const note = await screen.findByTestId('cart-reminder-note');
    expect(note).toHaveTextContent('HeroDrop.cartReminder.cartNote');
  });

  it('says nothing while the feature is off', async () => {
    const { state } = await loadPageState({ cart: [SHIELD], onSite });
    await renderPage({
      ...state,
      capeswapFeatures22: { switches: { cartReminder: false } },
    });
    expect(screen.queryByTestId('cart-reminder-note')).not.toBeInTheDocument();
  });
});

// The server draws every page as signed out, and it cannot know what is in the cart, so it
// sends "Loading your cart". A signed-in browser already knows the member and their cart on its
// first draw, and that draw must be the same as the server's, or React throws the server's page
// away and draws it again (errors 418 and 423 in the browser console).
describe('CartPage: when the page wakes up in the browser', () => {
  const BUDGET_LINK = 'Set a monthly shelf budget';
  const EMPTY_TITLE = messages['HeroDrop.cart.page.empty.title'];
  const wakeMessages = { ...cartMessages, 'HeroDrop.firsts.budget.setLink': BUDGET_LINK };
  // Everything on the cart that is only for a signed-in member, switched on
  const switchedOn = {
    capeswapFirsts: { switches: { shelfBudget: true } },
    capeswapFeatures22: { switches: { cartReminder: true, bundles: true, shopSales: true } },
  };

  // What the server works out and hands to the browser: nobody signed in, no items, and the
  // cart kept in the browser not read (the server cannot read it)
  const serverState = async () => {
    const { state } = await loadPageState({ cart: [], onSite, signedIn: false });
    return { ...state, ...switchedOn, guestCart: { ids: [], loaded: false } };
  };
  // Before its first draw the browser asks who is signed in (src/index.js), so that draw
  // already has the member, with their cart and their shelf budget
  const signedIn = (state, cart, shelfBudget) => {
    const user = userWith(cart);
    const { profile } = user.attributes;
    const privateData = shelfBudget ? { ...profile.privateData, shelfBudget } : profile.privateData;
    return {
      ...state,
      auth: { ...state.auth, isAuthenticated: true },
      user: {
        ...state.user,
        currentUser: {
          ...user,
          attributes: { ...user.attributes, profile: { ...profile, privateData } },
        },
      },
    };
  };

  const page = state => (
    <TestProvider initialState={state} config={config} messages={wakeMessages}>
      <CartPage />
    </TestProvider>
  );
  const drawn = state => renderToString(page(state));

  // Here the server's draw is made where a browser window exists, so React warns that layout
  // effects do nothing on the server (the test set-up's own wrappers have some, and so has the
  // cart's `mounted`, which on the real server is a plain effect). That says nothing about the
  // page, so it is kept out of the test output. Anything else React complains about is kept,
  // and every test here expects none.
  let complaints;
  let consoleError;
  beforeEach(() => {
    window.localStorage.clear();
    removeFromCart.mockImplementation(() => ({ type: 'test/removeFromCart' }));
    complaints = [];
    consoleError = jest.spyOn(console, 'error').mockImplementation((...args) => {
      if (!String(args[0]).includes('useLayoutEffect does nothing on the server')) {
        complaints.push(args);
      }
    });
  });
  afterEach(() => {
    consoleError.mockRestore();
  });

  // The browser takes over the page the server drew
  const wakeUp = async browserState => {
    const container = document.createElement('div');
    container.innerHTML = drawn(await serverState());
    document.body.appendChild(container);
    const serverMain = container.querySelector('main');
    const recoverableErrors = [];
    let root;
    await act(async () => {
      root = hydrateRoot(container, page(browserState), {
        onRecoverableError: e => recoverableErrors.push(e),
      });
    });
    const close = () => {
      act(() => root.unmount());
      container.remove();
    };
    return { container, serverMain, recoverableErrors, close };
  };

  it('the server draws the browser line and "Loading your cart"', async () => {
    const onServer = drawn(await serverState());
    expect(onServer).toContain(GUEST_NOTE);
    expect(onServer).toContain('Loading your cart');
    expect(onServer).not.toContain(BUDGET_LINK);
    expect(onServer).not.toContain('cart-reminder-note');
    expect(complaints).toEqual([]);
  });

  it('first draws the page for a signed-in member exactly as the server drew it', async () => {
    const server = await serverState();
    const onServer = drawn(server);
    // With an item in the cart, with an empty cart, and with a shelf budget saved
    expect(drawn(signedIn(server, [SHIELD]))).toEqual(onServer);
    expect(drawn(signedIn(server, []))).toEqual(onServer);
    expect(drawn(signedIn(server, [SHIELD, CAPE], 30000))).toEqual(onServer);
    expect(complaints).toEqual([]);
  });

  it('keeps the server’s page for a signed-in member, then shows what is theirs', async () => {
    const server = await serverState();
    const view = await wakeUp(signedIn(server, [SHIELD]));
    expect(view.recoverableErrors).toEqual([]);
    expect(complaints).toEqual([]);
    // The very page the server drew is still there: nothing was drawn again
    expect(view.container.querySelector('main')).toBe(view.serverMain);
    const main = within(view.serverMain);
    expect(main.getByRole('heading', { level: 1, name: 'Your cart' })).toBeInTheDocument();
    // The member's own parts took the visitor's place
    expect(main.queryByText(GUEST_NOTE)).toBeNull();
    expect(main.getByRole('button', { name: BUDGET_LINK })).toBeInTheDocument();
    // The item is on its way (the page asks for it once it runs), so it still says loading
    expect(main.getByRole('status')).toHaveTextContent('Loading your cart');
    expect(main.queryByText(EMPTY_TITLE)).toBeNull();
    view.close();
  });

  it('keeps the server’s page for a signed-in member with an empty cart', async () => {
    const server = await serverState();
    const view = await wakeUp(signedIn(server, []));
    expect(view.recoverableErrors).toEqual([]);
    expect(complaints).toEqual([]);
    expect(view.container.querySelector('main')).toBe(view.serverMain);
    const main = within(view.serverMain);
    expect(main.queryByText(GUEST_NOTE)).toBeNull();
    expect(main.getByRole('button', { name: BUDGET_LINK })).toBeInTheDocument();
    expect(main.getByText(EMPTY_TITLE)).toBeInTheDocument();
    expect(main.queryByRole('status')).toBeNull();
    view.close();
  });

  it('keeps the server’s page for a visitor who is not signed in, with the browser line', async () => {
    const server = await serverState();
    const view = await wakeUp(server);
    expect(view.recoverableErrors).toEqual([]);
    expect(complaints).toEqual([]);
    expect(view.container.querySelector('main')).toBe(view.serverMain);
    const main = within(view.serverMain);
    expect(main.getByText(GUEST_NOTE)).toBeInTheDocument();
    expect(main.queryByRole('button', { name: BUDGET_LINK })).toBeNull();
    expect(main.getByRole('status')).toHaveTextContent('Loading your cart');
    view.close();
  });

  it('opened from another page, never puts the visitor’s parts on a member’s screen', async () => {
    const { state } = await loadPageState({ cart: [SHIELD], onSite });
    const container = document.createElement('div');
    document.body.appendChild(container);
    // Outside the test tools' "act", so the page is looked at the moment React has put it
    // there, which is what the browser paints first. No later redraw has run yet.
    const actEnvironment = global.IS_REACT_ACT_ENVIRONMENT;
    global.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      const root = createRoot(container);
      flushSync(() => root.render(page({ ...state, ...switchedOn })));
      expect(container).not.toHaveTextContent(GUEST_NOTE);
      const main = within(container.querySelector('main'));
      expect(main.getByRole('button', { name: BUDGET_LINK })).toBeInTheDocument();
      expect(main.getByTestId('cart-reminder-note')).toBeInTheDocument();
      expect(main.getAllByTestId('cart-row')).toHaveLength(1);
      expect(main.queryByRole('status')).toBeNull();
      flushSync(() => root.unmount());
    } finally {
      global.IS_REACT_ACT_ENVIRONMENT = actEnvironment;
      container.remove();
    }
    expect(complaints).toEqual([]);
  });
});
