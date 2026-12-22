/**
 * Protection suite, Phase 4.2: a new seller's limit on open orders, and the prepared payout hold.
 */
const fs = require('fs');
const path = require('path');
const claimsCore = require('../../../src/util/capeswapClaimsCore');
const caps = require('./sellerCaps');
const hold = require('./payoutHold');
const { ENV: BASE, fakeOrders, paidOrder } = require('./testHelpers');

const ENV = { ...BASE, PROTECT_SELLER_CAPS: 'true' };
const SELLER = '00000000-0000-4000-8000-000000005001';
const T = name => `transition/${name}`;
const idFor = n => `00000000-0000-4000-8000-0000000000f${n}`;
const LINES = cents => [
  { code: 'line-item/item', quantity: 1, unitPrice: { amount: cents, currency: 'USD' } },
  { code: 'line-item/shipping-fee', quantity: 1, unitPrice: { amount: 1500, currency: 'USD' } },
];

const world = ({ sales = 0, founding = false, orders = [] } = {}) =>
  fakeOrders({
    users: [
      {
        id: SELLER,
        attributes: { profile: { metadata: { successfulSales: sales, foundingSeller: founding } } },
      },
    ],
    orders: orders.map(({ cents = 10000, steps = [] }, i) =>
      paidOrder({ id: idFor(i + 1), cents, steps: steps.map(s => [T(s), null, null]) })
    ),
  });
const buy = (w, cents, extra = {}) =>
  caps.assertSellerHasRoom({
    client: w.client,
    sellerId: SELLER,
    transition: T('request-payment'),
    lineItems: LINES(cents),
    env: ENV,
    ...extra,
  });
const REFUSED = { status: 409, statusText: 'capeswapSellerCap' };

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

describe("a new seller's limit", () => {
  it('lets two open orders in and refuses the third', async () => {
    await expect(buy(world(), 10000)).resolves.toBeUndefined();
    await expect(buy(world({ orders: [{}] }), 10000)).resolves.toBeUndefined();
    await expect(buy(world({ orders: [{}, {}] }), 10000)).rejects.toMatchObject(REFUSED);
  });

  it('counts the item price up to $750, without shipping', async () => {
    const w = () => world({ orders: [{ cents: 50000 }] });
    await expect(buy(w(), 25000)).resolves.toBeUndefined();
    await expect(buy(w(), 25001)).rejects.toMatchObject(REFUSED);
    await expect(buy(world(), 75000)).resolves.toBeUndefined();
    await expect(buy(world(), 75001)).rejects.toMatchObject(REFUSED);
  });

  it('counts orders on their way, delivered, in a claim or in a return, but not finished ones', async () => {
    const open = [
      ['mark-delivered'],
      ['mark-delivered', 'operator-mark-carrier-delivered'],
      ['mark-delivered', 'dispute'],
      ['mark-delivered', 'dispute', 'operator-approve-return'],
    ];
    for (const steps of open) {
      await expect(buy(world({ orders: [{ steps }, {}] }), 100)).rejects.toMatchObject(REFUSED);
    }
    for (const steps of [['cancel'], ['mark-delivered', 'mark-received', 'auto-complete']]) {
      await expect(buy(world({ orders: [{ steps }, {}] }), 100)).resolves.toBeUndefined();
    }
  });

  it('ends after two finished orders, and never applies to a founding seller', async () => {
    const orders = [{ cents: 90000 }, {}, {}];
    await expect(buy(world({ sales: 1, orders }), 100)).rejects.toMatchObject(REFUSED);
    await expect(buy(world({ sales: 2, orders }), 90000)).resolves.toBeUndefined();
    await expect(buy(world({ founding: true, orders }), 90000)).resolves.toBeUndefined();
  });

  it('follows the numbers in the server settings', async () => {
    const env = {
      ...ENV,
      PROTECT_CAP_MAX_ORDERS: '1',
      PROTECT_CAP_MAX_USD: '1000',
      PROTECT_CAP_ENDS_AT_SALES: '5',
    };
    await expect(buy(world({ sales: 4 }), 100000, { env })).resolves.toBeUndefined();
    await expect(buy(world({ sales: 4 }), 100001, { env })).rejects.toMatchObject(REFUSED);
    const one = world({ sales: 4, orders: [{}] });
    await expect(buy(one, 100, { env })).rejects.toMatchObject(REFUSED);
    await expect(buy(world({ sales: 5, orders: [{}] }), 100, { env })).resolves.toBeUndefined();
  });

  it('never refuses the payment of an accepted offer, and nothing while off or unreadable', async () => {
    const full = world({ orders: [{}, {}] });
    const transition = T('request-payment-for-offer');
    await expect(buy(full, 100, { transition })).resolves.toBeUndefined();
    await expect(buy(full, 100, { env: BASE })).resolves.toBeUndefined();
    const client = { get: async () => Promise.reject(new Error('down')) };
    await expect(buy({ client }, 90000)).resolves.toBeUndefined();
  });

  it('knows every step of the order process that leaves an order open', () => {
    const file = path.resolve(
      __dirname,
      '../../../ext/sealed-protection/default-purchase/process.edn'
    );
    const edn = fs.readFileSync(file, 'utf8');
    const steps = [
      ...edn.matchAll(/\{:name :transition\/([\w-]+),([\s\S]*?):to :state\/([\w-]+)\}/g),
    ];
    expect(steps.length).toBeGreaterThan(60);
    const openStates = [
      'pending-payment',
      'klarna-pending-payment',
      'offer-accepted',
      'offer-pending-payment',
      'purchased',
      'delivered',
      'carrier-delivered',
      ...claimsCore.OPEN_CLAIM_STATES,
    ];
    const open = steps.filter(([, , , to]) => openStates.includes(to)).map(([, name]) => T(name));
    expect([...new Set(caps.OPEN_STEPS)].sort()).toEqual([...new Set(open)].sort());
  });
});

describe('the prepared payout hold', () => {
  const ALLOWED = {
    ...BASE,
    PROTECT_PAYOUT_HOLDS: 'true',
    PROTECT_HOLDS_FROM_PROCESS_VERSION: '9',
    PROTECT_TRANSFERS_STRIPE_KEY: 'rk_test_transfers0123',
  };
  const tx = (version, ...steps) =>
    paidOrder({ id: idFor(1), processVersion: version, steps: steps.map(s => [T(s), null, null]) });
  const transfer = { transferId: 'tr_abcdefgh1234', amountCents: 5000, transactionId: idFor(1) };

  it('does nothing until it is allowed', async () => {
    const transport = jest.fn();
    const w = world();
    const order = tx(9, 'mark-delivered');
    const ask = { client: w.client, tx: order, why: 'admin', by: 'a' };
    expect(await hold.askForHold({ ...ask, env: BASE })).toEqual({ saved: null, problem: 'off' });
    expect(hold.holdStepFor({ tx: order, want: 'hold', env: BASE })).toBeNull();
    const taken = await hold.takeBackPayout({ ...transfer, env: BASE, transport });
    expect(taken).toEqual({ done: false, problem: 'off' });
    expect(transport).not.toHaveBeenCalled();
    expect(w.writes).toEqual([]);
  });

  it('knows which step holds, frees or stops an order, on the new process version only', () => {
    const stepFor = (order, want) => hold.holdStepFor({ tx: order, want, env: ALLOWED });
    expect(stepFor(tx(8, 'mark-delivered'), 'hold')).toBeNull();
    expect(stepFor(tx(9, 'mark-delivered'), 'hold')).toBe(T('operator-hold-payout-from-delivered'));
    expect(stepFor(tx(9), 'hold')).toBeNull();
    const held = tx(9, 'mark-delivered', 'operator-hold-payout-from-delivered');
    expect(stepFor(held, 'release')).toBe(T('operator-release-payout'));
    expect(stepFor(held, 'bank-dispute')).toBe(T('operator-freeze-from-payout-hold'));
    expect(stepFor(tx(9), 'bank-dispute')).toBe(T('operator-freeze-from-purchased'));
    const frozen = tx(9, 'operator-freeze-from-purchased');
    expect(stepFor(frozen, 'bank-dispute')).toBeNull();
  });

  it('takes a payout back once, with the restricted key', async () => {
    const transport = jest.fn(async () => ({ ok: true, status: 200 }));
    const done = await hold.takeBackPayout({ ...transfer, env: ALLOWED, transport });
    expect(done).toEqual({ done: true, problem: null });
    const [url, { headers, body }] = transport.mock.calls[0];
    expect(url).toBe('https://api.stripe.com/v1/transfers/tr_abcdefgh1234/reversals');
    expect(headers['Idempotency-Key']).toContain(idFor(1));
    expect(body).toBe('amount=5000');
    const bad = await hold.takeBackPayout({ ...transfer, amountCents: 0, env: ALLOWED, transport });
    expect(bad.problem).toBe('bad-request');
  });
});
