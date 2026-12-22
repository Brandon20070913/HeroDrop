/**
 * CapeSwap offers, Build 6B (OFFERS_AUTOPAY): "Pay automatically if the seller accepts", with
 * a stand-in for Sharetribe.
 */
const { types } = require('sharetribe-flex-sdk');

jest.mock('../sdk', () => ({
  fetchCommission: jest.fn(),
}));

const sdkUtil = require('../sdk');
const offers = require('./index');
const identifiers = require('../capeswapAntiScam/identifiers');
const { ENV: STORAGE } = require('../capeswapProtection/testHelpers');
const autopay = require('./autopay');
const { createIntegrationClient } = require('../capeswapSellerStats/integrationClient');

const { Money, UUID } = types;
const LISTING = '0a0b0c0d-0000-4000-8000-000000000001';
const TX = '0a0b0c0d-0000-4000-8000-0000000000aa';
const BUYER = 'buyer-1';
const SELLER = 'seller-1';
const NOW = Date.parse('2026-12-16T10:00:00.000Z');
const AT = '2026-12-16T10:00:00.000Z';
const ON = { OFFERS: 'true', OFFERS_AUTOPAY: 'true', CHECKOUT_FAST: 'true' };
const step = name => `transition/${name}`;

const ADDRESS = {
  id: 'home01',
  name: 'Sam Sample',
  phone: '',
  line1: '1 Sample St',
  line2: '',
  postal: '90001',
  city: 'Los Angeles',
  state: 'CA',
  country: 'US',
  isDefault: true,
};

const commissionAsset = {
  data: {
    data: [{ type: 'jsonAsset', attributes: { data: { providerCommission: { percentage: 10 } } } }],
  },
};

const listingOf = ({ price = 10000, publicData = {} } = {}) => ({
  id: new UUID(LISTING),
  type: 'listing',
  attributes: {
    state: 'published',
    deleted: false,
    price: new Money(price, 'USD'),
    metadata: {},
    publicData: {
      unitType: 'item',
      listingType: 'sell-items',
      shippingEnabled: true,
      shippingPriceInSubunitsOneItem: 500,
      ...publicData,
    },
  },
  relationships: {
    author: { data: { id: new UUID(SELLER), type: 'user' } },
    currentStock: { data: { id: new UUID('stock-1'), type: 'stock' } },
  },
});
const includedOf = stock => [
  { id: new UUID(SELLER), type: 'user', attributes: { profile: {} } },
  { id: new UUID('stock-1'), type: 'stock', attributes: { quantity: stock } },
];
const userOf = (id = BUYER, profile = {}) => ({
  id: new UUID(id),
  type: 'currentUser',
  attributes: { emailVerified: true, banned: false, deleted: false, profile },
});
// The buyer's own account as Sharetribe gives it, with the saved card
const accountOf = ({ card = true, book = [ADDRESS], metadata = {} } = {}) => ({
  data: {
    data: {
      ...userOf(BUYER, { privateData: { capeswapAddressBook: book }, metadata }),
      relationships: card ? { stripeCustomer: { data: { id: new UUID('sc-1') } } } : {},
    },
    included: card
      ? [
          { id: new UUID('sc-1'), type: 'stripeCustomer', attributes: {} },
          {
            id: new UUID('pm-1'),
            type: 'stripePaymentMethod',
            attributes: { card: { brand: 'visa', last4Digits: '4242' } },
          },
        ]
      : [],
  },
});
const choiceOf = (extra = {}) => ({
  forInCents: 8000,
  maxTotalInCents: 8500,
  addressId: 'home01',
  at: AT,
  ...extra,
});
const offerTx = ({ last, note }) => ({
  id: new UUID(TX),
  type: 'transaction',
  attributes: {
    lastTransition: step(last),
    lastTransitionedAt: AT,
    metadata: { capeswapOffer: note },
    lineItems: [],
  },
  relationships: {
    listing: { data: { id: new UUID(LISTING), type: 'listing' } },
    customer: { data: { id: new UUID(BUYER), type: 'user' } },
    provider: { data: { id: new UUID(SELLER), type: 'user' } },
  },
});

let sdk;
let trustedSdk;
let client;

const setUp = ({
  listing = listingOf(),
  tx = null,
  account = accountOf(),
  hidden = {},
  // What the Integration API says about the buyer and about the order afterwards
  buyerProfile = { privateData: { capeswapAddressBook: [ADDRESS] }, metadata: {} },
  lastAfter = step('accept-offer-1'),
  charge = async () => ({}),
} = {}) => {
  sdk = {
    currentUser: { show: jest.fn().mockResolvedValue(account) },
    listings: {
      show: jest.fn().mockResolvedValue({ data: { data: listing, included: includedOf(1) } }),
    },
    transactions: {
      show: jest.fn().mockResolvedValue({
        data: { data: tx, included: [listing, ...includedOf(1)] },
      }),
      query: jest.fn().mockResolvedValue({ data: { data: [], meta: { totalPages: 1 } } }),
      transition: jest.fn().mockResolvedValue({ data: { data: { id: new UUID(TX) } } }),
    },
  };
  trustedSdk = {
    transactions: {
      initiate: jest.fn().mockResolvedValue({ data: { data: { id: new UUID(TX) } } }),
      transition: jest.fn().mockResolvedValue({ data: { data: { id: new UUID(TX) } } }),
    },
  };
  client = {
    get: jest.fn(async path => {
      if (path === 'users/show') {
        return { data: { id: BUYER, attributes: { profile: buyerProfile } } };
      }
      if (path === 'transactions/show') {
        return { data: { id: TX, attributes: { lastTransition: lastAfter } } };
      }
      // The listing: the seller's hidden amounts
      return { data: { attributes: { privateData: { capeswapOfferAuto: hidden }, metadata: {} } } };
    }),
    post: jest.fn(async path => (path === 'transactions/transition' ? charge() : {})),
  };
  sdkUtil.fetchCommission.mockResolvedValue(commissionAsset);
};

const make = (extra = {}) =>
  offers.makeOffer({
    sdk,
    getTrustedSdk: async () => trustedSdk,
    client,
    user: userOf(),
    listingId: LISTING,
    amountInCents: 8000,
    autopay: true,
    // The sheet showed $80.00 and the listing's $5.00 shipping
    seenTotalInCents: 8500,
    env: ON,
    now: NOW,
    ...extra,
  });
const accept = (extra = {}) =>
  offers.answerOffer({
    sdk,
    getTrustedSdk: async () => trustedSdk,
    client,
    user: userOf(SELLER),
    transactionId: TX,
    action: 'accept',
    env: ON,
    now: NOW,
    ...extra,
  });
const problemOf = async promise => {
  try {
    await promise;
    return null;
  } catch (e) {
    return offers.isOfferError(e) ? e.problem : `not an offer error: ${e.message}`;
  }
};
const postsTo = path => client.post.mock.calls.filter(call => call[0] === path);
const pendingNote = (extra = {}) => ({
  amounts: [{ by: 'customer', inCents: 8000, at: AT }],
  autopayOk: true,
  autopay: choiceOf(),
  ...extra,
});
const refusal = (status, codes) => {
  const error = new Error('refused');
  error.status = status;
  error.codes = codes;
  return error;
};

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('autopay: the switch', () => {
  it('needs OFFERS, OFFERS_AUTOPAY and the address book of CHECKOUT_FAST', () => {
    expect(autopay.isAutopayOn(ON)).toBe(true);
    expect(autopay.isAutopayOn({ OFFERS_AUTOPAY: 'true', CHECKOUT_FAST: 'true' })).toBe(false);
    expect(autopay.isAutopayOn({ OFFERS: 'true', CHECKOUT_FAST: 'true' })).toBe(false);
    expect(autopay.isAutopayOn({ ...ON, OFFERS_AUTOPAY: 'yes' })).toBe(false);
    // Without the faster checkout no buyer can save or change an address
    expect(autopay.isAutopayOn({ OFFERS: 'true', OFFERS_AUTOPAY: 'true' })).toBe(false);
  });

  it('starts new offers on the process version with the autopay step only while it is on', () => {
    expect(autopay.processAliasFor(ON)).toBe('default-purchase/offers-2');
    expect(autopay.processAliasFor({ OFFERS: 'true' })).toBe('default-purchase/offers-1');
  });
});

describe('autopay: what the offer sheet is told', () => {
  it('says nothing while the build is off', async () => {
    setUp();
    expect(await autopay.sheetInfoFor({ sdk, listing: listingOf(), env: { OFFERS: 'true' } })).toBe(
      null
    );
    expect(sdk.currentUser.show).not.toHaveBeenCalled();
  });

  it('says nothing for a listing that does not ship', async () => {
    setUp();
    const pickupOnly = listingOf({ publicData: { shippingEnabled: false } });
    expect(await autopay.sheetInfoFor({ sdk, listing: pickupOnly, env: ON })).toBe(null);
  });

  it('gives the card’s last 4 digits and the default address when both are saved', async () => {
    setUp();
    expect(await autopay.sheetInfoFor({ sdk, listing: listingOf(), env: ON })).toEqual({
      ready: true,
      needs: [],
      card: { brand: 'visa', last4: '4242' },
      addressLines: ['Sam Sample', '1 Sample St', 'Los Angeles, CA 90001'],
    });
  });

  it('says what is missing', async () => {
    setUp({ account: accountOf({ card: false, book: [] }) });
    expect(await autopay.sheetInfoFor({ sdk, listing: listingOf(), env: ON })).toEqual({
      ready: false,
      needs: ['card', 'address'],
      card: null,
      addressLines: null,
    });
  });

  // CapeSwap US address: a saved US address with no state or no 5-digit ZIP code is fixed first
  it('says the saved address needs a fix when it has no state or a short ZIP code', async () => {
    setUp({ account: accountOf({ book: [{ ...ADDRESS, postal: '9000' }] }) });
    expect(await autopay.sheetInfoFor({ sdk, listing: listingOf(), env: ON })).toMatchObject({
      ready: false,
      needs: ['address-fix'],
    });
    setUp({ account: accountOf({ book: [{ ...ADDRESS, state: '' }] }) });
    expect(await autopay.sheetInfoFor({ sdk, listing: listingOf(), env: ON })).toMatchObject({
      ready: false,
      needs: ['address-fix'],
    });
  });

  it('is part of the sheet’s first answer', async () => {
    setUp();
    const check = await offers.checkListing({
      sdk,
      user: userOf(),
      listingId: LISTING,
      env: ON,
      now: NOW,
    });
    expect(check.canOffer).toBe(true);
    expect(check.autopay).toMatchObject({ ready: true, card: { last4: '4242' } });
  });
});

describe('autopay: the buyer ticks the box', () => {
  it('saves the choice with the amount: the most to pay and the address’s id, nothing else', async () => {
    setUp();
    const made = await make();
    expect(made).toEqual({
      transactionId: TX,
      state: 'offer-1-pending',
      auto: null,
      autopay: null,
    });
    const body = trustedSdk.transactions.initiate.mock.calls[0][0];
    expect(body.processAlias).toBe('default-purchase/offers-2');
    expect(body.params.metadata.capeswapOffer).toEqual({
      amounts: [{ by: 'customer', inCents: 8000, at: AT }],
      autopayOk: true,
      // $80.00 for the item and the listing's $5.00 shipping
      autopay: { forInCents: 8000, maxTotalInCents: 8500, addressId: 'home01', at: AT },
    });
    const saved = JSON.stringify(body.params.metadata);
    expect(saved).not.toContain('Sample');
    expect(saved).not.toContain('4242');
    // Nothing was charged
    expect(postsTo('transactions/transition')).toHaveLength(0);
  });

  it('starts on the same process version without the box, so a later amount can tick it', async () => {
    setUp();
    await make({ autopay: false });
    const body = trustedSdk.transactions.initiate.mock.calls[0][0];
    expect(body.processAlias).toBe('default-purchase/offers-2');
    expect(body.params.metadata.capeswapOffer).toEqual({
      amounts: [{ by: 'customer', inCents: 8000, at: AT }],
      autopayOk: true,
    });
  });

  it('counts a Gold member’s own savings in the most to pay', async () => {
    setUp({ account: accountOf({ metadata: { gold: true } }) });
    await make();
    const {
      autopay: choice,
    } = trustedSdk.transactions.initiate.mock.calls[0][0].params.metadata.capeswapOffer;
    expect(choice.maxTotalInCents).toBeLessThan(8500);
    expect(choice.maxTotalInCents).toBeGreaterThan(8000);
  });

  it('never saves more than the total the buyer was shown', async () => {
    // The seller raised the shipping after the sheet opened: $80.00 + $5.00 was shown
    setUp();
    expect(await problemOf(make({ seenTotalInCents: 8400 }))).toBe('autopay-total-changed');
    // No total sent with the box ticked (an old page): refused too
    setUp();
    expect(await problemOf(make({ seenTotalInCents: undefined }))).toBe('autopay-total-changed');
    expect(trustedSdk.transactions.initiate).not.toHaveBeenCalled();
    // A total that went down (a Gold member's savings) is fine: the lower one is saved
    setUp({ account: accountOf({ metadata: { gold: true } }) });
    await make({ seenTotalInCents: 8500 });
    const {
      autopay: choice,
    } = trustedSdk.transactions.initiate.mock.calls[0][0].params.metadata.capeswapOffer;
    expect(choice.maxTotalInCents).toBeLessThan(8500);
  });

  it('refuses without a saved card, without a saved address, or while the build is off', async () => {
    setUp({ account: accountOf({ card: false }) });
    expect(await problemOf(make())).toBe('autopay-card');
    setUp({ account: accountOf({ book: [] }) });
    expect(await problemOf(make())).toBe('autopay-address');
    setUp();
    expect(await problemOf(make({ env: { OFFERS: 'true' } }))).toBe('autopay-off');
    expect(trustedSdk.transactions.initiate).not.toHaveBeenCalled();
  });

  it('refuses a saved address with no state or a ZIP code that is not 5 digits', async () => {
    setUp({ account: accountOf({ book: [{ ...ADDRESS, postal: '900' }] }) });
    expect(await problemOf(make())).toBe('autopay-address-fix');
    setUp({ account: accountOf({ book: [{ ...ADDRESS, state: undefined }] }) });
    expect(await problemOf(make())).toBe('autopay-address-fix');
    expect(trustedSdk.transactions.initiate).not.toHaveBeenCalled();
  });

  it('refuses on an offer that started before the build was on', async () => {
    const note = {
      amounts: [
        { by: 'customer', inCents: 7000, at: AT },
        { by: 'provider', inCents: 9000, at: AT },
      ],
    };
    setUp({ tx: offerTx({ last: 'counter-offer-1', note }) });
    expect(await problemOf(make({ listingId: undefined, transactionId: TX }))).toBe('autopay-off');
  });

  it('ends the choice when the seller counters', async () => {
    setUp({ tx: offerTx({ last: 'make-offer-1', note: pendingNote() }) });
    await offers.answerOffer({
      sdk,
      getTrustedSdk: async () => trustedSdk,
      client,
      user: userOf(SELLER),
      transactionId: TX,
      action: 'counter',
      amountInCents: 9000,
      env: ON,
      now: NOW,
    });
    const saved = trustedSdk.transactions.transition.mock.calls[0][0].params.metadata.capeswapOffer;
    expect(saved.autopay).toBeUndefined();
    expect(saved.autopayOk).toBe(true);
    expect(postsTo('transactions/transition')).toHaveLength(0);
  });
});

describe('autopay: the seller accepts', () => {
  it('accepts first, then charges the saved card once with the server’s own lines', async () => {
    setUp({ tx: offerTx({ last: 'make-offer-1', note: pendingNote() }) });
    const done = await accept();
    expect(done).toEqual({ transactionId: TX, state: 'purchased', autopay: 'paid' });

    // The normal accept step, with the unit held
    const accepted = trustedSdk.transactions.transition.mock.calls[0][0];
    expect(accepted.transition).toBe(step('accept-offer-1'));
    expect(accepted.params.stockReservationQuantity).toBe(1);

    const charges = postsTo('transactions/transition');
    expect(charges).toHaveLength(1);
    const [, body, , options] = charges[0];
    expect(options).toEqual({ once: true });
    expect(body.id).toBe(TX);
    expect(body.transition).toBe(step('autopay-offer'));
    expect(body.params.protectedData).toEqual({
      unitType: 'item',
      deliveryMethod: 'shipping',
      shippingDetails: {
        name: 'Sam Sample',
        address: {
          city: 'Los Angeles',
          country: 'US',
          line1: '1 Sample St',
          postalCode: '90001',
          state: 'CA',
        },
      },
    });
    // Plain numbers: the item at the accepted amount, the listing's shipping, CapeSwap's fee
    const lineOf = code => body.params.lineItems.find(line => line.code === code);
    expect(lineOf('line-item/item')).toMatchObject({
      unitPrice: { amount: 8000, currency: 'USD' },
      quantity: 1,
    });
    expect(lineOf('line-item/shipping-fee').unitPrice).toEqual({ amount: 500, currency: 'USD' });
    expect(lineOf('line-item/provider-commission')).toMatchObject({
      percentage: -10,
      includeFor: ['provider'],
    });
    expect(JSON.stringify(body)).not.toContain('_sdkType');
    // A paid order is not on hold
    expect(postsTo('listings/update')).toHaveLength(0);
    expect(postsTo('transactions/update_metadata')).toHaveLength(0);
  });

  it('falls back to the 24-hour hold when the bank declines or asks for a check', async () => {
    setUp({
      tx: offerTx({ last: 'make-offer-1', note: pendingNote() }),
      charge: async () => {
        throw refusal(402, ['transaction-payment-failed']);
      },
    });
    const done = await accept();
    expect(done).toEqual({ transactionId: TX, state: 'offer-accepted', autopay: 'failed' });
    expect(postsTo('transactions/transition')).toHaveLength(1);
    // The order's note says so, and the choice is used up
    const [, noted] = postsTo('transactions/update_metadata')[0];
    expect(noted).toEqual({
      id: TX,
      metadata: {
        capeswapOffer: {
          amounts: [{ by: 'customer', inCents: 8000, at: AT }],
          acceptedInCents: 8000,
          acceptedAt: AT,
          autopayOk: true,
          autopayFailed: { at: AT, reason: 'card' },
        },
      },
    });
    // The listing is on hold for this buyer, as after any accept
    expect(postsTo('listings/update')[0][1].metadata.capeswapOfferHold.until).toBe(
      '2026-12-17T10:00:00.000Z'
    );
  });

  it('never charges more than the total the buyer saw', async () => {
    // The seller raised the shipping price after the offer was made
    setUp({
      listing: listingOf({ publicData: { shippingPriceInSubunitsOneItem: 900 } }),
      tx: offerTx({ last: 'make-offer-1', note: pendingNote() }),
    });
    const done = await accept();
    expect(done.autopay).toBe('failed');
    expect(postsTo('transactions/transition')).toHaveLength(0);
    expect(
      postsTo('transactions/update_metadata')[0][1].metadata.capeswapOffer.autopayFailed.reason
    ).toBe('total');
  });

  it('charges less when the total went down', async () => {
    setUp({
      listing: listingOf({ publicData: { shippingPriceInSubunitsOneItem: 300 } }),
      tx: offerTx({ last: 'make-offer-1', note: pendingNote() }),
    });
    expect((await accept()).autopay).toBe('paid');
  });

  it('charges nothing when the saved address is gone', async () => {
    setUp({
      tx: offerTx({ last: 'make-offer-1', note: pendingNote() }),
      buyerProfile: { privateData: { capeswapAddressBook: [{ ...ADDRESS, id: 'other9' }] } },
    });
    const done = await accept();
    expect(done.autopay).toBe('failed');
    expect(postsTo('transactions/transition')).toHaveLength(0);
    expect(
      postsTo('transactions/update_metadata')[0][1].metadata.capeswapOffer.autopayFailed.reason
    ).toBe('address');
  });

  it('charges nothing when the saved address now has no 5-digit ZIP code', async () => {
    setUp({
      tx: offerTx({ last: 'make-offer-1', note: pendingNote() }),
      buyerProfile: { privateData: { capeswapAddressBook: [{ ...ADDRESS, postal: '9000' }] } },
    });
    const done = await accept();
    expect(done.autopay).toBe('failed');
    expect(postsTo('transactions/transition')).toHaveLength(0);
    expect(
      postsTo('transactions/update_metadata')[0][1].metadata.capeswapOffer.autopayFailed.reason
    ).toBe('address');
  });

  it('gives a Gold member their own savings', async () => {
    setUp({
      tx: offerTx({ last: 'make-offer-1', note: pendingNote() }),
      buyerProfile: { privateData: { capeswapAddressBook: [ADDRESS] }, metadata: { gold: true } },
    });
    expect((await accept()).autopay).toBe('paid');
    const { lineItems } = postsTo('transactions/transition')[0][1].params;
    const total = lineItems
      .filter(line => line.includeFor.includes('customer'))
      .reduce(
        (sum, line) =>
          sum +
          (line.percentage != null
            ? Math.round((line.unitPrice.amount * line.percentage) / 100)
            : line.unitPrice.amount * line.quantity),
        0
      );
    expect(total).toBeLessThan(8500);
  });

  it('knows a paid order when Sharetribe’s answer got lost', async () => {
    setUp({
      tx: offerTx({ last: 'make-offer-1', note: pendingNote() }),
      lastAfter: step('autopay-offer'),
      charge: async () => {
        throw refusal(504, []);
      },
    });
    const done = await accept();
    expect(done).toEqual({ transactionId: TX, state: 'purchased', autopay: 'paid' });
    expect(postsTo('transactions/update_metadata')).toHaveLength(0);
  });

  it('pays nothing by itself for an offer without the choice, or while the build is off', async () => {
    setUp({ tx: offerTx({ last: 'make-offer-1', note: pendingNote({ autopay: undefined }) }) });
    expect(await accept()).toEqual({ transactionId: TX, state: 'offer-accepted', autopay: null });
    expect(postsTo('transactions/transition')).toHaveLength(0);

    setUp({ tx: offerTx({ last: 'make-offer-1', note: pendingNote() }) });
    expect((await accept({ env: { OFFERS: 'true' } })).autopay).toBe(null);
    expect(postsTo('transactions/transition')).toHaveLength(0);
  });

  it('pays nothing by itself when the buyer accepts the seller’s counter', async () => {
    const note = pendingNote({
      amounts: [
        { by: 'customer', inCents: 8000, at: AT },
        { by: 'provider', inCents: 9000, at: AT },
      ],
    });
    setUp({ tx: offerTx({ last: 'counter-offer-1', note }) });
    const done = await accept({ user: userOf(BUYER) });
    expect(done).toEqual({ transactionId: TX, state: 'offer-accepted', autopay: null });
    expect(postsTo('transactions/transition')).toHaveLength(0);
  });
});

describe('autopay: the seller’s hidden accept amount', () => {
  it('pays at once when the amount is accepted at once', async () => {
    setUp({ hidden: { acceptInCents: 7500 } });
    const made = await make();
    expect(made).toEqual({
      transactionId: TX,
      state: 'purchased',
      auto: 'accept',
      autopay: 'paid',
    });
    expect(trustedSdk.transactions.initiate.mock.calls[0][0].transition).toBe(
      step('make-offer-1-auto-accept')
    );
    const [, body] = postsTo('transactions/transition')[0];
    expect(body.transition).toBe(step('autopay-offer'));
    expect(postsTo('listings/update')).toHaveLength(0);
  });

  it('holds the item when the card is refused', async () => {
    setUp({
      hidden: { acceptInCents: 7500 },
      lastAfter: step('make-offer-1-auto-accept'),
      charge: async () => {
        throw refusal(402, ['transaction-payment-failed']);
      },
    });
    const made = await make();
    expect(made).toEqual({
      transactionId: TX,
      state: 'offer-accepted',
      auto: 'accept',
      autopay: 'failed',
    });
    expect(postsTo('transactions/update_metadata')).toHaveLength(1);
    expect(postsTo('listings/update')).toHaveLength(1);
  });
});

describe('the Integration client: a payment step is sent once', () => {
  const okJson = body => ({ ok: true, status: 200, json: async () => body });
  const clientWith = answers => {
    let calls = 0;
    const transport = jest.fn(async url => {
      if (url.includes('/auth/token')) {
        return okJson({ access_token: 'tok', expires_in: 3600 });
      }
      calls += 1;
      return answers[Math.min(calls, answers.length) - 1];
    });
    return {
      transport,
      apiCalls: () => transport.mock.calls.filter(c => !c[0].includes('/auth/token')).length,
      api: createIntegrationClient({
        clientId: 'id',
        clientSecret: 'secret',
        transport,
        wait: async () => {},
      }),
    };
  };

  it('does not send it again after an unclear answer, and gives Sharetribe’s error names', async () => {
    const { api, apiCalls } = clientWith([
      {
        ok: false,
        status: 502,
        json: async () => ({ errors: [{ code: 'bad-gateway', title: 'do not keep this text' }] }),
      },
      okJson({ data: 1 }),
    ]);
    const error = await api
      .post('transactions/transition', {}, undefined, { once: true })
      .catch(e => e);
    expect(error.status).toBe(502);
    expect(error.codes).toEqual(['bad-gateway']);
    expect(error.message).not.toContain('do not keep');
    expect(apiCalls()).toBe(1);
  });

  it('still tries again after "too many requests", which did nothing', async () => {
    const { api, apiCalls } = clientWith([
      { ok: false, status: 429, json: async () => ({}) },
      okJson({ data: 1 }),
    ]);
    expect(await api.post('transactions/transition', {}, undefined, { once: true })).toEqual({
      data: 1,
    });
    expect(apiCalls()).toBe(2);
  });

  it('keeps trying other writes as before', async () => {
    const { api, apiCalls } = clientWith([
      { ok: false, status: 502, json: async () => ({}) },
      okJson({ data: 1 }),
    ]);
    expect(await api.post('listings/update', {})).toEqual({ data: 1 });
    expect(apiCalls()).toBe(2);
  });
});

describe('the protection suite on an accepted offer', () => {
  const KEYS = {
    SHARETRIBE_INTEGRATION_CLIENT_ID: 'id',
    SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'secret',
  };
  const CAPS = { ...ON, ...KEYS, PROTECT_SELLER_CAPS: 'true' };
  const BANS = {
    ...ON,
    ...STORAGE,
    PROTECT_BAN_GRAPH: 'true',
    ANTI_SCAM_HASH_SECRET: 'test-secret-0123456789',
  };
  const openOrder = id => ({
    id,
    attributes: {
      lastTransition: step('confirm-payment'),
      lineItems: [{ code: 'line-item/item', lineTotal: { amount: 1000, currency: 'USD' } }],
    },
  });
  // A new seller with this many open orders
  const withOpenOrders = count => {
    const before = client.get.getMockImplementation();
    client.get.mockImplementation(async (path, query) =>
      path === 'transactions/query'
        ? { data: Array.from({ length: count }, (_, i) => openOrder(`open-${i}`)) }
        : before(path, query)
    );
  };
  const pending = (last = 'make-offer-1') => offerTx({ last, note: pendingNote() });

  it('a new seller with no room cannot accept, and reads why', async () => {
    setUp({ tx: pending() });
    withOpenOrders(2);
    expect(await problemOf(accept({ env: CAPS }))).toBe('seller-limit');
    expect(trustedSdk.transactions.transition).not.toHaveBeenCalled();
    // One order less, and it goes through
    setUp({ tx: pending() });
    withOpenOrders(1);
    expect(await problemOf(accept({ env: CAPS }))).toBe(null);
  });

  it('the buyer who accepts a counter offer reads only that the seller is busy', async () => {
    const note = pendingNote({
      amounts: [
        { by: 'customer', inCents: 7000, at: AT },
        { by: 'provider', inCents: 8000, at: AT },
      ],
    });
    setUp({ tx: offerTx({ last: 'counter-offer-1', note }) });
    withOpenOrders(2);
    expect(await problemOf(accept({ user: userOf(BUYER), env: CAPS }))).toBe('seller-busy');
  });

  it('an offer high enough to be accepted by itself waits for the seller instead', async () => {
    const hidden = { acceptInCents: 7500 };
    const run = async open => {
      setUp({ hidden });
      withOpenOrders(open);
      await make({ autopay: false, env: CAPS });
      return trustedSdk.transactions.initiate.mock.calls[0][0].transition;
    };
    expect(await run(0)).toBe(step('make-offer-1-auto-accept'));
    expect(await run(2)).toBe(step('make-offer-1'));
  });

  it('never charges a buyer who matches a banned account', async () => {
    setUp({ tx: pending() });
    jest.spyOn(identifiers, 'matchingKinds').mockResolvedValue(['address']);
    const flagged = jest.spyOn(identifiers, 'flagForReview').mockResolvedValue(undefined);
    const done = await accept({ env: BANS });
    expect(done.autopay).toBe('failed');
    expect(postsTo('transactions/transition')).toHaveLength(0);
    expect(identifiers.matchingKinds.mock.calls[0][0]).toMatchObject({
      addresses: [{ line1: '1 Sample St', postalCode: '90001' }],
      userId: BUYER,
    });
    expect(flagged.mock.calls[0][0]).toMatchObject({ stage: 'autopay', kinds: ['address'] });
  });

  it('pays as before while the bans are off, also with the older burner layer on', async () => {
    setUp({ tx: pending() });
    const matching = jest.spyOn(identifiers, 'matchingKinds').mockResolvedValue(['address']);
    const done = await accept({
      env: { ...BANS, PROTECT_BAN_GRAPH: '', ANTI_SCAM_BURNER_BLOCK: 'true' },
    });
    expect(done.autopay).toBe('paid');
    expect(matching).not.toHaveBeenCalled();
  });
});
