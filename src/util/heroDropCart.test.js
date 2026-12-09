import { types as sdkTypes } from './sdkLoader';
import {
  createListing,
  createStock,
  createTransaction,
  createTxTransition,
  createUser,
} from './testData';
import { transitions } from '../transactions/transactionProcessPurchase';
import {
  MAX_CART_ITEMS,
  canBeAddedToCart,
  cartIdsOf,
  getDirectBuyValues,
  groupCartBySeller,
  isListingGone,
  justBoughtListingId,
  sellerGroupTotals,
} from './heroDropCart';

const { Money, UUID } = sdkTypes;

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
const D = '44444444-4444-4444-8444-444444444444';

const manyIds = count =>
  Array.from({ length: count }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);

// The site's settings, as far as the cart reads them
const config = {
  currency: 'USD',
  listing: {
    listingTypes: [
      { listingType: 'one-item', stockType: 'oneItem' },
      { listingType: 'many-items', stockType: 'multipleItems' },
      { listingType: 'no-delivery', defaultListingFields: { shipping: false, pickup: false } },
    ],
  },
};

// A "Buy now" listing with its seller and its stock put together, as the pages hold it
const buyNowListing = ({
  id = A,
  stock = 1,
  seller = 'seller-1',
  publicData = {},
  ...attributes
}) =>
  createListing(
    id,
    {
      publicData: {
        listingType: 'one-item',
        transactionProcessAlias: 'default-purchase/release-1',
        unitType: 'item',
        shippingEnabled: true,
        ...publicData,
      },
      ...attributes,
    },
    {
      author: createUser(seller),
      ...(stock == null ? {} : { currentStock: createStock(`stock-${id}`, { quantity: stock }) }),
    }
  );

describe('heroDropCart', () => {
  it('holds 50 items at most', () => {
    expect(MAX_CART_ITEMS).toEqual(50);
  });

  describe('cartIdsOf', () => {
    const userWith = cart => ({ attributes: { profile: { privateData: { cart } } } });

    it('reads the list from the "cart" key of the private data', () => {
      expect(cartIdsOf(userWith([A, B]))).toEqual([A, B]);
    });

    it('never trusts the list as it comes', () => {
      expect(cartIdsOf(userWith(['junk', 7, null, A, A.toUpperCase(), { id: B }]))).toEqual([A]);
      expect(cartIdsOf(userWith('not a list'))).toEqual([]);
      expect(cartIdsOf(null)).toEqual([]);
    });

    it('keeps the 50 newest when the list is too long', () => {
      const ids = manyIds(60);
      expect(cartIdsOf(userWith(ids))).toEqual(ids.slice(10));
    });
  });

  describe('isListingGone', () => {
    it('is false for a listing that can be bought', () => {
      expect(isListingGone(buyNowListing({}))).toBe(false);
    });

    it('is true for a listing with no stock left', () => {
      expect(isListingGone(buyNowListing({ stock: 0 }))).toBe(true);
    });

    it('is true for a listing its seller closed, or one that was deleted', () => {
      expect(isListingGone(buyNowListing({ state: 'closed' }))).toBe(true);
      expect(isListingGone(buyNowListing({ deleted: true }))).toBe(true);
      expect(isListingGone(null)).toBe(true);
    });
  });

  describe('canBeAddedToCart', () => {
    it('is true for a published "Buy now" listing with stock', () => {
      expect(canBeAddedToCart(buyNowListing({}))).toBe(true);
    });

    it('is false for a sold or closed listing', () => {
      expect(canBeAddedToCart(buyNowListing({ stock: 0 }))).toBe(false);
      expect(canBeAddedToCart(buyNowListing({ state: 'closed' }))).toBe(false);
    });

    it('is false while the stock is not known', () => {
      expect(canBeAddedToCart(buyNowListing({ stock: null }))).toBe(false);
    });

    it('is false for a listing that is not a "Buy now" listing', () => {
      const booking = buyNowListing({
        publicData: { transactionProcessAlias: 'default-booking/release-1', unitType: 'day' },
      });
      const inquiry = buyNowListing({
        publicData: { transactionProcessAlias: 'default-inquiry/release-1', unitType: 'inquiry' },
      });
      expect(canBeAddedToCart(booking)).toBe(false);
      expect(canBeAddedToCart(inquiry)).toBe(false);
    });
  });

  describe('getDirectBuyValues', () => {
    it('sends one item with shipping, like the item page form does', () => {
      expect(getDirectBuyValues(buyNowListing({}), config)).toEqual({
        quantity: '1',
        deliveryMethod: 'shipping',
      });
    });

    it('sends pickup for a pickup-only listing', () => {
      const listing = buyNowListing({
        publicData: { shippingEnabled: false, pickupEnabled: true },
      });
      expect(getDirectBuyValues(listing, config)).toEqual({
        quantity: '1',
        deliveryMethod: 'pickup',
      });
    });

    it('sends "none" when the listing type has no delivery choice at all', () => {
      const listing = buyNowListing({
        publicData: { listingType: 'no-delivery', shippingEnabled: false },
      });
      expect(getDirectBuyValues(listing, config)).toEqual({
        quantity: '1',
        deliveryMethod: 'none',
      });
    });

    it('sends one item when a one-item listing has more than one in stock', () => {
      expect(getDirectBuyValues(buyNowListing({ stock: 5 }), config)).toEqual({
        quantity: '1',
        deliveryMethod: 'shipping',
      });
    });

    it('sends one item when a many-items listing has one left', () => {
      const listing = buyNowListing({ stock: 1, publicData: { listingType: 'many-items' } });
      expect(getDirectBuyValues(listing, config)).toEqual({
        quantity: '1',
        deliveryMethod: 'shipping',
      });
    });

    it('is null when the buyer has to choose how many', () => {
      const listing = buyNowListing({ stock: 5, publicData: { listingType: 'many-items' } });
      expect(getDirectBuyValues(listing, config)).toBeNull();
    });

    it('is null when the buyer has to choose between shipping and pickup', () => {
      const listing = buyNowListing({ publicData: { shippingEnabled: true, pickupEnabled: true } });
      expect(getDirectBuyValues(listing, config)).toBeNull();
    });

    it('is null when the listing has no delivery method set', () => {
      const listing = buyNowListing({ publicData: { shippingEnabled: false } });
      expect(getDirectBuyValues(listing, config)).toBeNull();
    });

    it('is null for a sold or closed listing, and for a price in another currency', () => {
      expect(getDirectBuyValues(buyNowListing({ stock: 0 }), config)).toBeNull();
      expect(getDirectBuyValues(buyNowListing({ state: 'closed' }), config)).toBeNull();
      expect(
        getDirectBuyValues(buyNowListing({ price: new Money(1000, 'EUR') }), config)
      ).toBeNull();
      expect(getDirectBuyValues(buyNowListing({ price: null }), config)).toBeNull();
    });
  });

  describe('groupCartBySeller', () => {
    it('makes one group per seller, the item added last first', () => {
      const listings = [
        buyNowListing({ id: A, seller: 'seller-1' }),
        buyNowListing({ id: B, seller: 'seller-2' }),
        buyNowListing({ id: C, seller: 'seller-1' }),
        buyNowListing({ id: D, seller: 'seller-2' }),
      ];
      // Added in this order: A, B, C, D
      const groups = groupCartBySeller([A, B, C, D], listings);

      expect(groups.map(g => g.sellerId)).toEqual(['seller-2', 'seller-1']);
      expect(groups[0].listings.map(l => l.id.uuid)).toEqual([D, B]);
      expect(groups[1].listings.map(l => l.id.uuid)).toEqual([C, A]);
      expect(groups[0].seller.attributes.profile.displayName).toEqual('seller-2 display name');
    });

    it('leaves out items that are not in the cart and items that could not be loaded', () => {
      const listings = [buyNowListing({ id: A }), buyNowListing({ id: B })];
      const groups = groupCartBySeller([A, C], listings);
      expect(groups).toHaveLength(1);
      expect(groups[0].listings.map(l => l.id.uuid)).toEqual([A]);
      expect(groupCartBySeller([], listings)).toEqual([]);
    });
  });

  describe('justBoughtListingId', () => {
    const now = new Date(Date.UTC(2026, 11, 4, 12, 0, 0));
    const minutesAgo = minutes => new Date(now.getTime() - minutes * 60 * 1000);
    const buyer = { id: new UUID('buyer-1') };

    const order = ({ paidMinutesAgo = 1, customer = 'buyer-1', ...rest } = {}) =>
      createTransaction({
        id: 'order-1',
        customer: createUser(customer),
        provider: createUser('seller-1'),
        listing: createListing(A),
        transitions: [
          createTxTransition({
            createdAt: minutesAgo(paidMinutesAgo + 1),
            transition: transitions.REQUEST_PAYMENT,
          }),
          ...(paidMinutesAgo == null
            ? []
            : [
                createTxTransition({
                  createdAt: minutesAgo(paidMinutesAgo),
                  transition: transitions.CONFIRM_PAYMENT,
                }),
              ]),
        ],
        ...rest,
      });

    it('names the listing right after the buyer has paid', () => {
      expect(justBoughtListingId(order(), buyer, now)).toEqual(A);
    });

    it('is null for an order that is not paid yet', () => {
      expect(justBoughtListingId(order({ paidMinutesAgo: null }), buyer, now)).toBeNull();
    });

    it('is null for an older order, so an item put back in the cart later stays there', () => {
      expect(justBoughtListingId(order({ paidMinutesAgo: 45 }), buyer, now)).toBeNull();
    });

    it('is null for the seller, for someone else, and for a signed-out visitor', () => {
      expect(justBoughtListingId(order(), { id: new UUID('seller-1') }, now)).toBeNull();
      expect(justBoughtListingId(order({ customer: 'someone-else' }), buyer, now)).toBeNull();
      expect(justBoughtListingId(order(), null, now)).toBeNull();
    });

    it('is null for an order that is not a purchase', () => {
      expect(justBoughtListingId(order({ processName: 'default-booking' }), buyer, now)).toBeNull();
      expect(justBoughtListingId(null, buyer, now)).toBeNull();
    });
  });
});

describe('sellerGroupTotals() (fix #14)', () => {
  const item = (cents, publicData = {}) => ({
    id: { uuid: `${cents}-${Object.keys(publicData).length}` },
    attributes: { state: 'published', price: { amount: cents, currency: 'USD' }, publicData },
  });
  const ships = cents => ({ shippingEnabled: true, shippingPriceInSubunitsOneItem: cents });

  it('adds up the items and the shipping of the items that ship', () => {
    const listings = [item(20000, ships(3200)), item(10000, ships(0)), item(5000, {})];
    expect(sellerGroupTotals(listings, () => true)).toEqual({
      count: 3,
      itemsCents: 35000,
      shippingCents: 3200,
      shipsCount: 2,
      currency: 'USD',
    });
  });

  it('leaves out what the buyer cannot buy', () => {
    const listings = [item(20000, ships(3200)), item(10000, ships(500))];
    const totals = sellerGroupTotals(listings, l => l.attributes.price.amount !== 10000);
    expect(totals).toEqual(expect.objectContaining({ count: 1, itemsCents: 20000 }));
  });

  it('gives nothing when nothing can be bought, or the currencies differ', () => {
    expect(sellerGroupTotals([item(100)], () => false)).toBeNull();
    expect(sellerGroupTotals([], () => true)).toBeNull();
    const euro = item(100);
    euro.attributes.price = { amount: 100, currency: 'EUR' };
    expect(sellerGroupTotals([item(100), euro], () => true)).toBeNull();
  });
});
