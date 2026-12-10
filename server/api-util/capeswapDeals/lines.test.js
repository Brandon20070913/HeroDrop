/**
 * CapeSwap deals (22 features, Batch 3): an order's price lines, checked to the cent.
 * Every case is priced by the same function the checkout uses (transactionLineItems).
 */
jest.unmock('../../../src/config/heroDropPromo');

const { types } = require('sharetribe-flex-sdk');
const { transactionLineItems } = require('../lineItems');
const { calculateTotalForCustomer, calculateTotalForProvider } = require('../lineItemHelpers');
const lines = require('./lines');

const { Money, UUID } = types;

const PROVIDER_COMMISSION = { percentage: 10 };
const CUSTOMER_COMMISSION = { percentage: 0 };
const NO_DEALS = {
  feePercent: null,
  salePercents: {},
  shopCode: null,
  creatorCode: null,
  bundle: null,
};
const ID_A = '6b190789-554f-43a0-8ef8-fdd6eff553f7';
const ID_B = '6b18d244-0000-4000-8000-000000000002';
const ID_C = '6b17c842-0000-4000-8000-000000000003';

const listing = (priceInCents, shippingInCents, id = ID_A, title = 'Item') => ({
  id: new UUID(id),
  attributes: {
    title,
    price: new Money(priceInCents, 'USD'),
    publicData: {
      unitType: 'item',
      shippingEnabled: true,
      shippingPriceInSubunitsOneItem: shippingInCents,
      shippingPriceInSubunitsAdditionalItems: shippingInCents,
    },
  },
});

const orderData = { stockReservationQuantity: 1, deliveryMethod: 'shipping', currency: 'USD' };

const linesFor = (item, options = {}, data = orderData) =>
  transactionLineItems(item, data, PROVIDER_COMMISSION, CUSTOMER_COMMISSION, options);

const totals = lineItems => {
  const buyerPays = calculateTotalForCustomer(lineItems).amount;
  const sellerGets = calculateTotalForProvider(lineItems).amount;
  return { buyerPays, sellerGets, capeswapKeeps: buyerPays - sellerGets };
};

const lineOf = (lineItems, code) => lineItems.find(item => item.code === code);

describe('CapeSwap deals: with nothing to apply, the lines are the same as before', () => {
  const cases = [
    ['a plain order', {}],
    ['a Gold member', { goldBuyer: true }],
    ['the grand opening', { heroDropPromo: true }],
    ['Gold and the grand opening', { goldBuyer: true, heroDropPromo: true }],
  ];
  cases.forEach(([name, options]) => {
    it(name, () => {
      [1999, 10000, 50000, 123456].forEach(price => {
        const before = linesFor(listing(price, 800), options);
        const after = linesFor(listing(price, 800), { ...options, deals: NO_DEALS });
        expect(after).toEqual(before);
      });
    });
  });

  it('a pickup order, and one without deals at all', () => {
    const pickup = { ...orderData, deliveryMethod: 'pickup' };
    expect(linesFor(listing(10000, 800), { deals: NO_DEALS }, pickup)).toEqual(
      linesFor(listing(10000, 800), {}, pickup)
    );
    expect(linesFor(listing(10000, 800), { deals: null })).toEqual(linesFor(listing(10000, 800)));
  });
});

describe('CapeSwap deals: a seller’s own offer is paid by the seller', () => {
  it('a 20% sale: the fee is on what the buyer pays for the item', () => {
    const deals = { ...NO_DEALS, salePercents: { [ID_A]: 20 } };
    const result = linesFor(listing(10000, 800), { deals });
    const sale = lineOf(result, lines.LINE_ITEM_SHOP_SALE);
    expect(sale.unitPrice.amount).toBe(2000);
    expect(sale.quantity).toBe(-1);
    expect(sale.includeFor).toEqual(['customer', 'provider']);
    // $100 - $20 + $8 shipping; the fee is 10% of $80
    expect(totals(result)).toEqual({ buyerPays: 8800, sellerGets: 8000, capeswapKeeps: 800 });
    expect(lineOf(result, 'line-item/provider-commission').unitPrice.amount).toBe(8000);
  });

  it('a 10% code', () => {
    const deals = { ...NO_DEALS, shopCode: { code: 'FIGUREFAN10', percent: 10 } };
    const result = linesFor(listing(4999, 0), { deals });
    expect(lineOf(result, lines.LINE_ITEM_SHOP_CODE).unitPrice.amount).toBe(500);
    // $49.99 - $5.00 = $44.99; 10% of it is $4.50
    expect(totals(result)).toEqual({ buyerPays: 4499, sellerGets: 4049, capeswapKeeps: 450 });
  });

  it('one discount only: the larger of a sale and a code, and never Gold on top', () => {
    const deals = {
      ...NO_DEALS,
      salePercents: { [ID_A]: 20 },
      shopCode: { code: 'FIGUREFAN10', percent: 10 },
    };
    const result = linesFor(listing(10000, 800), { deals, goldBuyer: true, heroDropPromo: true });
    expect(lines.dealOfLines(result)).toEqual({ kind: 'sale', amountInCents: 2000 });
    expect(result.filter(item => item.quantity === -1)).toHaveLength(1);
    expect(totals(result).buyerPays).toBe(8800);
  });

  it('a small sale loses to the grand opening, and the seller is then paid in full', () => {
    const deals = { ...NO_DEALS, salePercents: { [ID_A]: 5 } };
    const result = linesFor(listing(10000, 800), { deals, heroDropPromo: true });
    expect(lineOf(result, lines.LINE_ITEM_SHOP_SALE)).toBeUndefined();
    expect(lineOf(result, 'line-item/grand-opening-discount').includeFor).toEqual(['customer']);
    expect(totals(result)).toEqual({ buyerPays: 9800, sellerGets: 9800, capeswapKeeps: 0 });
  });

  it('a 5% sale beats Gold’s 3%', () => {
    const deals = { ...NO_DEALS, salePercents: { [ID_A]: 5 } };
    const result = linesFor(listing(10000, 0), { deals, goldBuyer: true });
    expect(lines.dealOfLines(result).kind).toBe('sale');
    expect(totals(result)).toEqual({ buyerPays: 9500, sellerGets: 8550, capeswapKeeps: 950 });
  });
});

describe('CapeSwap deals: the seller invite reward (a 5% fee)', () => {
  const deals = { ...NO_DEALS, feePercent: 5 };

  it('charges 5% and shows it on the fee line', () => {
    const result = linesFor(listing(10000, 800), { deals });
    expect(lineOf(result, 'line-item/provider-commission').percentage).toBe(-5);
    expect(totals(result)).toEqual({ buyerPays: 10800, sellerGets: 10300, capeswapKeeps: 500 });
  });

  it('never raises a fee that is already lower', () => {
    const result = transactionLineItems(
      listing(10000, 0),
      orderData,
      { percentage: 3 },
      CUSTOMER_COMMISSION,
      { deals }
    );
    expect(lineOf(result, 'line-item/provider-commission').percentage).toBe(-3);
  });

  it('keeps CapeSwap’s own discounts inside the smaller fee', () => {
    const promo = linesFor(listing(10000, 0), { deals, heroDropPromo: true });
    expect(lineOf(promo, 'line-item/grand-opening-discount').unitPrice.amount).toBe(500);
    expect(totals(promo)).toEqual({ buyerPays: 9500, sellerGets: 9500, capeswapKeeps: 0 });
    const gold = linesFor(listing(10000, 0), { deals, goldBuyer: true });
    expect(totals(gold)).toEqual({ buyerPays: 9700, sellerGets: 9500, capeswapKeeps: 200 });
  });
});

describe('CapeSwap deals: a creator code is paid by CapeSwap', () => {
  const deals = { ...NO_DEALS, creatorCode: { code: 'CAPEFAN', creatorId: 'x', creditCents: 500 } };

  it('takes $5 off and leaves the seller’s money alone', () => {
    const result = linesFor(listing(10000, 800), { deals });
    const line = lineOf(result, lines.LINE_ITEM_CREATOR_CODE);
    expect(line.unitPrice.amount).toBe(500);
    expect(line.includeFor).toEqual(['customer']);
    expect(totals(result)).toEqual({ buyerPays: 10300, sellerGets: 9800, capeswapKeeps: 500 });
  });

  it('gives nothing on an order under $50', () => {
    const result = linesFor(listing(4999, 800), { deals });
    expect(lines.dealOfLines(result)).toBe(null);
    expect(result).toEqual(linesFor(listing(4999, 800)));
  });

  it('is $5 at exactly $50, where the fee is $5', () => {
    const result = linesFor(listing(5000, 0), { deals });
    expect(totals(result)).toEqual({ buyerPays: 4500, sellerGets: 4500, capeswapKeeps: 0 });
  });
});

describe('CapeSwap deals: a bundle is one order', () => {
  const bundle = (percent, extraShippingCents) => ({
    listings: [listing(5000, 1200, ID_B, 'Second'), listing(3000, 500, ID_C, 'Third')],
    percent,
    extraShippingCents,
    stock: { [ID_B]: 1, [ID_C]: 1 },
  });

  it('one shipping fee plus the extra-item fee, a discount line, the fee on what is paid', () => {
    const deals = { ...NO_DEALS, bundle: bundle(10, 200) };
    const result = linesFor(listing(10000, 800), { deals });
    expect(lines.bundleListingIds(result)).toEqual([ID_B, ID_C]);
    expect(lineOf(result, `${lines.BUNDLE_ITEM_PREFIX}${ID_B}`).unitPrice.amount).toBe(5000);
    expect(result.every(item => item.code.length <= 64)).toBe(true);
    // The highest shipping fee ($12) plus $2 for each of the two other items
    expect(lineOf(result, 'line-item/shipping-fee').unitPrice.amount).toBe(1600);
    expect(result.filter(item => item.code === 'line-item/shipping-fee')).toHaveLength(1);
    // 10% of $180
    expect(lineOf(result, lines.LINE_ITEM_BUNDLE_DISCOUNT).unitPrice.amount).toBe(1800);
    // The fee is 10% of $162
    expect(totals(result)).toEqual({ buyerPays: 17800, sellerGets: 16180, capeswapKeeps: 1620 });
  });

  it('with no bundle discount, combined shipping only, and Gold still counts', () => {
    const deals = { ...NO_DEALS, bundle: bundle(0, 0) };
    const result = linesFor(listing(10000, 800), { deals, goldBuyer: true });
    expect(lineOf(result, lines.LINE_ITEM_BUNDLE_DISCOUNT)).toBeUndefined();
    expect(lineOf(result, 'line-item/shipping-fee').unitPrice.amount).toBe(1200);
    // Gold: 3% of $180 is $5.40, out of CapeSwap's $18 fee
    expect(totals(result)).toEqual({ buyerPays: 18660, sellerGets: 17400, capeswapKeeps: 1260 });
  });

  it('does not stack with a sale on one of its items: the larger one is used', () => {
    const small = { ...NO_DEALS, bundle: bundle(10, 200), salePercents: { [ID_B]: 20 } };
    expect(lines.dealOfLines(linesFor(listing(10000, 800), { deals: small }))).toEqual({
      kind: 'bundle',
      amountInCents: 1800,
    });
    const large = { ...NO_DEALS, bundle: bundle(10, 200), salePercents: { [ID_A]: 50 } };
    expect(lines.dealOfLines(linesFor(listing(10000, 800), { deals: large }))).toEqual({
      kind: 'sale',
      amountInCents: 5000,
    });
  });

  it('gets no protector line', () => {
    const deals = { ...NO_DEALS, bundle: bundle(10, 200) };
    const result = linesFor(listing(10000, 800), { deals }, { ...orderData, protector: true });
    expect(lineOf(result, 'line-item/protector')).toBeUndefined();
  });
});

describe('CapeSwap deals: the note saved with the order', () => {
  it('names the seller’s code, and drops a note the browser sent', () => {
    const deals = { ...NO_DEALS, shopCode: { code: 'FIGUREFAN10', percent: 10 } };
    const result = linesFor(listing(10000, 0), { deals });
    const sent = { deliveryMethod: 'shipping', capeswapDeal: { kind: 'creatorCode', code: 'X' } };
    expect(lines.withDealNotes(sent, result, deals)).toEqual({
      deliveryMethod: 'shipping',
      capeswapDeal: { kind: 'shopCode', code: 'FIGUREFAN10', percent: 10, amountCents: 1000 },
    });
  });

  it('adds nothing to an order without a deal, and still drops what the browser sent', () => {
    const sent = { capeswapDeal: { kind: 'sale' }, capeswapBundleItems: { items: [] }, a: 1 };
    expect(lines.withDealNotes(sent, linesFor(listing(10000, 0)), NO_DEALS)).toEqual({ a: 1 });
    const gold = linesFor(listing(10000, 0), { deals: NO_DEALS, goldBuyer: true });
    expect(lines.withDealNotes({ a: 1 }, gold, NO_DEALS)).toEqual({ a: 1 });
  });

  it('lists a bundle’s other items', () => {
    const deals = {
      ...NO_DEALS,
      bundle: {
        listings: [listing(5000, 1200, ID_B, 'Second')],
        percent: 10,
        extraShippingCents: 0,
      },
    };
    const result = linesFor(listing(10000, 800), { deals });
    expect(lines.withDealNotes({}, result, deals)).toEqual({
      capeswapDeal: { kind: 'bundle', percent: 10, amountCents: 1500 },
      capeswapBundleItems: { items: [{ id: ID_B, title: 'Second', priceCents: 5000 }] },
    });
  });
});
