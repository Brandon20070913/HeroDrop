const {
  checkoutRewards,
  createMemberLocks,
  lineItemsOption,
  notePayment,
  readBalance,
  transactionIdOf,
} = require('./rewards');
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

const usd = amount => ({ amount, currency: 'USD' });
const earnedOrder = (cents, month = '2027-01') => ({
  attributes: {
    lastTransition: 'transition/auto-complete',
    transitions: [{ transition: 'transition/auto-complete' }],
    lineItems: [],
    metadata: { [core.METADATA_KEY]: { premium: true, gold: false, earnedCents: cents, month } },
  },
});
const usedOrder = (cents, last = 'transition/confirm-payment') => ({
  attributes: {
    lastTransition: last,
    transitions: [{ transition: last }],
    lineItems: [
      {
        code: core.LINE_ITEM_REWARDS,
        includeFor: ['customer'],
        lineTotal: usd(-cents),
        reversal: false,
      },
    ],
    metadata: {},
  },
});

const fakeSdk = ({ metadata = { premium: true }, orders = [], pages = 1 } = {}) => ({
  currentUser: {
    show: jest.fn(() =>
      Promise.resolve({
        data: { data: { id: { uuid: 'buyer-1' }, attributes: { profile: { metadata } } } },
      })
    ),
  },
  transactions: {
    query: jest.fn(() => Promise.resolve({ data: { data: orders, meta: { totalPages: pages } } })),
  },
});

describe('CapeSwap Rewards at checkout (server)', () => {
  it('switch off: asks Sharetribe nothing and changes nothing', async () => {
    const sdk = fakeSdk();
    const found = await checkoutRewards({
      sdk,
      orderData: { useRewards: true },
      transition: 'transition/request-payment',
      isSpeculative: false,
      env: OFF,
      settings,
    });
    expect(found).toBe(null);
    expect(sdk.currentUser.show).not.toHaveBeenCalled();
    expect(sdk.transactions.query).not.toHaveBeenCalled();
    expect(lineItemsOption(found)).toEqual({});
  });

  it('switch on without the Integration API keys: off', async () => {
    const sdk = fakeSdk();
    const found = await checkoutRewards({
      sdk,
      orderData: { useRewards: true },
      transition: 'transition/request-payment',
      env: { NEW12_REWARDS_ENABLED: 'true' },
      settings,
    });
    expect(found).toBe(null);
  });

  it('only for a payment request, never for other steps', async () => {
    const sdk = fakeSdk();
    const found = await checkoutRewards({
      sdk,
      orderData: { useRewards: true },
      transition: 'transition/inquire',
      env: ON,
      settings,
    });
    expect(found).toBe(null);
    expect(sdk.currentUser.show).not.toHaveBeenCalled();
  });

  it('not asked to use rewards: notes the buyer, reads no balance, adds no line', async () => {
    const sdk = fakeSdk({ metadata: { premium: true, gold: true } });
    const found = await checkoutRewards({
      sdk,
      orderData: {},
      transition: 'transition/request-payment',
      env: ON,
      settings,
    });
    expect(found).toMatchObject({
      userId: 'buyer-1',
      status: { premium: true, gold: true },
      wantsRewards: false,
    });
    expect(sdk.transactions.query).not.toHaveBeenCalled();
    expect(lineItemsOption(found)).toEqual({});
  });

  it('asked to use rewards: the server reads the balance itself', async () => {
    const sdk = fakeSdk({ orders: [earnedOrder(500), usedOrder(120)] });
    const found = await checkoutRewards({
      sdk,
      // Anything else the browser sends is never read
      orderData: { useRewards: true, rewardsAvailableInCents: 999999 },
      transition: 'transition/request-payment-after-inquiry',
      isSpeculative: true,
      env: ON,
      settings,
    });
    expect(found.availableInCents).toBe(380);
    expect(lineItemsOption(found)).toEqual({ rewardsAvailableInCents: 380 });
    expect(sdk.transactions.query).toHaveBeenCalledWith(
      expect.objectContaining({ only: 'order', perPage: 100, page: 1 })
    );
  });

  it('"useRewards" must be exactly true', async () => {
    const sdk = fakeSdk({ orders: [earnedOrder(500)] });
    const found = await checkoutRewards({
      sdk,
      orderData: { useRewards: 'true' },
      transition: 'transition/request-payment',
      env: ON,
      settings,
    });
    expect(lineItemsOption(found)).toEqual({});
  });

  it('a balance that can not be read uses nothing', async () => {
    const sdk = fakeSdk();
    sdk.transactions.query.mockImplementation(() => Promise.reject(new Error('down')));
    const spy = jest.spyOn(console, 'log').mockImplementation(() => {});
    const found = await checkoutRewards({
      sdk,
      orderData: { useRewards: true },
      transition: 'transition/request-payment',
      isSpeculative: true,
      env: ON,
      settings,
    });
    spy.mockRestore();
    expect(found.availableInCents).toBe(0);
    expect(lineItemsOption(found)).toEqual({ rewardsAvailableInCents: 0 });
  });

  it("one member's real payments run one after another, so a balance can't be spent twice", async () => {
    const memberLocks = createMemberLocks();
    const sdk = fakeSdk({ orders: [earnedOrder(500)] });
    const ask = () =>
      checkoutRewards({
        sdk,
        orderData: { useRewards: true },
        transition: 'transition/request-payment',
        isSpeculative: false,
        env: ON,
        settings,
        memberLocks,
      });
    const first = await ask();
    let secondDone = false;
    const second = ask().then(found => {
      secondDone = true;
      return found;
    });
    await new Promise(resolve => setTimeout(resolve, 20));
    // The second waits until the first order was made (its line now counts as used)
    expect(secondDone).toBe(false);
    sdk.transactions.query.mockImplementation(() =>
      Promise.resolve({
        data: { data: [earnedOrder(500), usedOrder(500)], meta: { totalPages: 1 } },
      })
    );
    first.release();
    const found = await second;
    expect(found.availableInCents).toBe(0);
    found.release();
    expect(memberLocks.size()).toBe(0);
  });

  it('a lock that is never released opens by itself', async () => {
    jest.useFakeTimers();
    const memberLocks = createMemberLocks({ maxHoldMs: 1000 });
    await memberLocks.acquire('m');
    const next = memberLocks.acquire('m');
    jest.advanceTimersByTime(1001);
    jest.useRealTimers();
    const release = await next;
    release();
    expect(memberLocks.size()).toBe(0);
  });
});

describe('CapeSwap Rewards balance (server)', () => {
  it("counts every page of the member's orders", async () => {
    const sdk = fakeSdk();
    sdk.transactions.query
      .mockImplementationOnce(() =>
        Promise.resolve({ data: { data: [earnedOrder(300)], meta: { totalPages: 2 } } })
      )
      .mockImplementationOnce(() =>
        Promise.resolve({ data: { data: [earnedOrder(200, '2026-12')], meta: { totalPages: 2 } } })
      );
    const now = Date.parse('2027-01-20T12:00:00.000Z');
    expect(await readBalance(sdk, { now, settings })).toEqual({
      earnedCents: 500,
      usedCents: 0,
      earnedThisMonthCents: 300,
      balanceCents: 500,
      monthlyCapCents: 2500,
    });
  });

  it('too many orders to count: an error, never a guess', async () => {
    const sdk = fakeSdk({ orders: [earnedOrder(1)], pages: 99 });
    await expect(readBalance(sdk, { settings })).rejects.toMatchObject({ status: 413 });
  });
});

describe('CapeSwap Rewards payment note', () => {
  it('writes Premium and Gold on the new order through the Integration API', async () => {
    const client = { post: jest.fn(() => Promise.resolve({})) };
    const written = await notePayment({
      client,
      transactionId: 'tx-1',
      status: { premium: true, gold: false },
      now: Date.parse('2027-01-05T10:00:00.000Z'),
    });
    expect(written).toBe(true);
    expect(client.post).toHaveBeenCalledWith('transactions/update_metadata', {
      id: 'tx-1',
      metadata: {
        capeswapRewards: { premium: true, gold: false, notedAt: '2027-01-05T10:00:00.000Z' },
      },
    });
  });

  it('never throws, and does nothing without a client or an order', async () => {
    const spy = jest.spyOn(console, 'log').mockImplementation(() => {});
    const client = { post: jest.fn(() => Promise.reject(new Error('down'))) };
    expect(await notePayment({ client, transactionId: 'tx-1', status: { premium: true } })).toBe(
      false
    );
    expect(await notePayment({ client: null, transactionId: 'tx-1', status: {} })).toBe(false);
    expect(await notePayment({ client, transactionId: null, status: {} })).toBe(false);
    spy.mockRestore();
  });

  it("reads the new order's ID from the SDK's answer", () => {
    expect(transactionIdOf({ data: { data: { id: { uuid: 'tx-1' } } } })).toBe('tx-1');
    expect(transactionIdOf({ data: { data: { id: 'tx-2' } } })).toBe('tx-2');
    expect(transactionIdOf({})).toBe(null);
  });
});
