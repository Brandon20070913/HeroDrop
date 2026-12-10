import configureStore from '../store';
import { types as sdkTypes } from '../util/sdkLoader';
import {
  createListing,
  createStock,
  createTransaction,
  createTxTransition,
  createUser,
} from '../util/testData';
import { MAX_CART_ITEMS } from '../util/heroDropCart';
import { readGuestCart, writeGuestCart } from '../util/heroDropGuestCart';
import { transitions } from '../transactions/transactionProcessPurchase';

import { clearCurrentUser } from './user.duck';
import { selectFavoriteIds, toggleFavorite } from './favorites.duck';
import {
  CART_ERROR_LIMIT,
  CART_ERROR_SAVE,
  addToCart,
  mergeGuestCart,
  removeBoughtItemFromCart,
  removeFromCart,
  selectCartCount,
  selectCartError,
  selectCartIds,
  selectIsInCart,
} from './cart.duck';

// The duck writes a failed save to the log. Keep the test output clean.
jest.mock('../util/log');

const { UUID } = sdkTypes;

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';

const manyIds = count =>
  Array.from({ length: count }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);

const userWith = privateData => ({
  id: new UUID('buyer-1'),
  type: 'currentUser',
  attributes: { banned: false, deleted: false, profile: { displayName: 'Test', privateData } },
});

// A "Buy now" listing with its seller and its stock, as the item page holds it
const listing = (id, { seller = 'seller-1', stock = 1, ...attributes } = {}) =>
  createListing(
    id,
    {
      publicData: {
        listingType: 'one-item',
        transactionProcessAlias: 'default-purchase/release-1',
        unitType: 'item',
        shippingEnabled: true,
      },
      ...attributes,
    },
    { author: createUser(seller), currentStock: createStock(`stock-${id}`, { quantity: stock }) }
  );

// A stand-in for Sharetribe. "account" is what the user's account holds on the server.
// A save can be held back ("holdSaves") to let two saves be on their way at the same moment.
const makeSdk = account => {
  const calls = [];
  const held = [];
  const answer = () => ({ data: { data: userWith({ ...account.privateData }), included: [] } });
  return {
    calls,
    held,
    currentUser: {
      show: jest.fn(() => {
        calls.push('show');
        return Promise.resolve(answer());
      }),
      updateProfile: jest.fn(body => {
        calls.push('update');
        if (account.failNextSave) {
          return Promise.reject(new Error('The save failed'));
        }
        account.privateData = { ...account.privateData, ...body.privateData };
        const response = answer();
        if (account.holdSaves) {
          return new Promise(resolve => held.push(() => resolve(response)));
        }
        return Promise.resolve(response);
      }),
    },
  };
};

// A store with a signed-in user. "inStore" is the cart the site loaded with the page,
// "onAccount" is what the account really holds (they differ when another device added something).
const setup = ({ inStore = [], onAccount = inStore, otherPrivateData = {} } = {}) => {
  const account = { privateData: { ...otherPrivateData, cart: onAccount } };
  const sdk = makeSdk(account);
  const base = configureStore({}).getState();
  const store = configureStore({
    initialState: {
      ...base,
      auth: { ...base.auth, isAuthenticated: true },
      user: { ...base.user, currentUser: userWith({ ...otherPrivateData, cart: inStore }) },
    },
    sdk,
  });
  return { store, sdk, account };
};

describe('cart duck', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('shows the item in the cart at once, then saves the list on the account', async () => {
    const { store, sdk, account } = setup();
    const saving = store.dispatch(addToCart(listing(A)));

    // Before Sharetribe has answered
    expect(selectIsInCart(store.getState(), A)).toBe(true);
    expect(selectCartCount(store.getState())).toEqual(1);

    await saving;
    expect(sdk.currentUser.updateProfile).toHaveBeenCalledTimes(1);
    expect(sdk.currentUser.updateProfile).toHaveBeenCalledWith(
      { privateData: { cart: [A] } },
      { expand: true }
    );
    expect(account.privateData.cart).toEqual([A]);
    expect(selectCartIds(store.getState())).toEqual([A]);
    expect(store.getState().cart).toEqual({ queue: [], saveInProgress: false, error: null });
  });

  it('writes only the "cart" key and leaves the favorites and the rest alone', async () => {
    const { store, sdk, account } = setup({
      otherPrivateData: { favorites: [C], somethingElse: 'keep me' },
    });
    await store.dispatch(addToCart(listing(A)));

    const [body] = sdk.currentUser.updateProfile.mock.calls[0];
    expect(Object.keys(body)).toEqual(['privateData']);
    expect(Object.keys(body.privateData)).toEqual(['cart']);
    expect(account.privateData.favorites).toEqual([C]);
    expect(account.privateData.somethingElse).toEqual('keep me');
    expect(selectFavoriteIds(store.getState())).toEqual([C]);
  });

  it('does not add the same item twice', async () => {
    const { store, sdk } = setup({ inStore: [A] });
    await store.dispatch(addToCart(listing(A)));
    expect(sdk.calls).toEqual([]);
    expect(selectCartIds(store.getState())).toEqual([A]);
  });

  it('does not add the user’s own listing', async () => {
    const { store, sdk } = setup();
    await store.dispatch(addToCart(listing(A, { seller: 'buyer-1' })));
    expect(sdk.calls).toEqual([]);
    expect(selectCartIds(store.getState())).toEqual([]);
  });

  it('does not add a listing that sold or was closed, or one without a seller', async () => {
    const { store, sdk } = setup();
    await store.dispatch(addToCart(listing(A, { stock: 0 })));
    await store.dispatch(addToCart(listing(B, { state: 'closed' })));
    await store.dispatch(addToCart(createListing(C)));
    await store.dispatch(addToCart(null));
    expect(sdk.calls).toEqual([]);
    expect(selectCartIds(store.getState())).toEqual([]);
  });

  it('does nothing while the signed-in user’s data is still on its way', async () => {
    const { store, sdk } = setup();
    store.dispatch(clearCurrentUser());
    await store.dispatch(addToCart(listing(A)));
    expect(sdk.calls).toEqual([]);
  });

  it('holds 50 items at most and says so', async () => {
    const full = manyIds(MAX_CART_ITEMS);
    const { store, sdk } = setup({ inStore: full });
    await store.dispatch(addToCart(listing(A)));

    expect(MAX_CART_ITEMS).toEqual(50);
    expect(sdk.calls).toEqual([]);
    expect(selectIsInCart(store.getState(), A)).toBe(false);
    expect(selectCartError(store.getState())).toEqual({ listingId: A, type: CART_ERROR_LIMIT });

    // Taking one out still works when the cart is full
    await store.dispatch(removeFromCart([full[0]]));
    expect(selectCartCount(store.getState())).toEqual(MAX_CART_ITEMS - 1);
  });

  it('says so when the cart filled up on another device', async () => {
    const full = manyIds(MAX_CART_ITEMS);
    const { store, account } = setup({ inStore: [], onAccount: full });
    await store.dispatch(addToCart(listing(A)));

    expect(account.privateData.cart).toEqual(full);
    expect(selectIsInCart(store.getState(), A)).toBe(false);
    expect(selectCartError(store.getState())).toEqual({ listingId: A, type: CART_ERROR_LIMIT });
  });

  it('keeps an item that was added on another device in the meantime', async () => {
    // The page was loaded with [A]. Since then the phone added C.
    const { store, account } = setup({ inStore: [A], onAccount: [A, C] });
    await store.dispatch(addToCart(listing(B)));

    expect(account.privateData.cart).toEqual([A, C, B]);
    expect(selectCartIds(store.getState())).toEqual([A, C, B]);
  });

  it('takes items out of the cart', async () => {
    const { store, sdk, account } = setup({ inStore: [A, B, C] });
    const saving = store.dispatch(removeFromCart([A, C, 'not-an-id']));

    // Gone from the page at once
    expect(selectCartIds(store.getState())).toEqual([B]);

    await saving;
    expect(sdk.currentUser.updateProfile).toHaveBeenCalledTimes(1);
    expect(account.privateData.cart).toEqual([B]);
  });

  it('puts the item back and keeps an error when the save fails', async () => {
    const { store, account } = setup({ inStore: [A, B] });
    account.failNextSave = true;
    await store.dispatch(removeFromCart([A]));

    expect(selectCartIds(store.getState())).toEqual([A, B]);
    expect(selectCartError(store.getState())).toEqual({ listingId: A, type: CART_ERROR_SAVE });
    expect(store.getState().cart.saveInProgress).toBe(false);
  });

  it('a cart save and a favorites save at the same moment do not undo each other', async () => {
    const { store, sdk, account } = setup();
    account.holdSaves = true;

    // Both are clicked before Sharetribe has answered either
    const cartSave = store.dispatch(addToCart(listing(A)));
    const heartSave = store.dispatch(toggleFavorite(B));
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(sdk.held).toHaveLength(2);

    // The answers arrive the other way round: the newer one first, the older one last.
    // The older answer was made before the heart was saved, so it knows nothing of it.
    account.holdSaves = false;
    sdk.held[1]();
    await heartSave;
    sdk.held[0]();
    await cartSave;

    expect(account.privateData).toEqual({ cart: [A], favorites: [B] });
    expect(selectCartIds(store.getState())).toEqual([A]);
    expect(selectFavoriteIds(store.getState())).toEqual([B]);
  });

  it('shows an empty cart after signing out', async () => {
    const { store } = setup({ inStore: [A] });
    store.dispatch(clearCurrentUser());
    expect(selectCartIds(store.getState())).toEqual([]);
    expect(selectCartCount(store.getState())).toEqual(0);
  });

  describe('removeBoughtItemFromCart', () => {
    const order = ({ id, paidAt = new Date(), customer = 'buyer-1', listingId = A }) =>
      createTransaction({
        id,
        customer: createUser(customer),
        provider: createUser('seller-1'),
        listing: createListing(listingId),
        transitions: [
          createTxTransition({ createdAt: paidAt, transition: transitions.REQUEST_PAYMENT }),
          createTxTransition({ createdAt: paidAt, transition: transitions.CONFIRM_PAYMENT }),
        ],
      });

    it('takes the item the buyer has just paid for out of the cart', async () => {
      const { store, account } = setup({ inStore: [A, B] });
      await store.dispatch(removeBoughtItemFromCart(order({ id: 'order-just-paid' })));

      expect(account.privateData.cart).toEqual([B]);
      expect(selectCartIds(store.getState())).toEqual([B]);
    });

    it('CapeSwap bundles: takes every item of a bundle out of the cart', async () => {
      const { store, account } = setup({ inStore: [A, B, C] });
      const bundle = order({ id: 'order-bundle' });
      bundle.attributes.lineItems = [
        { code: 'line-item/item', reversal: false },
        { code: `line-item/bundle-item-${B}`, reversal: false },
      ];
      await store.dispatch(removeBoughtItemFromCart(bundle));
      expect(account.privateData.cart).toEqual([C]);
    });

    it('does it once per order: an item put back in the cart stays there', async () => {
      const { store, sdk, account } = setup({ inStore: [A] });
      const paidOrder = order({ id: 'order-once' });
      await store.dispatch(removeBoughtItemFromCart(paidOrder));
      expect(account.privateData.cart).toEqual([]);

      await store.dispatch(addToCart(listing(A)));
      expect(account.privateData.cart).toEqual([A]);

      // The buyer opens the same order page again
      const callsBefore = sdk.calls.length;
      await store.dispatch(removeBoughtItemFromCart(paidOrder));
      expect(sdk.calls.length).toEqual(callsBefore);
      expect(account.privateData.cart).toEqual([A]);
    });

    it('leaves the cart alone for an old order', async () => {
      const { store, sdk } = setup({ inStore: [A] });
      const lastWeek = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      await store.dispatch(removeBoughtItemFromCart(order({ id: 'order-old', paidAt: lastWeek })));
      expect(sdk.calls).toEqual([]);
      expect(selectCartIds(store.getState())).toEqual([A]);
    });

    it('leaves the cart alone on someone else’s order (the seller’s view of a sale)', async () => {
      const { store, sdk } = setup({ inStore: [A] });
      await store.dispatch(
        removeBoughtItemFromCart(order({ id: 'order-sale', customer: 'another-buyer' }))
      );
      expect(sdk.calls).toEqual([]);
      expect(selectCartIds(store.getState())).toEqual([A]);
    });

    it('makes no call when the bought item was not in the cart', async () => {
      const { store, sdk } = setup({ inStore: [B] });
      await store.dispatch(removeBoughtItemFromCart(order({ id: 'order-not-in-cart' })));
      expect(sdk.calls).toEqual([]);
      expect(selectCartIds(store.getState())).toEqual([B]);
    });
  });
  describe('a visitor who is not signed in', () => {
    const setupGuest = () => {
      const sdk = makeSdk({ privateData: {} });
      const base = configureStore({}).getState();
      const store = configureStore({
        initialState: {
          ...base,
          auth: { ...base.auth, isAuthenticated: false },
          user: { ...base.user, currentUser: null },
        },
        sdk,
      });
      return { store, sdk };
    };

    it('keeps an added item in this browser and makes no call', async () => {
      const { store, sdk } = setupGuest();
      await store.dispatch(addToCart(listing(A)));
      await store.dispatch(addToCart(listing(B)));

      expect(readGuestCart()).toEqual([A, B]);
      expect(selectCartIds(store.getState())).toEqual([A, B]);
      expect(selectCartCount(store.getState())).toEqual(2);
      expect(selectIsInCart(store.getState(), A)).toBe(true);
      expect(selectIsInCart(store.getState(), C)).toBe(false);
      expect(sdk.calls).toEqual([]);
    });

    it('does not add the same item twice, or one that sold', async () => {
      const { store } = setupGuest();
      await store.dispatch(addToCart(listing(A)));
      await store.dispatch(addToCart(listing(A)));
      await store.dispatch(addToCart(listing(B, { stock: 0 })));
      expect(readGuestCart()).toEqual([A]);
    });

    it('holds 50 items at most and says so', async () => {
      writeGuestCart(manyIds(MAX_CART_ITEMS));
      const { store } = setupGuest();
      await store.dispatch(addToCart(listing(A)));

      expect(readGuestCart()).toHaveLength(MAX_CART_ITEMS);
      expect(readGuestCart()).not.toContain(A);
      expect(selectCartError(store.getState())).toEqual({ listingId: A, type: CART_ERROR_LIMIT });
    });

    it('takes items out of the browser’s cart', async () => {
      writeGuestCart([A, B, C]);
      const { store, sdk } = setupGuest();
      await store.dispatch(removeFromCart([B]));
      expect(readGuestCart()).toEqual([A, C]);
      expect(selectCartIds(store.getState())).toEqual([A, C]);
      expect(sdk.calls).toEqual([]);
    });

    it('ignores anything in the browser that is not a listing ID', () => {
      window.localStorage.setItem('herodrop.guestCart', JSON.stringify([A, 'not-an-id', 7, A]));
      expect(readGuestCart()).toEqual([A]);
      window.localStorage.setItem('herodrop.guestCart', '{broken');
      expect(readGuestCart()).toEqual([]);
    });
  });

  describe('mergeGuestCart: logging in or signing up with items in the browser’s cart', () => {
    it('moves both items into the account’s cart and empties the browser’s cart', async () => {
      writeGuestCart([A, B]);
      const { store, account } = setup({ inStore: [] });
      await store.dispatch(mergeGuestCart());

      expect(account.privateData.cart).toEqual([A, B]);
      expect(selectCartIds(store.getState())).toEqual([A, B]);
      expect(readGuestCart()).toEqual([]);
    });

    it('keeps what the account had, and an item that is in both carts only once', async () => {
      writeGuestCart([A, B]);
      const { store, account } = setup({ inStore: [C, A] });
      await store.dispatch(mergeGuestCart());

      expect(account.privateData.cart).toEqual([C, A, B]);
      expect(readGuestCart()).toEqual([]);
    });

    it('writes only the "cart" key and leaves the favorites alone', async () => {
      writeGuestCart([A]);
      const { store, sdk } = setup({ otherPrivateData: { favorites: [C] } });
      await store.dispatch(mergeGuestCart());

      sdk.currentUser.updateProfile.mock.calls.forEach(([body]) => {
        expect(Object.keys(body.privateData)).toEqual(['cart']);
      });
    });

    it('keeps the items in the browser when the save fails, to move them next time', async () => {
      writeGuestCart([A, B]);
      const { store, account } = setup({ inStore: [] });
      account.failNextSave = true;
      await store.dispatch(mergeGuestCart());

      expect(readGuestCart()).toEqual([A, B]);
      expect(selectCartError(store.getState())?.type).toEqual(CART_ERROR_SAVE);

      account.failNextSave = false;
      await store.dispatch(mergeGuestCart());
      expect(account.privateData.cart).toEqual([A, B]);
      expect(readGuestCart()).toEqual([]);
    });

    it('drops what does not fit in a full account cart, without an error', async () => {
      writeGuestCart([A]);
      const full = manyIds(MAX_CART_ITEMS);
      const { store, sdk } = setup({ inStore: full });
      await store.dispatch(mergeGuestCart());

      expect(sdk.calls).toEqual([]);
      expect(readGuestCart()).toEqual([]);
      expect(selectCartError(store.getState())).toBeNull();
    });

    it('makes no call when the browser’s cart is empty: a signed-in buyer sees no change', async () => {
      const { store, sdk } = setup({ inStore: [A] });
      await store.dispatch(mergeGuestCart());
      expect(sdk.calls).toEqual([]);
      expect(selectCartIds(store.getState())).toEqual([A]);
    });

    it('does nothing while nobody is signed in', async () => {
      writeGuestCart([A]);
      const { store, sdk } = setup();
      store.dispatch(clearCurrentUser());
      await store.dispatch(mergeGuestCart());
      expect(sdk.calls).toEqual([]);
      expect(readGuestCart()).toEqual([A]);
    });
  });
});
