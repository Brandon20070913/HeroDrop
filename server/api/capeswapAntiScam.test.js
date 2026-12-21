/**
 * CapeSwap anti-scam layers 1 and 4: the weight route, and returns that ship only on CapeSwap
 * labels, with a fake Sharetribe.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});
jest.mock('../api-util/sdk', () => {
  const actual = jest.requireActual('../api-util/sdk');
  return { ...actual, getTrustedSdk: jest.fn() };
});
jest.mock('../api-util/capeswapIntegration', () => ({
  getIntegrationClient: jest.fn(),
  hasIntegrationKeys: () => true,
}));

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const { getTrustedSdk } = require('../api-util/sdk');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const orders = require('../api-util/capeswapClaims/orders');
const antiScam = require('./capeswapAntiScam');
const claims = require('./capeswapClaims');

const TX = '00000000-0000-4000-8000-0000000000f1';
const BUYER = '00000000-0000-4000-8000-0000000000b1';
const SELLER = '00000000-0000-4000-8000-0000000000c1';
const T = name => `transition/${name}`;
const BASE = { SEALED_PROTECTION: 'true', CLAIMS_FROM_PROCESS_VERSION: '8' };
const WEIGHT_ON = { ...BASE, ANTI_SCAM_WEIGHT_MATCH: 'true' };
const LABELS_ON = {
  ...WEIGHT_ON,
  ANTI_SCAM_LABEL_RETURNS: 'true',
  CAPESWAP_LABELS_ENABLED: 'true',
  SHIPPO_API_TOKEN: 'shippo_test_abc123',
};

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
  res.send = () => res;
  res.end = () => res;
  return res;
};

let written;
let transition;
const setOrder = ({ last = T('mark-delivered'), metadata = {} } = {}) => {
  jest.spyOn(orders, 'loadOrder').mockResolvedValue({
    tx: {
      id: TX,
      attributes: {
        processName: 'default-purchase',
        processVersion: 8,
        lastTransition: last,
        protectedData: { deliveryMethod: 'shipping' },
        metadata,
      },
    },
    listing: { attributes: { publicData: {} } },
    customerId: BUYER,
    providerId: SELLER,
  });
};
const as = userId => requireUser.mockResolvedValue({ userId, isAdmin: false, sdk: {} });
const weightCall = async (body, env) => {
  const res = fakeRes();
  await antiScam.weight({ body: { transactionId: TX, ...body } }, res, { env });
  return res;
};
const savedWeights = () =>
  written.filter(w => w.body?.metadata?.capeswapWeights).map(w => w.body.metadata.capeswapWeights);

beforeEach(() => {
  written = [];
  getIntegrationClient.mockReturnValue({
    get: jest.fn(),
    post: jest.fn(async (path, body) => {
      written.push({ path, body });
      return {};
    }),
  });
  transition = jest.fn(async () => ({ status: 200, statusText: 'OK', data: { data: {} } }));
  getTrustedSdk.mockResolvedValue({ transactions: { transition } });
  jest.spyOn(orders, 'log').mockImplementation(() => {});
  process.env.SEALED_PROTECTION = 'true';
  process.env.CLAIMS_FROM_PROCESS_VERSION = '8';
});
afterEach(() => {
  jest.restoreAllMocks();
  delete process.env.SEALED_PROTECTION;
  delete process.env.CLAIMS_FROM_PROCESS_VERSION;
});

describe('anti-scam layer 1: weights', () => {
  it('is not there while the switch is off', async () => {
    as(SELLER);
    setOrder({ last: T('confirm-payment') });
    const res = await weightCall({ side: 'outbound', weight: '2 lb' }, BASE);
    expect(res.statusCode).toBe(404);
  });

  it("saves the seller's drop-off receipt weight before and after shipping", async () => {
    as(SELLER);
    setOrder({ last: T('confirm-payment') });
    const res = await weightCall({ side: 'outbound', weight: '2 lb 3 oz' }, WEIGHT_ON);
    expect(res.statusCode).toBe(200);
    expect(res.body.weights.outboundWeightOz).toBe(35);
    expect(res.body.weights.outboundSource).toBe('seller-receipt');
    expect(savedWeights()[0].readings[0]).toMatchObject({
      side: 'outbound',
      source: 'seller-receipt',
      oz: 35,
    });
  });

  it('refuses a weight it cannot read, and the wrong side for the person', async () => {
    as(SELLER);
    setOrder({ last: T('confirm-payment') });
    expect((await weightCall({ side: 'outbound', weight: 'heavy' }, WEIGHT_ON)).statusCode).toBe(
      400
    );
    as(BUYER);
    expect((await weightCall({ side: 'outbound', weight: '30 oz' }, WEIGHT_ON)).statusCode).toBe(
      403
    );
  });

  it('takes the return weight only while a return is on its way or arrived', async () => {
    as(BUYER);
    setOrder({ last: T('mark-delivered') });
    expect((await weightCall({ side: 'return', weight: '30 oz' }, WEIGHT_ON)).statusCode).toBe(409);
    as(SELLER);
    setOrder({
      last: T('mark-return-shipped'),
      metadata: {
        capeswapWeights: { readings: [{ side: 'outbound', source: 'label', oz: 40 }] },
      },
    });
    const res = await weightCall({ side: 'return', weight: '24 oz' }, WEIGHT_ON);
    expect(res.statusCode).toBe(200);
    expect(res.body.weights.weightMismatchFlag).toBe(true);
    expect(res.body.weights.returnSource).toBe('seller-arrival');
  });

  it('shows a buyer only their own receipt weight', async () => {
    as(BUYER);
    setOrder({
      last: T('add-return-label'),
      metadata: {
        capeswapWeights: { readings: [{ side: 'outbound', source: 'label', oz: 40 }] },
      },
    });
    const res = await weightCall({ side: 'return', weight: '39 oz' }, WEIGHT_ON);
    expect(res.statusCode).toBe(200);
    expect(res.body.weights).toEqual({ buyerReceiptOz: 39 });
  });
});

describe('anti-scam layer 4: returns only on CapeSwap labels', () => {
  const stepCall = async (body, env) => {
    const res = fakeRes();
    await claims.step({ body: { transactionId: TX, ...body } }, res, { env });
    return res;
  };
  const uploadedLabel = { labelKey: 'claims/x/return-label.pdf', contentType: 'application/pdf' };
  const capeswapLabel = {
    ...uploadedLabel,
    capeswap: {
      labelId: 'lbl_1',
      carrier: 'usps',
      trackingNumber: '9400100000000000000001',
      test: true,
    },
  };

  it('does not accept an uploaded label while the layer is on', async () => {
    as(SELLER);
    setOrder({
      last: T('approve-return'),
      metadata: { capeswapReturnLabel: uploadedLabel },
    });
    const res = await stepCall({ transition: T('add-return-label') }, LABELS_ON);
    expect(res.statusCode).toBe(409);
    expect(res.body.reason).toBe('capeswap-label-needed');
    expect(transition).not.toHaveBeenCalled();
  });

  it('sends a CapeSwap label to the buyer', async () => {
    as(SELLER);
    setOrder({
      last: T('approve-return'),
      metadata: { capeswapReturnLabel: capeswapLabel },
    });
    const res = await stepCall({ transition: T('add-return-label') }, LABELS_ON);
    expect(res.statusCode).toBe(200);
    expect(transition).toHaveBeenCalled();
  });

  it("uses the label's tracking, never a number the buyer types, and keeps the receipt weight", async () => {
    as(BUYER);
    setOrder({
      last: T('add-return-label'),
      metadata: { capeswapReturnLabel: capeswapLabel },
    });
    const res = await stepCall(
      {
        transition: T('mark-return-shipped'),
        carrier: 'ups',
        number: '1Z-made-up',
        weight: '2 lb',
      },
      LABELS_ON
    );
    expect(res.statusCode).toBe(200);
    const tracking = written.find(w => w.body?.metadata?.capeswapReturnTracking);
    expect(tracking.body.metadata.capeswapReturnTracking).toMatchObject({
      carrier: 'usps',
      number: '9400100000000000000001',
      capeswapLabel: true,
    });
    expect(savedWeights()[0].readings[0]).toMatchObject({
      side: 'return',
      source: 'buyer-receipt',
      oz: 32,
    });
  });

  it('keeps the old way while the layer is off', async () => {
    as(BUYER);
    setOrder({
      last: T('add-return-label'),
      metadata: { capeswapReturnLabel: uploadedLabel },
    });
    const res = await stepCall({ transition: T('mark-return-shipped') }, BASE);
    // No carrier or number: the old form asks for them
    expect(res.statusCode).toBe(400);
  });
});
