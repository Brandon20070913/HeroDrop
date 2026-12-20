/**
 * CapeSwap sealed item protection: the claim and return steps, with a fake Sharetribe.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});
jest.mock('../api-util/sdk', () => {
  const actual = jest.requireActual('../api-util/sdk');
  return { ...actual, getTrustedSdk: jest.fn() };
});
jest.mock('../api-util/capeswapIntegration', () => ({ getIntegrationClient: jest.fn() }));

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const { getTrustedSdk } = require('../api-util/sdk');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const orders = require('../api-util/capeswapClaims/orders');
const claims = require('./capeswapClaims');

const TX = '00000000-0000-4000-8000-0000000000f1';
const BUYER = '00000000-0000-4000-8000-0000000000b1';
const SELLER = '00000000-0000-4000-8000-0000000000c1';
const ENV = { SEALED_PROTECTION: 'true', CLAIMS_FROM_PROCESS_VERSION: '8' };
const T = name => `transition/${name}`;
const BOX_SLOTS = ['front', 'back', 'left', 'right', 'top', 'bottom', 'seal', 'barcode'];

const fakeRes = () => {
  const res = { statusCode: null, body: null, sent: null };
  res.status = code => {
    res.statusCode = code;
    return res;
  };
  res.set = () => res;
  res.json = body => {
    res.body = body;
    return res;
  };
  res.send = body => {
    res.sent = body;
    return res;
  };
  res.end = () => res;
  return res;
};

let client;
let transition;
let written;
const setOrder = ({
  last = T('mark-delivered'),
  version = 8,
  publicData = { box: 'sealed' },
  metadata = {},
} = {}) => {
  jest.spyOn(orders, 'loadOrder').mockResolvedValue({
    tx: {
      id: TX,
      attributes: {
        processName: 'default-purchase',
        processVersion: version,
        lastTransition: last,
        protectedData: { deliveryMethod: 'shipping' },
        metadata,
      },
    },
    listing: { attributes: { publicData } },
    customerId: BUYER,
    providerId: SELLER,
  });
};
const as = userId => requireUser.mockResolvedValue({ userId, isAdmin: false, sdk: {} });
const call = async body => {
  const res = fakeRes();
  await claims.step({ body: { transactionId: TX, ...body } }, res, { env: ENV });
  return res;
};

beforeEach(() => {
  written = [];
  client = {
    get: jest.fn(),
    post: jest.fn(async (path, body) => {
      written.push({ path, body });
      return {};
    }),
  };
  getIntegrationClient.mockReturnValue(client);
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

describe('claims steps', () => {
  it('runs only server-run steps', async () => {
    as(BUYER);
    setOrder();
    const res = await call({ transition: T('mark-received') });
    expect(res.statusCode).toBe(400);
    expect(transition).not.toHaveBeenCalled();
  });

  it('refuses orders placed under the old rules', async () => {
    as(BUYER);
    setOrder({ version: 7 });
    const res = await call({
      transition: T('dispute'),
      params: { protectedData: { disputeReasonType: 'damaged' } },
    });
    expect(res.statusCode).toBe(409);
    expect(res.body.reason).toBe('not-claims-order');
  });

  it('lets only the buyer open a claim', async () => {
    as(SELLER);
    setOrder();
    const res = await call({ transition: T('dispute') });
    expect(res.statusCode).toBe(403);
    expect(transition).not.toHaveBeenCalled();
  });

  describe('Fix 1: a sealed claim needs the unboxing video', () => {
    it('denies a claim for missing parts without a video, and records it', async () => {
      as(BUYER);
      setOrder();
      const res = await call({
        transition: T('dispute'),
        params: {
          protectedData: {
            disputeReasonType: 'missing-parts',
            disputeReason: 'two figures missing',
          },
        },
      });
      expect(res.statusCode).toBe(409);
      expect(res.body.statusText).toBe('capeswapClaims/video-needed');
      expect(transition).not.toHaveBeenCalled();
      expect(written[0].body.metadata.capeswapClaim.refused[0]).toMatchObject({
        why: 'video-needed',
        reason: 'missing-parts',
      });
    });

    it('files it with a video link, and keeps the link on the order', async () => {
      as(BUYER);
      setOrder();
      const res = await call({
        transition: T('dispute'),
        videoUrl: 'https://youtu.be/abc',
        params: {
          protectedData: {
            disputeReasonType: 'missing-parts',
            disputeReason: 'two figures missing',
          },
        },
      });
      expect(res.statusCode).toBe(200);
      expect(transition.mock.calls[0][0].params.protectedData).toEqual({
        disputeReason: 'two figures missing',
        disputeReasonType: 'missing-parts',
        capeswapClaimVideo: 'https://youtu.be/abc',
      });
      expect(written[0].body.metadata.capeswapClaim).toMatchObject({
        reason: 'missing-parts',
        sealed: true,
        videoUrl: 'https://youtu.be/abc',
      });
    });

    it('goes by tracking for "never arrived"', async () => {
      as(BUYER);
      setOrder({ last: T('operator-mark-carrier-delivered') });
      const res = await call({
        transition: T('dispute-after-carrier-delivered'),
        params: { protectedData: { disputeReasonType: 'not-arrived' } },
      });
      expect(res.statusCode).toBe(409);
      expect(res.body.statusText).toBe('capeswapClaims/tracking-delivered');
    });

    it('files a claim on an item that is not sealed as before (Fix 10)', async () => {
      as(BUYER);
      setOrder({ publicData: { box: 'opened' } });
      const res = await call({
        transition: T('dispute'),
        params: { protectedData: { disputeReasonType: 'damaged', disputeReason: 'cracked' } },
      });
      expect(res.statusCode).toBe(200);
    });
  });

  describe('Fix 2: box photos before shipping', () => {
    it('refuses "shipped" on a sealed order until every box photo is in', async () => {
      as(SELLER);
      setOrder({ last: T('confirm-payment') });
      const res = await call({ transition: T('mark-delivered') });
      expect(res.statusCode).toBe(409);
      expect(res.body.reason).toBe('box-photos-needed');
      expect(res.body.missing).toEqual(BOX_SLOTS);
      expect(transition).not.toHaveBeenCalled();
    });

    it('lets it ship with all the photos', async () => {
      as(SELLER);
      const photos = BOX_SLOTS.reduce((o, s) => ({ ...o, [s]: { photoKey: `k/${s}` } }), {});
      setOrder({ last: T('confirm-payment'), metadata: { capeswapBoxPhotos: { photos } } });
      const res = await call({ transition: T('mark-delivered') });
      expect(res.statusCode).toBe(200);
      expect(transition).toHaveBeenCalled();
    });

    it('needs no photos on an item that is not sealed', async () => {
      as(SELLER);
      setOrder({ last: T('confirm-payment'), publicData: { box: 'opened' } });
      const res = await call({ transition: T('mark-delivered') });
      expect(res.statusCode).toBe(200);
    });
  });

  describe('Fix 3: the return', () => {
    it('needs the label before the seller sends it', async () => {
      as(SELLER);
      setOrder({ last: T('operator-approve-return') });
      const res = await call({ transition: T('add-return-label') });
      expect(res.body.reason).toBe('label-needed');
    });

    it('saves the return tracking', async () => {
      as(BUYER);
      setOrder({ last: T('add-return-label') });
      const res = await call({
        transition: T('mark-return-shipped'),
        carrier: 'usps',
        number: '9400111899223856927399',
      });
      expect(res.statusCode).toBe(200);
      expect(written[0].body.metadata.capeswapReturnTracking).toMatchObject({ carrier: 'usps' });
    });

    it('needs a video or photos for "It doesn\'t match"', async () => {
      as(SELLER);
      setOrder({ last: T('mark-return-received') });
      const res = await call({ transition: T('decline-return') });
      expect(res.body.reason).toBe('return-proof-needed');
      const ok = await call({
        transition: T('decline-return'),
        videoUrl: 'https://youtu.be/x',
        note: 'other figure',
      });
      expect(ok.statusCode).toBe(200);
      expect(written[0].body.metadata.capeswapReturnCheck).toMatchObject({
        matches: false,
        note: 'other figure',
      });
    });

    it('"It matches" refunds the buyer through the order step, and marks the claim won', async () => {
      as(SELLER);
      setOrder({ last: T('mark-return-received') });
      const res = await call({ transition: T('refund-after-return-check') });
      expect(res.statusCode).toBe(200);
      expect(transition.mock.calls[0][0].transition).toBe(T('refund-after-return-check'));
      expect(written[0].body.metadata.capeswapReturnCheck.matches).toBe(true);
    });
  });
});

describe('admin decisions', () => {
  const asAdmin = () => requireUser.mockResolvedValue({ userId: 'admin', isAdmin: true, sdk: {} });
  const decide = async body => {
    const res = fakeRes();
    await claims.adminDecide({ body: { transactionId: TX, ...body } }, res, { env: ENV });
    return res;
  };

  it('denies a swapped return: the seller is paid and the buyer is banned', async () => {
    asAdmin();
    setOrder({ last: T('decline-return') });
    const runs = jest.spyOn(orders, 'runOperatorStep').mockResolvedValue({});
    const lost = jest.spyOn(orders, 'markLostClaim').mockResolvedValue({});
    const res = await decide({ action: 'deny-swap', note: 'other figure inside' });
    expect(res.statusCode).toBe(200);
    expect(runs).toHaveBeenCalledWith(client, TX, T('operator-deny-after-return'));
    expect(lost.mock.calls[0][2]).toMatchObject({
      ban: true,
      why: 'deny-swap',
      adminNote: 'other figure inside',
    });
  });

  it('only offers what fits the claim state', async () => {
    asAdmin();
    setOrder({ last: T('dispute') });
    const res = await decide({ action: 'deny-swap' });
    expect(res.statusCode).toBe(409);
    expect(res.body.reason).toBe('not-open');
  });

  it('approves a return only on orders placed under the new rules', async () => {
    asAdmin();
    setOrder({ last: T('dispute'), version: 7 });
    const res = await decide({ action: 'approve-return' });
    expect(res.body.reason).toBe('old-order');
  });

  it('is for admins only (the server checks ADMIN_USER_IDS)', async () => {
    asAdmin();
    setOrder({ last: T('dispute') });
    jest.spyOn(orders, 'runOperatorStep').mockResolvedValue({});
    jest.spyOn(orders, 'markLostClaim').mockResolvedValue({});
    await decide({ action: 'deny' });
    expect(requireUser.mock.calls[requireUser.mock.calls.length - 1][2]).toEqual({ admin: true });
  });
});
