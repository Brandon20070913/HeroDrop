const { types } = require('sharetribe-flex-sdk');
const { Money } = types;
const { transactionLineItems } = require('./lineItems');
const { calculateTotalForCustomer, calculateTotalForProvider } = require('./lineItemHelpers');
const { assertExpectedPayinTotal } = require('./assertExpectedPayinTotal');
const promo = require('./heroDropPromo');

// The settings file for these tests: the offer as the owner described it, with a last day far
// away. The money splits below then stay true whatever is typed into the real file later.
jest.mock('../../src/config/heroDropPromo', () => ({
  on: true,
  code: 'GRANDOPENING',
  percentOff: 10,
  maxDiscountInCents: 2500,
  endDate: '2999-12-31',
  timeZone: 'America/Los_Angeles',
}));

// The offer as the owner described it: 10% off the item, at most $25, ends with July 31, 2027.
const offer = {
  on: true,
  code: 'GRANDOPENING',
  percentOff: 10,
  maxDiscountInCents: 2500,
  endDate: '2027-07-31',
  timeZone: 'America/Los_Angeles',
};
const duringOffer = new Date('2027-07-01T12:00:00Z');
const afterOffer = new Date('2027-08-01T07:00:00Z');

// HeroDrop's fee: 5% of the item price, taken from the seller's side.
const fivePercent = { percentage: 5 };

const itemListing = (priceInCents, shippingInCents) => ({
  attributes: {
    price: new Money(priceInCents, 'USD'),
    publicData: {
      unitType: 'item',
      shippingPriceInSubunitsOneItem: shippingInCents,
      shippingPriceInSubunitsAdditionalItems: shippingInCents,
    },
  },
});
const shippedOrder = { stockReservationQuantity: 1, deliveryMethod: 'shipping' };
const pickupOrder = { stockReservationQuantity: 1, deliveryMethod: 'pickup' };

const normalLines = (listing, orderData, commission = fivePercent) =>
  transactionLineItems(listing, orderData, commission, null);
const couponLines = (listing, orderData, commission = fivePercent) =>
  transactionLineItems(listing, orderData, commission, null, { heroDropPromo: true });

const lineAmount = (lineItems, code) => {
  const line = lineItems.find(item => item.code === code);
  return line ? line.unitPrice.amount * line.quantity : null;
};

// How the money of one order splits, in cents.
const split = (listing, orderData, commission) => {
  const normal = normalLines(listing, orderData, commission);
  const coupon = couponLines(listing, orderData, commission);
  return {
    normalBuyerPays: calculateTotalForCustomer(normal).amount,
    normalSellerGets: calculateTotalForProvider(normal).amount,
    buyerPays: calculateTotalForCustomer(coupon).amount,
    sellerGetsInPayment: calculateTotalForProvider(coupon).amount,
    discount: Math.abs(lineAmount(coupon, promo.LINE_ITEM_DISCOUNT) || 0),
    heroDropOwesSeller: Math.abs(lineAmount(coupon, promo.LINE_ITEM_OWED_TO_SELLER) || 0),
  };
};

// A buyer's earlier order, as the Marketplace API returns it.
const order = (id, transitionNames, lineItemCodes = ['line-item/item']) => ({
  id: { uuid: id },
  attributes: {
    lastTransition: transitionNames[transitionNames.length - 1],
    transitions: transitionNames.map(transition => ({ transition })),
    lineItems: lineItemCodes.map(code => ({ code, reversal: false })),
  },
});
const REQUEST = 'transition/request-payment';
const CONFIRM = 'transition/confirm-payment';
const withDiscount = ['line-item/item', promo.LINE_ITEM_DISCOUNT];

// A stand-in for the buyer's SDK: it hands out the given orders, 100 per page.
const sdkWithOrders = orders => ({
  transactions: {
    query: jest.fn(({ page, perPage }) => {
      const start = (page - 1) * perPage;
      return Promise.resolve({
        data: {
          data: orders.slice(start, start + perPage),
          meta: { totalPages: Math.max(1, Math.ceil(orders.length / perPage)) },
        },
      });
    }),
  },
});

describe('HeroDrop grand opening offer on the server', () => {
  describe('how the money splits', () => {
    it('$150 item: buyer pays $135, seller gets $135 in the payment and $7.50 from HeroDrop', () => {
      expect(split(itemListing(15000, 0), pickupOrder)).toEqual({
        normalBuyerPays: 15000,
        normalSellerGets: 14250,
        buyerPays: 13500,
        sellerGetsInPayment: 13500,
        discount: 1500,
        heroDropOwesSeller: 750,
      });
    });

    it('$500 item: buyer pays $475, seller gets $475 in the payment, nothing is owed', () => {
      expect(split(itemListing(50000, 0), pickupOrder)).toEqual({
        normalBuyerPays: 50000,
        normalSellerGets: 47500,
        buyerPays: 47500,
        sellerGetsInPayment: 47500,
        discount: 2500,
        heroDropOwesSeller: 0,
      });
    });

    it('$250 item: the largest amount HeroDrop ever owes is $12.50', () => {
      const result = split(itemListing(25000, 0), pickupOrder);
      expect(result.discount).toEqual(2500);
      expect(result.buyerPays).toEqual(22500);
      expect(result.heroDropOwesSeller).toEqual(1250);
    });

    it('$1,200 item: the discount stays $25 and HeroDrop keeps the rest of its fee', () => {
      const result = split(itemListing(120000, 0), pickupOrder);
      expect(result.discount).toEqual(2500);
      expect(result.buyerPays).toEqual(117500);
      // Seller gets the normal $1,140.00 inside the payment
      expect(result.sellerGetsInPayment).toEqual(114000);
      expect(result.heroDropOwesSeller).toEqual(0);
    });

    it('does not discount shipping: $150 item with $10 shipping', () => {
      const result = split(itemListing(15000, 1000), shippedOrder);
      // 10% of the item only
      expect(result.discount).toEqual(1500);
      expect(result.buyerPays).toEqual(14500);
      // Normal sale: $150 + $10 shipping - $7.50 fee
      expect(result.normalSellerGets).toEqual(15250);
      expect(result.sellerGetsInPayment).toEqual(14500);
      expect(result.heroDropOwesSeller).toEqual(750);
    });

    it('works with a minimum fee: $5 item with a $1 minimum fee', () => {
      const result = split(itemListing(500, 0), pickupOrder, {
        percentage: 5,
        minimum_amount: 100,
      });
      expect(result.discount).toEqual(50);
      expect(result.buyerPays).toEqual(450);
      // Normal sale: $5.00 - $1.00 minimum fee = $4.00, which fits inside the $4.50 payment
      expect(result.normalSellerGets).toEqual(400);
      expect(result.sellerGetsInPayment).toEqual(400);
      expect(result.heroDropOwesSeller).toEqual(0);
    });

    it('works with no fee at all: the seller is owed the whole discount', () => {
      const result = split(itemListing(15000, 0), pickupOrder, null);
      expect(result.normalSellerGets).toEqual(15000);
      expect(result.sellerGetsInPayment).toEqual(13500);
      expect(result.heroDropOwesSeller).toEqual(1500);
    });

    it('counts the quantity: two $100 items get $20 off', () => {
      const result = split(itemListing(10000, 0), {
        stockReservationQuantity: 2,
        deliveryMethod: 'pickup',
      });
      expect(result.discount).toEqual(2000);
      expect(result.buyerPays).toEqual(18000);
    });

    it('holds for every price from $5.00 to $700.00: seller made whole, payment never short', () => {
      for (let price = 500; price <= 70000; price += 7) {
        const result = split(itemListing(price, 895), shippedOrder);
        // Stripe's two rules: the buyer pays something, and the seller's part fits inside it
        expect(result.buyerPays).toBeGreaterThan(0);
        expect(result.sellerGetsInPayment).toBeLessThanOrEqual(result.buyerPays);
        // The seller ends up with exactly what a normal sale gives
        expect(result.sellerGetsInPayment + result.heroDropOwesSeller).toEqual(
          result.normalSellerGets
        );
        // The buyer saves exactly the discount, and never more than $25
        expect(result.normalBuyerPays - result.buyerPays).toEqual(result.discount);
        expect(result.discount).toBeLessThanOrEqual(2500);
        expect(result.heroDropOwesSeller).toBeGreaterThanOrEqual(0);
      }
    });
  });

  describe('the price lines', () => {
    it('adds a buyer-only discount line and a seller-only owed line', () => {
      const lineItems = couponLines(itemListing(15000, 0), pickupOrder);
      const discountLine = lineItems.find(item => item.code === promo.LINE_ITEM_DISCOUNT);
      const owedLine = lineItems.find(item => item.code === promo.LINE_ITEM_OWED_TO_SELLER);

      expect(discountLine).toEqual({
        code: 'line-item/grand-opening-discount',
        unitPrice: new Money(1500, 'USD'),
        quantity: -1,
        includeFor: ['customer'],
      });
      expect(owedLine).toEqual({
        code: 'line-item/herodrop-owes-seller',
        unitPrice: new Money(750, 'USD'),
        quantity: -1,
        includeFor: ['provider'],
      });
    });

    it('leaves the owed line out when nothing is owed', () => {
      const lineItems = couponLines(itemListing(50000, 0), pickupOrder);
      expect(lineItems.some(item => item.code === promo.LINE_ITEM_DISCOUNT)).toBe(true);
      expect(lineItems.some(item => item.code === promo.LINE_ITEM_OWED_TO_SELLER)).toBe(false);
    });

    it('keeps the normal lines exactly as they are, in the same order', () => {
      const normal = normalLines(itemListing(15000, 1000), shippedOrder);
      const coupon = couponLines(itemListing(15000, 1000), shippedOrder);
      expect(coupon.slice(0, normal.length)).toEqual(normal);
    });

    it('an order without the code is priced exactly as before', () => {
      const listing = itemListing(15000, 1000);
      const before = transactionLineItems(listing, shippedOrder, fivePercent, null);
      // No option, an empty option, and options that are not exactly "true"
      [undefined, null, {}, { heroDropPromo: false }, { heroDropPromo: 'true' }].forEach(option => {
        expect(transactionLineItems(listing, shippedOrder, fivePercent, null, option)).toEqual(
          before
        );
      });
      expect(before.map(item => item.code)).toEqual([
        'line-item/item',
        'line-item/shipping-fee',
        'line-item/provider-commission',
      ]);
    });

    it('cannot be switched on from the browser: orderData is not where the option lives', () => {
      const listing = itemListing(15000, 0);
      const before = transactionLineItems(listing, pickupOrder, fivePercent, null);
      const sneaky = {
        ...pickupOrder,
        heroDropPromo: true,
        promoCode: 'GRANDOPENING',
        options: { heroDropPromo: true },
      };
      expect(transactionLineItems(listing, sneaky, fivePercent, null)).toEqual(before);
    });

    it('gives no discount to a listing that is not a product', () => {
      const booking = {
        attributes: { price: new Money(15000, 'USD'), publicData: { unitType: 'day' } },
      };
      const orderData = {
        bookingStart: '2027-07-01T00:00:00.000Z',
        bookingEnd: '2027-07-03T00:00:00.000Z',
      };
      const lineItems = transactionLineItems(booking, orderData, fivePercent, null, {
        heroDropPromo: true,
      });
      expect(lineItems.some(item => item.code === promo.LINE_ITEM_DISCOUNT)).toBe(false);
      expect(() => promo.assertDiscountLine(lineItems)).toThrow('heroDropPromo/notApplicable');
    });

    it('follows other settings', () => {
      const lines = normalLines(itemListing(50000, 0), pickupOrder);
      const other = { ...offer, percentOff: 20, maxDiscountInCents: 4000 };
      const [discountLine] = promo.promoLineItems(lines, 'USD', other);
      expect(discountLine.unitPrice).toEqual(new Money(4000, 'USD'));
    });

    it('the total the checkout page showed must match: a page without the discount is refused', () => {
      const coupon = couponLines(itemListing(15000, 0), pickupOrder);
      expect(() =>
        assertExpectedPayinTotal(coupon, { amount: 13500, currency: 'USD' })
      ).not.toThrow();
      expect(() => assertExpectedPayinTotal(coupon, { amount: 15000, currency: 'USD' })).toThrow();
    });
  });

  describe('the code and the date', () => {
    const during = { now: duringOffer, promoSettings: offer };

    it('accepts the code in any capitalization while the offer runs', () => {
      expect(promo.codeProblem('GRANDOPENING', during)).toBe(null);
      expect(promo.codeProblem('grandopening', during)).toBe(null);
      expect(promo.codeProblem('  GrandOpening ', during)).toBe(null);
    });

    it('refuses a wrong code', () => {
      expect(promo.codeProblem('GRANDOPENIN', during)).toEqual('invalid');
      expect(promo.codeProblem('FREESTUFF', during)).toEqual('invalid');
      expect(promo.codeProblem('', during)).toEqual('invalid');
      expect(promo.codeProblem(undefined, during)).toEqual('invalid');
    });

    it('refuses the code after the last day, by the server clock', () => {
      const after = { now: afterOffer, promoSettings: offer };
      expect(promo.codeProblem('GRANDOPENING', after)).toEqual('expired');
      // A wrong code stays "wrong", also after the end
      expect(promo.codeProblem('FREESTUFF', after)).toEqual('invalid');
    });

    it('refuses the code while the offer is switched off or a setting is missing', () => {
      const off = { now: duringOffer, promoSettings: { ...offer, on: false } };
      const noDate = { now: duringOffer, promoSettings: { ...offer, endDate: '' } };
      expect(promo.codeProblem('GRANDOPENING', off)).toEqual('invalid');
      expect(promo.codeProblem('GRANDOPENING', noDate)).toEqual('invalid');
    });

    it('reads the code from the order data only when it is real text', () => {
      expect(promo.getRequestedPromoCode({ promoCode: ' grandopening ' })).toEqual('grandopening');
      expect(promo.getRequestedPromoCode({ promoCode: '' })).toBe(null);
      expect(promo.getRequestedPromoCode({ promoCode: '   ' })).toBe(null);
      expect(promo.getRequestedPromoCode({ promoCode: true })).toBe(null);
      expect(promo.getRequestedPromoCode({ promoCode: { code: 'GRANDOPENING' } })).toBe(null);
      expect(promo.getRequestedPromoCode({})).toBe(null);
      expect(promo.getRequestedPromoCode(undefined)).toBe(null);
    });
  });

  describe('first order only', () => {
    it('lets a buyer with no orders use the code', () => {
      expect(promo.buyerHistoryProblem([])).toBe(null);
    });

    it('refuses a buyer who has a paid order, with or without the code on it', () => {
      expect(promo.buyerHistoryProblem([order('a', [REQUEST, CONFIRM])])).toEqual('used');
      expect(promo.buyerHistoryProblem([order('a', [REQUEST, CONFIRM], withDiscount)])).toEqual(
        'used'
      );
      const delivered = order('a', [
        REQUEST,
        CONFIRM,
        'transition/mark-delivered',
        'transition/mark-received',
        'transition/auto-complete',
        'transition/review-1-by-customer',
      ]);
      expect(promo.buyerHistoryProblem([delivered])).toEqual('used');
    });

    it('still counts an order that is in a dispute', () => {
      const disputed = order('a', [
        REQUEST,
        CONFIRM,
        'transition/mark-delivered',
        'transition/dispute',
      ]);
      expect(promo.buyerHistoryProblem([disputed])).toEqual('used');
    });

    it('does not count an order that was cancelled and refunded', () => {
      const cancelled = order('a', [REQUEST, CONFIRM, 'transition/cancel']);
      const autoCancelled = order('b', [REQUEST, CONFIRM, 'transition/auto-cancel']);
      const cancelledAfterDispute = order('c', [
        REQUEST,
        CONFIRM,
        'transition/mark-delivered',
        'transition/dispute',
        'transition/cancel-from-disputed',
      ]);
      expect(promo.buyerHistoryProblem([cancelled, autoCancelled, cancelledAfterDispute])).toBe(
        null
      );
    });

    it('does not count a checkout that was never paid', () => {
      const expired = order('a', [REQUEST, 'transition/expire-payment'], withDiscount);
      const question = order('b', ['transition/inquire']);
      expect(promo.buyerHistoryProblem([expired, question])).toBe(null);
    });

    it('holds the code while another checkout with it is still open', () => {
      const openWithCode = order('a', [REQUEST], withDiscount);
      expect(promo.buyerHistoryProblem([openWithCode])).toEqual('pending');
      // An open checkout without the code does not hold it
      expect(promo.buyerHistoryProblem([order('b', [REQUEST])])).toBe(null);
    });

    it('never counts the order that is being paid right now against itself', () => {
      const openWithCode = order('a', [REQUEST], withDiscount);
      expect(promo.buyerHistoryProblem([openWithCode], 'a')).toBe(null);
      expect(promo.buyerHistoryProblem([openWithCode], 'another')).toEqual('pending');
    });

    it('"already used" wins over "still open"', () => {
      const orders = [order('a', [REQUEST], withDiscount), order('b', [REQUEST, CONFIRM])];
      expect(promo.buyerHistoryProblem(orders)).toEqual('used');
    });
  });

  describe('the full check against the buyer account', () => {
    const during = { now: duringOffer, promoSettings: offer };

    it('says yes to a first-time buyer with the right code', async () => {
      const sdk = sdkWithOrders([]);
      await expect(promo.checkPromoForBuyer(sdk, 'grandopening', during)).resolves.toEqual({
        valid: true,
      });
      expect(sdk.transactions.query).toHaveBeenCalledWith(
        expect.objectContaining({ only: 'order', page: 1 })
      );
    });

    it('does not look at any orders when the code itself is wrong or over', async () => {
      const sdk = sdkWithOrders([]);
      await expect(promo.checkPromoForBuyer(sdk, 'nope', during)).resolves.toEqual({
        valid: false,
        reason: 'invalid',
      });
      await expect(
        promo.checkPromoForBuyer(sdk, 'GRANDOPENING', { now: afterOffer, promoSettings: offer })
      ).resolves.toEqual({ valid: false, reason: 'expired' });
      expect(sdk.transactions.query).not.toHaveBeenCalled();
    });

    it('says no to a buyer who bought before', async () => {
      const sdk = sdkWithOrders([order('a', [REQUEST, CONFIRM])]);
      await expect(promo.checkPromoForBuyer(sdk, 'GRANDOPENING', during)).resolves.toEqual({
        valid: false,
        reason: 'used',
      });
    });

    it('finds a paid order on a later page of a long order list', async () => {
      const unpaid = Array.from({ length: 150 }, (_, i) =>
        order(`unpaid-${i}`, [REQUEST, 'transition/expire-payment'])
      );
      const sdk = sdkWithOrders([...unpaid, order('paid', [REQUEST, CONFIRM])]);
      await expect(promo.checkPromoForBuyer(sdk, 'GRANDOPENING', during)).resolves.toEqual({
        valid: false,
        reason: 'used',
      });
      expect(sdk.transactions.query).toHaveBeenCalledTimes(2);
    });

    it('says no to a visitor who is not signed in', async () => {
      const notSignedIn = {
        transactions: { query: jest.fn(() => Promise.reject({ status: 403 })) },
      };
      await expect(promo.checkPromoForBuyer(notSignedIn, 'GRANDOPENING', during)).resolves.toEqual({
        valid: false,
        reason: 'login',
      });
    });

    it('does not give the discount when the order list cannot be read', async () => {
      const broken = {
        transactions: { query: jest.fn(() => Promise.reject({ status: 500 })) },
      };
      await expect(promo.checkPromoForBuyer(broken, 'GRANDOPENING', during)).rejects.toEqual({
        status: 500,
      });
      await expect(promo.assertPromoForBuyer(broken, 'GRANDOPENING', during)).rejects.toEqual({
        status: 500,
      });
    });

    it('only a payment request can carry the code', async () => {
      const sdk = sdkWithOrders([]);
      await expect(
        promo.checkPromoForBuyer(sdk, 'GRANDOPENING', {
          ...during,
          transition: 'transition/dispute',
        })
      ).resolves.toEqual({ valid: false, reason: 'notApplicable' });
      await expect(
        promo.checkPromoForBuyer(sdk, 'GRANDOPENING', {
          ...during,
          transition: 'transition/request-payment',
        })
      ).resolves.toEqual({ valid: true });
    });

    it('assertPromoForBuyer() gives true, or stops with an error the checkout page can read', async () => {
      await expect(
        promo.assertPromoForBuyer(sdkWithOrders([]), 'GRANDOPENING', during)
      ).resolves.toBe(true);

      const bought = sdkWithOrders([order('a', [REQUEST, CONFIRM])]);
      await expect(promo.assertPromoForBuyer(bought, 'GRANDOPENING', during)).rejects.toMatchObject(
        {
          status: 400,
          statusText: 'heroDropPromo/used',
          data: { heroDropPromoError: 'used' },
        }
      );
      const error = await promo.assertPromoForBuyer(bought, 'nope', during).catch(e => e);
      expect(promo.isPromoError(error)).toBe(true);
      expect(error.statusText).toEqual('heroDropPromo/invalid');
      expect(promo.isPromoError(new Error('something else'))).toBe(false);
    });
  });

  describe('the note saved on the order', () => {
    it('is added to a coupon order, next to what the checkout page sent', () => {
      const lineItems = couponLines(itemListing(15000, 0), pickupOrder);
      const result = promo.promoProtectedDataMaybe({ deliveryMethod: 'pickup' }, lineItems, offer);
      expect(result).toEqual({
        protectedData: {
          deliveryMethod: 'pickup',
          heroDropPromo: {
            code: 'GRANDOPENING',
            discount: '15.00 USD',
            owedToSeller: '7.50 USD',
            note: 'HeroDrop owes the seller 7.50 USD for this order.',
          },
        },
      });
    });

    it('says so when nothing is owed', () => {
      const lineItems = couponLines(itemListing(50000, 0), pickupOrder);
      const { protectedData } = promo.promoProtectedDataMaybe(undefined, lineItems, offer);
      expect(protectedData.heroDropPromo).toEqual({
        code: 'GRANDOPENING',
        discount: '25.00 USD',
        owedToSeller: '0.00 USD',
        note: 'Nothing is owed to the seller for this order.',
      });
    });

    it('changes nothing on an order without the code', () => {
      const lineItems = normalLines(itemListing(15000, 0), pickupOrder);
      expect(promo.promoProtectedDataMaybe({ deliveryMethod: 'pickup' }, lineItems, offer)).toEqual(
        {}
      );
      expect(promo.promoProtectedDataMaybe(undefined, lineItems, offer)).toEqual({});
    });

    it('takes out a note that a browser tried to write by itself', () => {
      const lineItems = normalLines(itemListing(15000, 0), pickupOrder);
      const fromBrowser = {
        deliveryMethod: 'pickup',
        heroDropPromo: { owedToSeller: '999.00 USD' },
      };
      expect(promo.promoProtectedDataMaybe(fromBrowser, lineItems, offer)).toEqual({
        protectedData: { deliveryMethod: 'pickup' },
      });
    });
  });
});
