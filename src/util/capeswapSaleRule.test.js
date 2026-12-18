/**
 * Fix round 2, fix 4: CapeSwap's one rule for a sale (isSale in capeswapSellerStatsCore.js).
 *
 * A sale counts once the order is delivered ("Waiting for review" or "Completed") and was never
 * cancelled or refunded. Paid orders still waiting for delivery do not count yet. Unpaid,
 * expired, cancelled and refunded orders never count.
 */
const fs = require('fs');
const path = require('path');
const {
  DELIVERED_TRANSITIONS,
  SALE_TRANSITIONS,
  isSale,
  isSuccessfulSale,
  isCompletedOrder,
  saleCountedAt,
  countSuccessfulSales,
} = require('./capeswapSellerStatsCore');

const at = minutes => new Date(Date.UTC(2026, 11, 1, 12, minutes)).toISOString();
const order = names => ({
  attributes: {
    lastTransition: names[names.length - 1],
    transitions: names.map((transition, i) => ({ transition, createdAt: at(i) })),
  },
});

const PAID = ['transition/request-payment', 'transition/confirm-payment'];
const SHIPPED = [...PAID, 'transition/mark-delivered'];
const RECEIVED = [...SHIPPED, 'transition/mark-received'];
const COMPLETED = [...RECEIVED, 'transition/auto-complete'];
const REVIEWED = [...COMPLETED, 'transition/review-1-by-customer'];

describe('One rule for a sale', () => {
  it('counts delivered orders: "Waiting for review" and "Completed"', () => {
    expect(isSale(order(RECEIVED))).toBe(true);
    expect(isSale(order(COMPLETED))).toBe(true);
    expect(isSale(order(REVIEWED))).toBe(true);
    // Delivered after the carrier's tracking, or after a claim the seller won
    expect(
      isSale(
        order([
          ...SHIPPED,
          'transition/mark-carrier-delivered',
          'transition/auto-mark-received-after-carrier-delivered',
        ])
      )
    ).toBe(true);
    expect(
      isSale(order([...SHIPPED, 'transition/dispute', 'transition/mark-received-from-disputed']))
    ).toBe(true);
  });

  it('does not count paid orders still waiting for delivery', () => {
    expect(isSale(order(PAID))).toBe(false);
    expect(isSale(order(SHIPPED))).toBe(false);
    expect(isSale(order([...SHIPPED, 'transition/mark-carrier-delivered']))).toBe(false);
    expect(isSale(order([...SHIPPED, 'transition/dispute']))).toBe(false);
  });

  it('never counts unpaid, expired, cancelled or refunded orders', () => {
    expect(isSale(order(['transition/request-payment']))).toBe(false);
    expect(isSale(order(['transition/request-payment', 'transition/expire-payment']))).toBe(false);
    expect(
      isSale(order(['transition/request-klarna-payment', 'transition/expire-klarna-payment']))
    ).toBe(false);
    expect(isSale(order([...PAID, 'transition/cancel']))).toBe(false);
    expect(
      isSale(order([...SHIPPED, 'transition/dispute', 'transition/cancel-from-disputed']))
    ).toBe(false);
    expect(isSale({ attributes: {} })).toBe(false);
  });

  it('is the rule behind the older name and the counts', () => {
    expect(isSuccessfulSale).toBe(isSale);
    const txs = [order(PAID), order(SHIPPED), order(RECEIVED), order(COMPLETED), order(REVIEWED)];
    expect(countSuccessfulSales(txs)).toBe(3);
  });

  it('a sale counts from the moment the order was delivered', () => {
    expect(saleCountedAt(order(COMPLETED))).toBe(Date.parse(at(3)));
    expect(saleCountedAt(order(SHIPPED))).toBeNull();
  });

  it('the money rules keep reading "completed" as before', () => {
    expect(isCompletedOrder(order(RECEIVED))).toBe(false);
    expect(isCompletedOrder(order(COMPLETED))).toBe(true);
    expect(isCompletedOrder(order([...COMPLETED, 'transition/cancel']))).toBe(false);
  });
});

// The purchase processes CapeSwap runs on Sharetribe (read as text: name, from, to)
const PROCESS_FILES = [
  'ext/transaction-processes/default-purchase/process.edn',
  'ext/launch-basics/default-purchase/process.edn',
  'ext/offers/default-purchase/process.edn',
  'ext/klarna/default-purchase/process.edn',
];
const stepsOfProcess = file => {
  const text = fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
  return text
    .split('{:name :transition/')
    .slice(1)
    .map(chunk => {
      const body = chunk.split('{:name :notification/')[0];
      const from = body.match(/:from :state\/([\w-]+)/);
      const to = body.match(/:to :state\/([\w-]+)/);
      return {
        name: `transition/${chunk.match(/^[\w-]+/)[0]}`,
        from: from ? from[1] : null,
        to: to ? to[1] : null,
      };
    });
};
const DELIVERED_STATES = [
  'received',
  'completed',
  'reviewed-by-customer',
  'reviewed-by-provider',
  'reviewed',
];

describe('The rule matches the purchase processes', () => {
  PROCESS_FILES.forEach(file => {
    const steps = stepsOfProcess(file);

    it(`${file}: every step into "received" is a delivered step`, () => {
      const intoReceived = steps.filter(s => s.to === 'received').map(s => s.name);
      expect(intoReceived.length).toBeGreaterThan(0);
      intoReceived.forEach(name => expect(DELIVERED_TRANSITIONS).toContain(name));
    });

    it(`${file}: every step into a delivered state makes a sale`, () => {
      steps
        .filter(s => DELIVERED_STATES.includes(s.to))
        .forEach(s => expect(SALE_TRANSITIONS).toContain(s.name));
    });

    it(`${file}: nothing cancels or refunds an order once it is delivered`, () => {
      steps
        .filter(s => DELIVERED_STATES.includes(s.from))
        .forEach(s => {
          expect(DELIVERED_STATES).toContain(s.to);
          expect(s.name).not.toMatch(/cancel|refund/);
        });
    });
  });
});
