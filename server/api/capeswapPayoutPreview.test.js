/**
 * CapeSwap trust rebuild (4-4): "You receive $X" on the sell form, from the checkout price code.
 */
const { types } = require('sharetribe-flex-sdk');

// One mockWorld marketplace, set by each test (plain functions: jest resets mock functions)
let mockWorld = {};
jest.mock('../api-util/sdk', () => {
  const actual = jest.requireActual('../api-util/sdk');
  return {
    ...actual,
    getSdk: () => mockWorld.sdk,
    fetchCommission: () => Promise.resolve(mockWorld.commission),
    handleError: (res, e) => res.status(500).json({ ok: false, error: 'server' }),
  };
});
jest.mock('../api-util/capeswapDeals', () => {
  const actual = jest.requireActual('../api-util/capeswapDeals');
  return { ...actual, resolveDeals: params => Promise.resolve(mockWorld.deals(params)) };
});

const trust = require('../../src/config/configCapeSwapTrust');
const { preview, payoutPreviewFor, deliveryMethodOf } = require('./capeswapPayoutPreview');

const { Money, UUID } = types;
const LISTING = '00000000-0000-4000-8000-0000000000e1';
const SELLER = '00000000-0000-4000-8000-0000000000a1';

const listingOf = (publicData = {}, price = new Money(40000, 'USD')) => ({
  id: new UUID(LISTING),
  type: 'ownListing',
  attributes: {
    price,
    publicData: {
      unitType: 'item',
      shippingEnabled: true,
      shippingPriceInSubunitsOneItem: 600,
      ...publicData,
    },
  },
});
const sellerOf = metadata => ({
  id: new UUID(SELLER),
  type: 'currentUser',
  attributes: { profile: { metadata } },
});
const commissionOf = (percentage = 10) => ({
  data: {
    data: [
      {
        type: 'jsonAsset',
        attributes: {
          data: {
            providerCommission: { percentage },
            customerCommission: { percentage: 0 },
          },
        },
      },
    ],
  },
});

const fakeRes = () => {
  const res = { statusCode: null, body: null };
  res.status = code => {
    res.statusCode = code;
    return res;
  };
  res.set = () => res;
  res.json = body => {
    res.body = body;
    return res;
  };
  return res;
};

const ask = async query => {
  const res = fakeRes();
  await preview({ query }, res);
  return res;
};

describe('payoutPreviewFor', () => {
  const base = {
    priceInCents: 50000,
    currency: 'USD',
    providerCommission: { percentage: 10 },
    customerCommission: { percentage: 0 },
    deals: null,
  };

  it('is the item price, less the seller fee, plus shipping', () => {
    const answer = payoutPreviewFor({ ...base, listing: listingOf() });
    expect(answer).toEqual({
      currency: 'USD',
      payoutInCents: 45600,
      itemInCents: 50000,
      feeInCents: 5000,
      feePercent: 10,
      shippingInCents: 600,
      deliveryMethod: 'shipping',
      addsUp: true,
    });
  });

  it('uses the price being typed, not the saved one', () => {
    const answer = payoutPreviewFor({
      ...base,
      priceInCents: 12345,
      listing: listingOf({}, new Money(99900, 'USD')),
    });
    expect(answer.itemInCents).toEqual(12345);
    expect(answer.payoutInCents).toEqual(12345 - 1235 + 600);
  });

  it("uses the seller's own lower fee", () => {
    const deals = { feePercent: 5, salePercents: {}, shopCode: null, creatorCode: null };
    const answer = payoutPreviewFor({
      ...base,
      listing: listingOf(),
      deals: { ...deals, bundle: null },
    });
    expect(answer.feeInCents).toEqual(2500);
    expect(answer.feePercent).toEqual(5);
    expect(answer.payoutInCents).toEqual(48100);
  });

  it('leaves out a running shop sale', () => {
    const deals = {
      feePercent: null,
      salePercents: { [LISTING]: 20 },
      shopCode: null,
      creatorCode: null,
      bundle: null,
    };
    const answer = payoutPreviewFor({ ...base, listing: listingOf(), deals });
    expect(answer.payoutInCents).toEqual(45600);
  });

  it('adds no shipping before the delivery is set, or for pickup', () => {
    const none = payoutPreviewFor({
      ...base,
      listing: listingOf({ shippingEnabled: false, shippingPriceInSubunitsOneItem: undefined }),
    });
    expect(none.deliveryMethod).toBeNull();
    expect(none.shippingInCents).toEqual(0);
    expect(none.payoutInCents).toEqual(45000);

    const pickup = payoutPreviewFor({
      ...base,
      listing: listingOf({ shippingEnabled: false, pickupEnabled: true }),
    });
    expect(pickup.deliveryMethod).toEqual('pickup');
    expect(pickup.payoutInCents).toEqual(45000);
  });

  it('knows the delivery a buyer would get', () => {
    expect(deliveryMethodOf({ shippingEnabled: true, pickupEnabled: true })).toEqual('shipping');
    expect(deliveryMethodOf({ pickupEnabled: true })).toEqual('pickup');
    expect(deliveryMethodOf({})).toBeNull();
  });
});

describe('GET /api/capeswap/payout-preview', () => {
  beforeEach(() => {
    mockWorld = {
      sdk: {
        ownListings: { show: () => Promise.resolve({ data: { data: listingOf() } }) },
        currentUser: { show: () => Promise.resolve({ data: { data: sellerOf({}) } }) },
      },
      commission: commissionOf(10),
      deals: () => null,
    };
  });

  it("answers with the seller's payout, reading the fee from Console", async () => {
    mockWorld.commission = commissionOf(12);
    const res = await ask({ listingId: LISTING, price: '50000', currency: 'USD' });
    expect(res.statusCode).toEqual(200);
    expect(res.body).toMatchObject({
      ok: true,
      payoutInCents: 50000 - 6000 + 600,
      feeInCents: 6000,
      feePercent: 12,
    });
  });

  it('gives resolveDeals the signed-in seller, for their own fee', async () => {
    let author = null;
    mockWorld.deals = params => {
      author = params.author;
      return { feePercent: 5, salePercents: {}, shopCode: null, creatorCode: null, bundle: null };
    };
    const res = await ask({ listingId: LISTING, price: '50000' });
    expect(author.id.uuid).toEqual(SELLER);
    expect(res.body.payoutInCents).toEqual(48100);
  });

  it('turns down a missing or odd price', async () => {
    expect((await ask({ listingId: LISTING })).statusCode).toEqual(400);
    expect((await ask({ listingId: LISTING, price: '-5' })).statusCode).toEqual(400);
    expect((await ask({ listingId: LISTING, price: '12.50' })).statusCode).toEqual(400);
    expect((await ask({ listingId: LISTING, price: '0' })).statusCode).toEqual(400);
    expect((await ask({ listingId: 'nope', price: '100' })).statusCode).toEqual(400);
  });

  it("answers not-found for a listing that isn't the seller's own", async () => {
    mockWorld.sdk.ownListings.show = () =>
      Promise.reject(Object.assign(new Error('no'), { status: 404 }));
    const res = await ask({ listingId: LISTING, price: '100' });
    expect(res.statusCode).toEqual(404);
    expect(res.body.error).toEqual('not-found');
  });

  it('asks a signed-out visitor to log in', async () => {
    mockWorld.sdk.currentUser.show = () =>
      Promise.reject(Object.assign(new Error('no'), { status: 401 }));
    const res = await ask({ listingId: LISTING, price: '100' });
    expect(res.statusCode).toEqual(401);
  });

  it('answers nothing while the switch is off', async () => {
    const before = trust.switches.payoutPreview;
    trust.switches.payoutPreview = false;
    try {
      const res = await ask({ listingId: LISTING, price: '100' });
      expect(res.statusCode).toEqual(404);
    } finally {
      trust.switches.payoutPreview = before;
    }
  });
});
