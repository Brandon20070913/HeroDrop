/**
 * Fix round 2, check 0: an item's stock goes back exactly once when a payment expires.
 *
 * Sharetribe's own order process holds the item when the buyer presses Pay (a pending stock
 * reservation, -1) and gives it back when the payment expires (the reservation is declined,
 * +1). CapeSwap's server must never add it back a second time, or a sold item could sell twice.
 *
 * This test plays a listing with 1 in stock through one expired payment and then one paid
 * order, with the order watcher (the only CapeSwap code that runs on order steps and can write
 * stock) reading every step, some of them twice. The listing must end with 0 in stock.
 */
const fs = require('fs');
const path = require('path');
const watch = require('./orderWatch');

const LISTING = '6b17c842-2751-4ba1-bb8b-290b0a5f5a96';
const SELLER = '6b1260c9-5fc6-4123-ac37-32b8a7061aaa';
const ALL_ON = {
  FEATURE_BUNDLES_ENABLED: 'true',
  FEATURE_SHOP_SALES_ENABLED: 'true',
  FEATURE_CREATOR_CODES_ENABLED: 'true',
  FEATURE_SELLER_INVITES_ENABLED: 'true',
};

// A pretend Sharetribe: one listing's stock, the order process's own stock actions, and the
// Integration API calls the watcher makes
const fakeMarketplace = startStock => {
  let stock = startStock;
  const reservations = {};
  const stockWrites = [];
  const process = {
    // :action/create-pending-stock-reservation
    requestPayment: txId => {
      if (stock < 1) {
        throw new Error('out of stock');
      }
      stock -= 1;
      reservations[txId] = 'pending';
    },
    // :action/accept-stock-reservation
    confirmPayment: txId => {
      reservations[txId] = 'accepted';
    },
    // :action/decline-stock-reservation
    expirePayment: txId => {
      if (reservations[txId] === 'pending') {
        stock += 1;
      }
      reservations[txId] = 'declined';
    },
  };
  const client = {
    get: async (p, query) => {
      if (p === 'transactions/show') {
        return { data: { id: query.id, attributes: { metadata: {} } } };
      }
      if (p === 'users/show') {
        return { data: { id: query.id, attributes: { profile: { metadata: {} } } } };
      }
      if (p === 'transactions/query') {
        return { data: [], included: [], meta: { totalPages: 1 } };
      }
      throw new Error(`unexpected ${p}`);
    },
    post: async (p, body) => {
      if (p === 'stock_adjustments/create') {
        stockWrites.push(p);
        stock += body.quantity;
      }
      if (p === 'stock/compare_and_set') {
        stockWrites.push(p);
        stock = body.newTotal;
      }
      return { data: {} };
    },
  };
  return { client, process, stockWrites, stockNow: () => stock };
};

const stepEvent = (txId, lastTransition) => ({
  attributes: {
    eventType: 'transaction/transitioned',
    resourceId: txId,
    resource: {
      id: txId,
      attributes: {
        lastTransition,
        // A plain order: the listing's own item and its shipping, no bundle lines
        lineItems: [
          { code: 'line-item/item', reversal: false, quantity: 1 },
          { code: 'line-item/shipping-fee', reversal: false, quantity: 1 },
        ],
        protectedData: {},
        metadata: {},
      },
      relationships: {
        provider: { data: { id: SELLER } },
        listing: { data: { id: LISTING } },
      },
    },
  },
});

const handle = (client, events) =>
  watch.createOrderHandler({ client, keeper: null, env: ALL_ON }).handle(events);

describe('Stock goes back exactly once when a payment expires', () => {
  ['transition/expire-payment', 'transition/expire-klarna-payment'].forEach(expireStep => {
    it(`stock 1, one ${expireStep}, then one paid order: stock ends at 0`, async () => {
      const market = fakeMarketplace(1);
      const { client, process } = market;

      // 1. A buyer presses Pay and never pays: the process holds the item, then gives it back
      process.requestPayment('tx-unpaid');
      expect(market.stockNow()).toBe(0);
      process.expirePayment('tx-unpaid');
      expect(market.stockNow()).toBe(1);
      // The watcher reads the step, and once more (events can be read again after a restart)
      await handle(client, [stepEvent('tx-unpaid', expireStep)]);
      await handle(client, [stepEvent('tx-unpaid', expireStep)]);
      expect(market.stockNow()).toBe(1);

      // 2. Another buyer pays for it
      process.requestPayment('tx-paid');
      process.confirmPayment('tx-paid');
      await handle(client, [stepEvent('tx-paid', 'transition/confirm-payment')]);

      expect(market.stockNow()).toBe(0);
      expect(market.stockWrites).toEqual([]);
      // A third buyer can't take it
      expect(() => process.requestPayment('tx-third')).toThrow('out of stock');
    });
  });

  it('only the bundle code writes stock on the server, and only for a bundle’s other items', () => {
    const serverRoot = path.join(__dirname, '..', '..');
    const files = [];
    const walk = dir =>
      fs.readdirSync(dir, { withFileTypes: true }).forEach(entry => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory() && entry.name !== 'node_modules') {
          walk(full);
        } else if (/\.js$/.test(entry.name) && !/\.test\.js$/.test(entry.name)) {
          files.push(full);
        }
      });
    walk(serverRoot);
    const writers = files
      .filter(f =>
        /stock_adjustments\/create|stock\/compare_and_set/.test(fs.readFileSync(f, 'utf8'))
      )
      .map(f => path.relative(serverRoot, f));
    expect(writers).toEqual([path.join('api-util', 'capeswapDeals', 'bundles.js')]);
  });
});
