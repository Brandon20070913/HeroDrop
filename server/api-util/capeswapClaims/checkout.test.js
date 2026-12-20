const checkout = require('./checkout');
const en = require('../../../src/translations/en.json');

const ON = { SEALED_PROTECTION: 'true', CLAIMS_FROM_PROCESS_VERSION: '8' };
const OFF = { SEALED_PROTECTION: 'false', CLAIMS_FROM_PROCESS_VERSION: '8' };
const T = name => `transition/${name}`;
const done = {
  attributes: {
    transitions: ['request-payment', 'confirm-payment', 'mark-delivered', 'mark-received'].map(
      n => ({ transition: T(n) })
    ),
  },
};
const lost = {
  attributes: {
    transitions: ['request-payment', 'mark-delivered', 'dispute', 'mark-received-from-disputed'].map(
      n => ({ transition: T(n) })
    ),
  },
};
const listingOf = (publicData, amount = 60000) => ({
  attributes: { publicData, price: { amount, currency: 'USD' } },
});
const body = (protectedData = {}) => ({
  processAlias: 'default-purchase/release-1',
  transition: T('request-payment'),
  params: { listingId: 'l1', protectedData },
});
const run = (options = {}) =>
  checkout.checkedCheckout({
    sdk: {},
    listing: listingOf({}),
    bodyParams: body(),
    transition: T('request-payment'),
    isSpeculative: false,
    env: ON,
    ownOrders: async () => [],
    ...options,
  });

describe('sealed item protection at checkout', () => {
  it('the saved words are the words on the checkbox', () => {
    expect(checkout.ACK_TEXT).toBe(en['CapeSwapSealed.checkout.checkbox']);
  });

  it('starts new orders on the claims alias only while on', () => {
    expect(checkout.withClaimsAlias(body(), ON).processAlias).toBe('default-purchase/claims-1');
    expect(checkout.withClaimsAlias(body(), OFF).processAlias).toBe('default-purchase/release-1');
    expect(
      checkout.withClaimsAlias(body(), { ...ON, CLAIMS_PROCESS_ALIAS: 'default-purchase/claims-test' })
        .processAlias
    ).toBe('default-purchase/claims-test');
    // Any other alias name is ignored
    expect(
      checkout.withClaimsAlias(body(), { ...ON, CLAIMS_PROCESS_ALIAS: 'default-purchase/whatever' })
        .processAlias
    ).toBe('default-purchase/claims-1');
  });

  it('changes nothing while off, and drops a sealed "yes" sent by the browser', async () => {
    const result = await run({
      env: OFF,
      listing: listingOf({ box: 'sealed', capeswapTrustedOnly: true }),
      bodyParams: body({ capeswapSealed: true, other: 1 }),
    });
    expect(result.params.protectedData).toEqual({ other: 1 });
  });

  describe('trusted buyers only (Fix 5)', () => {
    const trusted = listingOf({ capeswapTrustedOnly: true });
    it('refuses a buyer with fewer than 3 completed purchases, also on the price preview', async () => {
      for (const isSpeculative of [false, true]) {
        // eslint-disable-next-line no-await-in-loop
        await expect(
          run({ listing: trusted, isSpeculative, ownOrders: async () => [done] })
        ).rejects.toMatchObject({ status: 403, statusText: 'capeswapTrustedOnly/2/0' });
      }
    });
    it('refuses a buyer with a lost claim', async () => {
      await expect(
        run({ listing: trusted, ownOrders: async () => [done, done, done, lost] })
      ).rejects.toMatchObject({ statusText: 'capeswapTrustedOnly/0/1' });
    });
    it('lets a trusted buyer pay', async () => {
      const result = await run({ listing: trusted, ownOrders: async () => [done, done, done] });
      expect(result.params.listingId).toBe('l1');
    });
    it('does not apply under $500', async () => {
      const orders = jest.fn(async () => []);
      await run({ listing: listingOf({ capeswapTrustedOnly: true }, 49999), ownOrders: orders });
      expect(orders).not.toHaveBeenCalled();
    });
    it('also covers paying for an accepted offer and Klarna', async () => {
      for (const step of ['request-payment-for-offer', 'request-klarna-payment', 'request-payment-after-inquiry']) {
        // eslint-disable-next-line no-await-in-loop
        await expect(run({ listing: trusted, transition: T(step) })).rejects.toMatchObject({
          status: 403,
        });
      }
    });
    it('the checkout page reads the refusal', () => {
      expect(checkout.refusalOfText('capeswapTrustedOnly/2/0')).toEqual({
        kind: 'trusted',
        purchasesNeeded: 2,
        hasLostClaim: false,
      });
      expect(checkout.refusalOfText('capeswapSealedAck/missing')).toEqual({ kind: 'sealed' });
      expect(checkout.refusalOfText('Bad Request')).toBeNull();
    });
  });

  describe('the unboxing video box on a sealed item (Fix 1)', () => {
    const sealed = listingOf({ box: 'sealed' });
    it('refuses to pay without the box ticked', async () => {
      await expect(run({ listing: sealed })).rejects.toMatchObject({
        status: 409,
        statusText: 'capeswapSealedAck/missing',
      });
    });
    it('does not need it for the price preview', async () => {
      const result = await run({ listing: sealed, isSpeculative: true });
      expect(result.params.protectedData).toEqual({});
    });
    it('keeps the "yes" on the order', async () => {
      const result = await run({ listing: sealed, bodyParams: body({ capeswapSealed: true }) });
      expect(result.params.protectedData.capeswapSealed).toBe(true);
    });
    it('drops it on an item that is not sealed', async () => {
      const result = await run({
        listing: listingOf({ box: 'opened' }),
        bodyParams: body({ capeswapSealed: true }),
      });
      expect(result.params.protectedData).toEqual({});
    });
    it('saves the "yes", its time and the words on the order', async () => {
      const client = { post: jest.fn(async () => ({})) };
      await checkout.saveSealedAck({
        client,
        transactionId: 'tx1',
        bodyParams: body({ capeswapSealed: true }),
        now: Date.UTC(2027, 0, 21, 12),
      });
      expect(client.post).toHaveBeenCalledWith('transactions/update_metadata', {
        id: 'tx1',
        metadata: {
          capeswapSealedAck: {
            sealed: true,
            checkedAt: '2027-01-21T12:00:00.000Z',
            text: checkout.ACK_TEXT,
          },
        },
      });
    });
    it('saves nothing without the "yes"', async () => {
      const client = { post: jest.fn() };
      await checkout.saveSealedAck({ client, transactionId: 'tx1', bodyParams: body() });
      expect(client.post).not.toHaveBeenCalled();
    });
  });
});
