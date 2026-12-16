/**
 * CapeSwap Rewards (new 12, 12): the rewards line, priced by the same function the checkout
 * uses (transactionLineItems), checked to the cent. The seller's payout never changes.
 */
// The grand opening offer is checked with its real settings here
jest.unmock('../../../src/config/heroDropPromo');

const { types } = require('sharetribe-flex-sdk');
const { transactionLineItems } = require('../lineItems');
const { calculateTotalForCustomer, calculateTotalForProvider } = require('../lineItemHelpers');
const { rewardsLineItems, stripeMinimumInCents } = require('./rewardsLines');
const core = require('../../../src/util/capeswapRewardsCore');
const configNew12 = require('../../../src/config/configNew12');

const { Money } = types;

const PROVIDER_COMMISSION = { percentage: 10 };
const CUSTOMER_COMMISSION = { percentage: 0 };

const listing = (priceInCents, shippingInCents = 800) => ({
  attributes: {
    price: new Money(priceInCents, 'USD'),
    publicData: {
      unitType: 'item',
      shippingPriceInSubunitsOneItem: shippingInCents,
      shippingPriceInSubunitsAdditionalItems: shippingInCents,
    },
  },
});
const orderData = { stockReservationQuantity: 1, deliveryMethod: 'shipping', currency: 'USD' };

const price = (priceInCents, options = {}, shippingInCents) => {
  const lineItems = transactionLineItems(
    listing(priceInCents, shippingInCents),
    orderData,
    PROVIDER_COMMISSION,
    CUSTOMER_COMMISSION,
    options
  );
  return {
    lineItems,
    buyerPays: calculateTotalForCustomer(lineItems).amount,
    sellerGets: calculateTotalForProvider(lineItems).amount,
    // Read the way the balance reads an order (here before Sharetribe adds the line totals)
    rewards: core.rewardsUsedInCents(lineItems),
  };
};

describe('CapeSwap Rewards: the price line', () => {
  it('reads the Stripe minimum from the switch entry', () => {
    const entry = configNew12.features.find(f => f.id === 'rewards');
    expect(entry).toBeDefined();
    expect(entry.enabled).toBe(false);
    expect(stripeMinimumInCents()).toBe(50);
  });

  it('switch off (no balance given): the lines are exactly as before', () => {
    const before = transactionLineItems(
      listing(10500),
      orderData,
      PROVIDER_COMMISSION,
      CUSTOMER_COMMISSION,
      {}
    );
    const withUndefined = transactionLineItems(
      listing(10500),
      orderData,
      PROVIDER_COMMISSION,
      CUSTOMER_COMMISSION,
      { rewardsAvailableInCents: undefined }
    );
    expect(withUndefined).toEqual(before);
    expect(before.some(l => l.code === core.LINE_ITEM_REWARDS)).toBe(false);
  });

  it('a $3 balance on a $105 item: the buyer pays $3 less, the seller gets the same', () => {
    const plain = price(10500);
    const withRewards = price(10500, { rewardsAvailableInCents: 300 });
    expect(withRewards.sellerGets).toBe(plain.sellerGets);
    expect(withRewards.buyerPays).toBe(plain.buyerPays - 300);
    expect(withRewards.rewards).toBe(300);
    const line = withRewards.lineItems.find(l => l.code === core.LINE_ITEM_REWARDS);
    expect(line).toEqual({
      code: core.LINE_ITEM_REWARDS,
      unitPrice: new Money(300, 'USD'),
      quantity: -1,
      includeFor: ['customer'],
    });
  });

  it("a large balance: never more than CapeSwap's fee ($10.50 on a $105 item)", () => {
    const plain = price(10500);
    const withRewards = price(10500, { rewardsAvailableInCents: 5000 });
    expect(withRewards.sellerGets).toBe(plain.sellerGets);
    expect(plain.buyerPays - withRewards.buyerPays).toBe(1050);
    // CapeSwap keeps nothing on this order, and gives nothing more
    expect(withRewards.buyerPays).toBe(withRewards.sellerGets);
  });

  it('with the grand opening offer: rewards only use what is left of the fee', () => {
    const promo = price(10500, { heroDropPromo: true });
    const both = price(10500, { heroDropPromo: true, rewardsAvailableInCents: 5000 });
    expect(both.sellerGets).toBe(promo.sellerGets);
    // 10% off the item takes the whole 10% fee: nothing is left for rewards
    expect(both.buyerPays).toBe(promo.buyerPays);
    expect(both.lineItems.some(l => l.code === core.LINE_ITEM_REWARDS)).toBe(false);
    expect(both.buyerPays).toBeGreaterThanOrEqual(both.sellerGets);
  });

  it('with the Gold discount: rewards use what is left of the fee', () => {
    const goldOnly = price(10500, { goldBuyer: true });
    const both = price(10500, { goldBuyer: true, rewardsAvailableInCents: 5000 });
    expect(both.sellerGets).toBe(goldOnly.sellerGets);
    expect(both.buyerPays).toBe(both.sellerGets);
    expect(goldOnly.buyerPays - both.buyerPays).toBe(goldOnly.buyerPays - goldOnly.sellerGets);
  });

  it("with a seller's own sale: the seller's (lower) payout is the same, rewards use the fee", () => {
    const { UUID } = types;
    const id = '6b190789-554f-43a0-8ef8-fdd6eff553f7';
    const item = { ...listing(10000), id: new UUID(id) };
    const deals = {
      feePercent: null,
      salePercents: { [id]: 20 },
      shopCode: null,
      creatorCode: null,
      bundle: null,
    };
    const priced = options =>
      transactionLineItems(item, orderData, PROVIDER_COMMISSION, CUSTOMER_COMMISSION, options);
    const saleOnly = priced({ deals });
    const both = priced({ deals, rewardsAvailableInCents: 5000 });
    expect(calculateTotalForProvider(both).amount).toBe(calculateTotalForProvider(saleOnly).amount);
    // $100 - $20 sale + $8 shipping = $88; the fee is 10% of $80 = $8, all of it can come off
    expect(calculateTotalForCustomer(saleOnly).amount).toBe(8800);
    expect(calculateTotalForCustomer(both).amount).toBe(8000);
  });

  it("never brings the total under Stripe's smallest charge", () => {
    // Made-up amounts, to reach the minimum: the buyer pays $0.80, the seller gets $0.20
    const lines = [
      {
        code: 'line-item/item',
        unitPrice: new Money(80, 'USD'),
        quantity: 1,
        includeFor: ['customer', 'provider'],
      },
      {
        code: 'line-item/provider-commission',
        unitPrice: new Money(60, 'USD'),
        quantity: -1,
        includeFor: ['provider'],
      },
    ];
    // The fee is $0.60, but at most $0.30 comes off, so the buyer still pays $0.50
    const [line] = rewardsLineItems(lines, 'USD', 5000, { stripeMinimumInCents: 50 });
    expect(line.unitPrice.amount).toBe(30);
  });

  it('makes no line for another currency, no balance, or an unreadable minimum', () => {
    const lines = price(10500).lineItems;
    expect(rewardsLineItems(lines, 'EUR', 300)).toEqual([]);
    expect(rewardsLineItems(lines, 'USD', 0)).toEqual([]);
    expect(rewardsLineItems(lines, 'USD', -5)).toEqual([]);
    expect(rewardsLineItems(lines, 'USD', 300, { stripeMinimumInCents: null })).toEqual([]);
  });
});
