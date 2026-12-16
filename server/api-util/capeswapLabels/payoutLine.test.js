/**
 * CapeSwap labels, seller pays, Build 3: what a seller owes for labels comes out of their next
 * sale. The line is priced on the same lines the checkout makes (transactionLineItems), checked
 * to the cent: the buyer pays the same, and the seller always keeps at least 1 cent.
 */
jest.unmock('../../../src/config/heroDropPromo');

const { types } = require('sharetribe-flex-sdk');
const { transactionLineItems } = require('../lineItems');
const { calculateTotalForCustomer, calculateTotalForProvider } = require('../lineItemHelpers');
const { createMemberLocks } = require('../capeswapNew12/rewards');
const {
  checkoutLabelsOwed,
  isWanted,
  labelsLineItems,
  sellerIdOf,
  withLabelsLine,
} = require('./payoutLine');

const { Money } = types;

const ON = {
  CAPESWAP_LABELS_ENABLED: 'true',
  CAPESWAP_LABELS_PAYOUT_DEDUCTION_ENABLED: 'true',
};
const SELLER = '6b126070-0000-4000-8000-000000000001';
const LABEL_TX = '6b222cdc-0000-4000-8000-000000000002';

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
const lines = (priceInCents, shippingInCents) =>
  transactionLineItems(
    listing(priceInCents, shippingInCents),
    orderData,
    { percentage: 10 },
    { percentage: 0 },
    {}
  );
const totals = lineItems => ({
  payin: calculateTotalForCustomer(lineItems).amount,
  payout: calculateTotalForProvider(lineItems).amount,
});

// The seller's sales, as the Integration API answers them: one label of $9.69 bought
const salesWithLabel = (costCents = 969) => [
  {
    id: LABEL_TX,
    attributes: {
      lineItems: [],
      metadata: {
        capeswapLabel: {
          labelId: 'lbl_1',
          trackingNumber: '9400100000000000000001',
          carrier: 'usps',
          service: 'Ground Advantage',
          costCents,
          boughtAt: '2026-12-16T09:00:00.000Z',
        },
      },
    },
  },
];
const fakeClient = (sales, { fails = false } = {}) => ({
  get: jest.fn(async () => {
    if (fails) {
      throw Object.assign(new Error('down'), { status: 503 });
    }
    return { data: sales, meta: { totalPages: 1 } };
  }),
});

describe('the labels line', () => {
  it('takes what is owed from the seller only: the buyer pays the same', () => {
    const before = lines(5000); // $50 item, $8 shipping, 10% fee: the seller gets $53
    const after = withLabelsLine(before, { owedCents: 969 });
    expect(after).toHaveLength(before.length + 1);
    expect(after[after.length - 1]).toMatchObject({
      code: 'line-item/capeswap-labels',
      quantity: -1,
      includeFor: ['provider'],
    });
    expect(after[after.length - 1].unitPrice).toEqual(new Money(969, 'USD'));
    expect(totals(after)).toEqual({
      payin: totals(before).payin,
      payout: totals(before).payout - 969,
    });
  });

  it('never takes the whole payout: the seller keeps 1 cent, the rest stays owed', () => {
    const before = lines(500, 0); // $5 item, free shipping: the seller gets $4.50
    const [line] = labelsLineItems(before, 'USD', 2500);
    expect(line.unitPrice).toEqual(new Money(449, 'USD'));
    expect(totals([...before, line]).payout).toBe(1);
  });

  it('makes no line when nothing is owed, the order pays 1 cent or less, or not in dollars', () => {
    expect(labelsLineItems(lines(5000), 'USD', 0)).toEqual([]);
    expect(labelsLineItems(lines(5000), 'USD', -100)).toEqual([]);
    expect(labelsLineItems(lines(5000), 'USD', 9.5)).toEqual([]);
    expect(labelsLineItems(lines(5000), 'EUR', 969)).toEqual([]);
    expect(withLabelsLine(lines(5000), null)).toEqual(lines(5000));
  });
});

describe('what the seller owes, at checkout', () => {
  const ask = (overrides = {}) =>
    checkoutLabelsOwed({
      sellerId: SELLER,
      transition: 'transition/request-payment',
      isSpeculative: false,
      client: fakeClient(salesWithLabel()),
      env: ON,
      sellerLocks: createMemberLocks(),
      log: jest.fn(),
      ...overrides,
    });

  it('reads it on a real payment request', async () => {
    const owed = await ask();
    expect(owed).toMatchObject({ owedCents: 969 });
    owed.release();
  });

  it('asks nothing for a price preview, other steps, or while a switch is off', async () => {
    const client = fakeClient(salesWithLabel());
    expect(await ask({ client, isSpeculative: true })).toBeNull();
    expect(await ask({ client, transition: 'transition/inquire' })).toBeNull();
    expect(
      await ask({ client, env: { ...ON, CAPESWAP_LABELS_PAYOUT_DEDUCTION_ENABLED: 'false' } })
    ).toBeNull();
    expect(await ask({ client, env: { ...ON, CAPESWAP_LABELS_ENABLED: '' } })).toBeNull();
    expect(client.get).not.toHaveBeenCalled();
    expect(isWanted('transition/request-payment-after-inquiry', ON)).toBe(true);
  });

  it('takes nothing when it cannot read what is owed, or nothing is owed', async () => {
    const log = jest.fn();
    expect(await ask({ client: fakeClient([], { fails: true }), log })).toBeNull();
    expect(log).toHaveBeenCalledWith({ event: 'checkout-owed-failed', reason: null, status: 503 });
    expect(await ask({ client: fakeClient([]) })).toBeNull();
  });

  it("makes the seller's next order wait until this one is made", async () => {
    const sellerLocks = createMemberLocks();
    const first = await ask({ sellerLocks });
    let secondDone = false;
    const second = ask({ sellerLocks }).then(owed => {
      secondDone = true;
      return owed;
    });
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(secondDone).toBe(false);
    first.release();
    (await second).release();
    expect(secondDone).toBe(true);
  });

  it("finds the seller on a listing's or an order's relationship", () => {
    expect(
      sellerIdOf({ relationships: { author: { data: { id: { uuid: SELLER } } } } }, 'author')
    ).toBe(SELLER);
    expect(sellerIdOf({ relationships: {} }, 'provider')).toBeNull();
  });
});
