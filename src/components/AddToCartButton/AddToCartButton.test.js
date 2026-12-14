import React from 'react';
import '@testing-library/jest-dom';
import { Provider } from 'react-redux';
import { MemoryRouter, useLocation } from 'react-router-dom';

import configureStore from '../../store';
import { IntlProvider } from '../../util/reactIntl';
import { types as sdkTypes } from '../../util/sdkLoader';
import { createListing, createStock, createUser } from '../../util/testData';
import { getRouteConfiguration, testingLibrary } from '../../util/testHelpers';
import { RouteConfigurationProvider } from '../../context/routeConfigurationContext';
import { readGuestCart, writeGuestCart } from '../../util/heroDropGuestCart';
import messages from '../../translations/en.json';

import GuestCartKeeper from '../GuestCartKeeper/GuestCartKeeper';
import AddToCartButton from './AddToCartButton';

// A failed save is written to the log. Keep the test output clean.
jest.mock('../../util/log');

const { render, screen, userEvent, waitFor } = testingLibrary;
const { UUID } = sdkTypes;

const A = '11111111-1111-4111-8111-111111111111';
const PAGE = '/l/red-cape/11111111-1111-4111-8111-111111111111?from=home#top';

const manyIds = count =>
  Array.from({ length: count }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);

const userWith = cart => ({
  id: new UUID('buyer-1'),
  type: 'currentUser',
  attributes: { banned: false, deleted: false, profile: { privateData: { cart } } },
});

// A "Buy now" listing with its seller and its stock, as the item page holds it
const listing = ({ seller = 'seller-1', stock = 1, ...attributes } = {}) =>
  createListing(
    A,
    {
      title: 'Red cape',
      publicData: {
        listingType: 'one-item',
        transactionProcessAlias: 'default-purchase/release-1',
        unitType: 'item',
        shippingEnabled: true,
      },
      ...attributes,
    },
    { author: createUser(seller), currentStock: createStock('stock-1', { quantity: stock }) }
  );

// A stand-in for Sharetribe that remembers the cart
const makeSdk = ({ cart = [], fail = false } = {}) => {
  const account = { cart };
  const answer = () => ({ data: { data: userWith(account.cart), included: [] } });
  return {
    currentUser: {
      show: jest.fn(() => Promise.resolve(answer())),
      updateProfile: jest.fn(body => {
        if (fail) {
          return Promise.reject(new Error('The save failed'));
        }
        account.cart = body.privateData.cart;
        return Promise.resolve(answer());
      }),
    },
  };
};

// Shows where the visitor is, and the page they would come back to after signing in
const WhereAmI = () => {
  const location = useLocation();
  return (
    <p data-testid="where">
      {location.pathname}
      {location.search}
      {location.hash}
      {location.state?.from ? ` from ${location.state.from}` : ''}
    </p>
  );
};

const setup = ({ signedIn = true, cart = [], fail = false, item = listing() } = {}) => {
  const sdk = makeSdk({ cart, fail });
  const base = configureStore({}).getState();
  const store = configureStore({
    initialState: {
      ...base,
      auth: { ...base.auth, isAuthenticated: signedIn },
      user: { ...base.user, currentUser: signedIn ? userWith(cart) : null },
    },
    sdk,
  });
  const result = render(
    <RouteConfigurationProvider value={getRouteConfiguration()}>
      <IntlProvider locale="en" messages={messages} textComponent="span">
        <Provider store={store}>
          <MemoryRouter initialEntries={[PAGE]}>
            <AddToCartButton listing={item} />
            <WhereAmI />
          </MemoryRouter>
          <GuestCartKeeper />
        </Provider>
      </IntlProvider>
    </RouteConfigurationProvider>
  );
  return { sdk, store, ...result };
};

describe('AddToCartButton', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('is a button that says "Add to cart"', () => {
    setup();
    expect(screen.getByRole('button', { name: 'Add to cart' })).toHaveAttribute('type', 'button');
    expect(screen.queryByTestId('in-cart')).not.toBeInTheDocument();
  });

  it('adds the listing on a click, then says "In cart" with a link to the cart', async () => {
    const { sdk } = setup();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Add to cart' }));

    await waitFor(() => expect(sdk.currentUser.updateProfile).toHaveBeenCalledTimes(1));
    expect(sdk.currentUser.updateProfile).toHaveBeenCalledWith(
      { privateData: { cart: [A] } },
      { expand: true }
    );
    expect(screen.getByTestId('in-cart')).toHaveTextContent('In cart');
    expect(screen.getByRole('link', { name: 'View cart ›' })).toHaveAttribute('href', '/cart');
    expect(screen.queryByRole('button', { name: 'Add to cart' })).not.toBeInTheDocument();
    // The visitor stays on the item page
    expect(screen.getByTestId('where')).toHaveTextContent(PAGE);
  });

  it('says "In cart" from the start for a listing that is in the cart already', () => {
    setup({ cart: [A] });
    expect(screen.getByTestId('in-cart')).toHaveTextContent('In cart');
    expect(screen.getByRole('link', { name: 'View cart ›' })).toBeInTheDocument();
  });

  it('works with the keyboard', async () => {
    const { sdk } = setup();
    const user = userEvent.setup();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Add to cart' })).toHaveFocus();
    await user.keyboard('{Enter}');

    await waitFor(() => expect(sdk.currentUser.updateProfile).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('in-cart')).toBeInTheDocument();
  });

  it('keeps the item in this browser for a signed-out visitor, who stays on the page', async () => {
    const { sdk } = setup({ signedIn: false });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Add to cart' }));

    expect(screen.getByTestId('in-cart')).toHaveTextContent('In cart');
    expect(screen.getByRole('link', { name: 'View cart ›' })).toHaveAttribute('href', '/cart');
    expect(readGuestCart()).toEqual([A]);
    expect(screen.getByTestId('where')).toHaveTextContent(PAGE);
    expect(screen.getByTestId('where')).not.toHaveTextContent('/login');
    // Nothing is sent anywhere
    expect(sdk.currentUser.show).not.toHaveBeenCalled();
    expect(sdk.currentUser.updateProfile).not.toHaveBeenCalled();
  });

  it('says "In cart" to a signed-out visitor who added the item earlier', () => {
    writeGuestCart([A]);
    setup({ signedIn: false });
    expect(screen.getByTestId('in-cart')).toHaveTextContent('In cart');
  });

  it('is left out for the visitor’s own listing', () => {
    const { container } = setup({ item: listing({ seller: 'buyer-1' }) });
    expect(container.querySelector('button')).toBeNull();
    expect(screen.queryByTestId('in-cart')).not.toBeInTheDocument();
  });

  it('is left out for a listing that sold or was closed', () => {
    const sold = setup({ item: listing({ stock: 0 }) });
    expect(sold.container.querySelector('button')).toBeNull();
    sold.unmount();

    const closed = setup({ item: listing({ state: 'closed' }) });
    expect(closed.container.querySelector('button')).toBeNull();
  });

  it('still shows "In cart" and the link for a sold listing that is in the cart', () => {
    setup({ cart: [A], item: listing({ stock: 0 }) });
    expect(screen.getByTestId('in-cart')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View cart ›' })).toBeInTheDocument();
  });

  it('says so when the cart is full', async () => {
    const { sdk } = setup({ cart: manyIds(50) });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Add to cart' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your cart is full. It holds up to 50 items.'
    );
    expect(sdk.currentUser.updateProfile).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Add to cart' })).toBeInTheDocument();
  });

  it('says so when a signed-out visitor’s cart is full', async () => {
    writeGuestCart(manyIds(50));
    setup({ signedIn: false });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Add to cart' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your cart is full. It holds up to 50 items.'
    );
    expect(readGuestCart()).toHaveLength(50);
    expect(readGuestCart()).not.toContain(A);
  });

  it('goes back to "Add to cart" and says so when the save fails', async () => {
    setup({ fail: true });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Add to cart' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We could not update your cart. Try again.'
    );
    expect(screen.getByRole('button', { name: 'Add to cart' })).toBeInTheDocument();
    expect(screen.queryByTestId('in-cart')).not.toBeInTheDocument();
  });

  it('draws nothing without a listing', () => {
    const { container } = setup({ item: null });
    expect(container.querySelector('button')).toBeNull();
  });

  // User friction #10: the server draws the page without knowing who is looking. It keeps the
  // button's place, so the page doesn't jump when the button appears.
  describe('before the page knows who is looking', () => {
    const { renderToString } = require('react-dom/server');
    const drawOnServer = item => {
      const base = configureStore({}).getState();
      const store = configureStore({ initialState: base });
      return renderToString(
        <RouteConfigurationProvider value={getRouteConfiguration()}>
          <IntlProvider locale="en" messages={messages} textComponent="span">
            <Provider store={store}>
              <MemoryRouter initialEntries={[PAGE]}>
                <AddToCartButton listing={item} />
              </MemoryRouter>
            </Provider>
          </IntlProvider>
        </RouteConfigurationProvider>
      );
    };

    it('keeps an empty place the size of the button, hidden from screen readers', () => {
      const html = drawOnServer(listing());
      expect(html).toContain('data-testid="add-to-cart-placeholder"');
      expect(html).toContain('aria-hidden="true"');
      expect(html).not.toContain('Add to cart');
    });

    it('keeps no place for a listing that can’t be added', () => {
      expect(drawOnServer(listing({ stock: 0 }))).toBe('');
      expect(drawOnServer(listing({ state: 'closed' }))).toBe('');
    });

    it('swaps the place for the button once the page has loaded', () => {
      setup();
      expect(screen.queryByTestId('add-to-cart-placeholder')).toBeNull();
      expect(screen.getByRole('button', { name: 'Add to cart' })).toBeInTheDocument();
    });
  });
});
