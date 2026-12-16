const { createRewardsJob, recordEarning, startRewardsJob } = require('./rewardsJob');
const core = require('../../../src/util/capeswapRewardsCore');

const ON = {
  NEW12_REWARDS_ENABLED: 'true',
  SHARETRIBE_INTEGRATION_CLIENT_ID: 'id',
  SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'secret',
};
const OFF = { ...ON, NEW12_REWARDS_ENABLED: 'false' };

const settings = {
  money: { sellerFeePercent: 10, premiumRewardsPercent: 2, freeAccountRewardsPercent: 0 },
  premium: { premiumOn: true, rewardsMonthlyCapUsd: 25, memberMetadataKey: 'premium' },
  gold: { goldOn: true, goldDiscountPercent: 3, memberMetadataKey: 'gold' },
  timeZone: 'America/Los_Angeles',
};
const NOW = Date.parse('2027-01-20T12:00:00.000Z');

const usd = amount => ({ amount, currency: 'USD' });
// An order as the Integration API sends it: plain string ids
const completedOrder = ({
  id = 'tx-1',
  metadata = {},
  last = 'transition/auto-complete',
  itemCents = 10500,
} = {}) => ({
  id,
  type: 'transaction',
  attributes: {
    processName: 'default-purchase',
    lastTransition: last,
    transitions: [
      { transition: 'transition/request-payment', createdAt: '2027-01-02T10:00:00.000Z' },
      { transition: 'transition/mark-received', createdAt: '2027-01-15T10:00:00.000Z' },
      { transition: last, createdAt: '2027-01-15T10:00:01.000Z' },
    ],
    lineItems: [
      {
        code: 'line-item/item',
        includeFor: ['customer', 'provider'],
        lineTotal: usd(itemCents),
        reversal: false,
      },
      {
        code: 'line-item/shipping-fee',
        includeFor: ['customer', 'provider'],
        lineTotal: usd(800),
        reversal: false,
      },
    ],
    metadata,
  },
  relationships: { customer: { data: { id: 'buyer-1', type: 'user' } } },
});
const buyer = metadata => ({ id: 'buyer-1', type: 'user', attributes: { profile: { metadata } } });
const noted = (premium, gold = false) => ({
  [core.METADATA_KEY]: { premium, gold, notedAt: '2027-01-02T10:00:00.000Z' },
});

const fakeClient = ({ tx, included = [], buyerOrders = [], events } = {}) => {
  const written = [];
  const client = {
    get: jest.fn((path, query) => {
      if (path === 'events/query') {
        const list = query.startAfterSequenceId != null ? [] : events || [];
        return Promise.resolve({ data: list });
      }
      if (path === 'transactions/show') {
        return Promise.resolve({ data: tx, included });
      }
      if (path === 'transactions/query') {
        return Promise.resolve({ data: buyerOrders, meta: { totalPages: 1 } });
      }
      if (path === 'users/show') {
        return Promise.resolve({ data: buyer({ premium: true }) });
      }
      return Promise.reject(new Error(`unexpected ${path}`));
    }),
    post: jest.fn((path, body) => {
      written.push(body);
      // What was written is on the order from now on
      tx.attributes.metadata = { ...tx.attributes.metadata, ...body.metadata };
      return Promise.resolve({});
    }),
  };
  return { client, written };
};

const completedEvent = (sequenceId, id = 'tx-1') => ({
  attributes: {
    sequenceId,
    resourceId: id,
    resource: { id, attributes: { lastTransition: 'transition/auto-complete' } },
  },
});

describe('CapeSwap Rewards job: recording what an order earned', () => {
  it('a Premium member (noted when paying): 2% of the item price, in the month it completed', async () => {
    const tx = completedOrder({ metadata: noted(true) });
    const { client, written } = fakeClient({ tx });
    const done = await recordEarning({ client, transactionId: 'tx-1', now: NOW, settings });
    expect(done).toEqual({ recorded: true, earnedCents: 210 });
    expect(written).toEqual([
      {
        id: 'tx-1',
        metadata: {
          capeswapRewards: {
            premium: true,
            gold: false,
            notedAt: '2027-01-02T10:00:00.000Z',
            decidedAt: 'payment',
            earnedCents: 210,
            month: '2027-01',
            completedAt: '2027-01-15T10:00:01.000Z',
            recordedAt: '2027-01-20T12:00:00.000Z',
          },
        },
      },
    ]);
    // The buyer's orders are read to count the month, never their profile again
    expect(client.get).not.toHaveBeenCalledWith('users/show', expect.anything());
  });

  it('records once: an order with its earning is skipped', async () => {
    const tx = completedOrder({ metadata: noted(true) });
    const { client, written } = fakeClient({ tx });
    await recordEarning({ client, transactionId: 'tx-1', now: NOW, settings });
    const again = await recordEarning({ client, transactionId: 'tx-1', now: NOW, settings });
    expect(again).toEqual({ recorded: false, skipped: 'already' });
    expect(written).toHaveLength(1);
  });

  it('a Gold member when paying earns nothing (and is recorded, so it is not read again)', async () => {
    const tx = completedOrder({ metadata: noted(true, true) });
    const { client, written } = fakeClient({ tx });
    const done = await recordEarning({ client, transactionId: 'tx-1', now: NOW, settings });
    expect(done).toEqual({ recorded: true, earnedCents: 0 });
    expect(written[0].metadata.capeswapRewards).toMatchObject({ earnedCents: 0, reason: 'gold' });
  });

  it('Premium when paying, even if no longer Premium now', async () => {
    const tx = completedOrder({ metadata: noted(true) });
    const { client } = fakeClient({ tx, included: [buyer({})] });
    const done = await recordEarning({ client, transactionId: 'tx-1', now: NOW, settings });
    expect(done.earnedCents).toBe(210);
  });

  it('no note from the payment: decided by what the buyer is when the order completes', async () => {
    const tx = completedOrder();
    const { client, written } = fakeClient({ tx, included: [buyer({ premium: true })] });
    const done = await recordEarning({ client, transactionId: 'tx-1', now: NOW, settings });
    expect(done.earnedCents).toBe(210);
    expect(written[0].metadata.capeswapRewards.decidedAt).toBe('completion');
  });

  it('up to the monthly cap, counting what the member earned that month on other orders', async () => {
    const tx = completedOrder({ metadata: noted(true) });
    const other = {
      id: 'tx-0',
      attributes: {
        lastTransition: 'transition/auto-complete',
        transitions: [],
        lineItems: [],
        metadata: { capeswapRewards: { earnedCents: 2400, month: '2027-01' } },
      },
    };
    const { client, written } = fakeClient({ tx, buyerOrders: [other, tx] });
    const done = await recordEarning({ client, transactionId: 'tx-1', now: NOW, settings });
    expect(done.earnedCents).toBe(100);
    expect(written[0].metadata.capeswapRewards.reason).toBe('cap');
  });

  it('a cancelled or refunded order earns nothing and nothing is written', async () => {
    const tx = completedOrder({ last: 'transition/cancel', metadata: noted(true) });
    const { client, written } = fakeClient({ tx });
    const done = await recordEarning({ client, transactionId: 'tx-1', now: NOW, settings });
    expect(done).toEqual({ recorded: false, skipped: 'notCompleted' });
    expect(written).toHaveLength(0);
  });

  it('keeps what else the order metadata holds', async () => {
    const tx = completedOrder({ metadata: { ...noted(true), saleRecord: { x: 1 } } });
    const { client, written } = fakeClient({ tx });
    await recordEarning({ client, transactionId: 'tx-1', now: NOW, settings });
    // update_metadata merges top-level keys: only "capeswapRewards" is sent
    expect(Object.keys(written[0].metadata)).toEqual(['capeswapRewards']);
  });
});

describe('CapeSwap Rewards job: the look every few minutes', () => {
  const log = jest.fn();

  it('switch off: reads nothing', async () => {
    const tx = completedOrder({ metadata: noted(true) });
    const { client } = fakeClient({ tx, events: [completedEvent(1)] });
    const job = createRewardsJob({ client, env: OFF, settings, now: () => NOW, log });
    expect(await job.pollOnce()).toEqual({ off: true });
    expect(client.get).not.toHaveBeenCalled();
    expect(startRewardsJob(OFF)).toBe(null);
  });

  it('finds a newly completed order and records it once', async () => {
    const tx = completedOrder({ metadata: noted(true) });
    const { client, written } = fakeClient({ tx, events: [completedEvent(7), completedEvent(8)] });
    const job = createRewardsJob({ client, env: ON, settings, now: () => NOW, log });
    expect(await job.pollOnce()).toEqual({ completed: 1, recorded: 1, skipped: 0, failed: 0 });
    expect(job.state().lastSequenceId).toBe(8);
    // The next look carries on after the last event: nothing new
    expect(await job.pollOnce()).toEqual({ completed: 0, recorded: 0, skipped: 0, failed: 0 });
    expect(written).toHaveLength(1);
    // The first look reads back a week (the seller numbers' look-back)
    expect(client.get).toHaveBeenCalledWith(
      'events/query',
      expect.objectContaining({ eventTypes: 'transaction/transitioned' })
    );
    // Its log line has counts only
    log.mock.calls.forEach(([entry]) => {
      expect(JSON.stringify(entry)).not.toMatch(/buyer-1|tx-1|210/);
    });
  });

  it('an order that failed is tried again on the next look', async () => {
    const tx = completedOrder({ metadata: noted(true) });
    const { client, written } = fakeClient({ tx, events: [completedEvent(1)] });
    client.post.mockImplementationOnce(() => Promise.reject(new Error('busy')));
    const job = createRewardsJob({ client, env: ON, settings, now: () => NOW, log });
    expect((await job.pollOnce()).failed).toBe(1);
    expect(job.state().retrying).toBe(1);
    expect((await job.pollOnce()).recorded).toBe(1);
    expect(written).toHaveLength(1);
    expect(job.state().retrying).toBe(0);
  });
});
