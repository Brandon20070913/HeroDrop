/**
 * Protection suite, Phase 3: CapeSwap labels only, the delivery lock, and the weight going out
 * against the weight coming back. Fake Sharetribe, fake label company.
 */
jest.mock('../capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});
jest.mock('../sdk', () => {
  const actual = jest.requireActual('../sdk');
  return { ...actual, getTrustedSdk: jest.fn() };
});
jest.mock('../capeswapIntegration', () => {
  const actual = jest.requireActual('../capeswapIntegration');
  return { ...actual, getIntegrationClient: jest.fn() };
});
jest.mock('./ownerEmails', () => ({ sendDisputeEmail: jest.fn(), sendWeightEmail: jest.fn() }));

const { requireUser } = require('../capeswapFirsts/routeHelpers');
const { getTrustedSdk } = require('../sdk');
const { getIntegrationClient } = require('../capeswapIntegration');
const { resetLabelsSetupForTests } = require('../capeswapLabels/setup');
const { clearCarrierCacheForTests } = require('../capeswapLabels/rates');
const { sendWeightEmail } = require('./ownerEmails');
const identifiers = require('../capeswapAntiScam/identifiers');
const { lookOnce } = require('../capeswapClaims/returnWatch');
const { openClaimOrders } = require('./reviewLists');
const { isProtectionOn } = require('./settings');
const claims = require('../../api/capeswapClaims');
const labels = require('../../api/capeswapLabels');
const labelsWebhook = require('../../api/capeswapLabelsWebhook');
const orderTracking = require('../../api/capeswapOrderTracking');
const protection = require('../../api/capeswapProtection');
const antiScamRoutes = require('../../api/capeswapAntiScam');
const { ENV: BASE, fakeOrders, paidOrder } = require('./testHelpers');

const WEBHOOK_TOKEN = 'w'.repeat(32);
const LABELS = {
  ...BASE,
  SEALED_PROTECTION: 'true',
  CLAIMS_FROM_PROCESS_VERSION: '8',
  CAPESWAP_LABELS_ENABLED: 'true',
  SHIPPO_API_TOKEN: 'shippo_test_0123456789abcdef',
  CAPESWAP_LABELS_WEBHOOK_TOKEN: WEBHOOK_TOKEN,
  ANTI_SCAM_LABEL_RETURNS: 'true',
  ANTI_SCAM_WEIGHT_MATCH: 'true',
  LAUNCH_PAYOUT_AFTER_DELIVERY_ENABLED: 'true',
  LAUNCH_PAYOUT_FROM_PROCESS_VERSION: '3',
};
const TX = '00000000-0000-4000-8000-0000000000f1';
const BUYER = '00000000-0000-4000-8000-00000000b001';
const SELLER = '00000000-0000-4000-8000-000000005001';
const LISTING = '00000000-0000-4000-8000-000000001001';
const ADMIN = '00000000-0000-4000-8000-0000000000ad';
const T = name => `transition/${name}`;
const OUT = '1Z999AA10123456784';
const BACK = '1Z999AA10123456795';

const label = (extra = {}) => ({
  labelId: 'transaction1',
  carrier: 'ups',
  service: 'Ground',
  trackingNumber: OUT,
  costCents: 1210,
  currency: 'USD',
  boughtAt: '2026-12-20T17:00:00.000Z',
  test: true,
  extras: null,
  ...extra,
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
  res.send = () => res;
  res.end = () => res;
  return res;
};

let world;
const transition = jest.fn();
const setWorld = (order = {}) => {
  world = fakeOrders({
    orders: [paidOrder({ id: TX, ...order })],
    listings: [
      {
        id: LISTING,
        type: 'listing',
        attributes: { title: 'Statue', publicData: { box: 'opened' } },
      },
    ],
  });
  getIntegrationClient.mockReturnValue(world.client);
};
const metadata = () => world.store.get(TX).attributes.metadata;
const lastStep = () => world.store.get(TX).attributes.lastTransition;
const SHIP_FROM = {
  name: 'Sam Seller',
  street1: '215 CLAYTON ST',
  street2: '',
  city: 'SAN FRANCISCO',
  state: 'CA',
  zip: '94117',
  phone: '4155550100',
};
const as = (userId, isAdmin = false) =>
  requireUser.mockResolvedValue({
    userId,
    isAdmin,
    sdk: {},
    user: {
      attributes: {
        email: 'someone@example.com',
        profile: { privateData: { capeswapShipFrom: SHIP_FROM } },
      },
    },
  });
const BOX = { lengthIn: 12, widthIn: 9, heightIn: 6, weightLb: 3 };
const call = async (route, body, env, extra = {}) => {
  const res = fakeRes();
  await route({ body }, res, { env, ...extra });
  return res;
};
const step = (name, env, extra = {}) =>
  call(claims.step, { transactionId: TX, transition: T(name), ...extra }, env);
const decide = (action, env) => call(claims.adminDecide, { transactionId: TX, action }, env);

// The label company, by "METHOD path"
const labelCompany = routes => {
  const calls = [];
  const transport = async (url, options = {}) => {
    const key = `${options.method || 'GET'} ${new URL(url).pathname}`;
    const body = options.body ? JSON.parse(options.body) : null;
    if (key.startsWith('GET /tracks/')) {
      // The status of a parcel, as tracking.js asks for it (never with a weight)
      return {
        ok: true,
        status: 200,
        json: async () => ({ tracking_status: { status: 'TRANSIT' } }),
      };
    }
    calls.push({ key, body });
    const answer = typeof routes[key] === 'function' ? routes[key](body) : routes[key];
    return answer
      ? { ok: true, status: 200, json: async () => answer }
      : { ok: false, status: 404, json: async () => ({}) };
  };
  return { calls, transport };
};

beforeEach(() => {
  process.env.SEALED_PROTECTION = 'true';
  process.env.CLAIMS_FROM_PROCESS_VERSION = '8';
  resetLabelsSetupForTests();
  clearCarrierCacheForTests();
  transition.mockReset();
  transition.mockResolvedValue({ status: 200, statusText: 'OK', data: {} });
  getTrustedSdk.mockResolvedValue({ transactions: { transition } });
  sendWeightEmail.mockReset();
  sendWeightEmail.mockResolvedValue({ sent: true });
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  console.log.mockRestore(); // eslint-disable-line no-console
  delete process.env.SEALED_PROTECTION;
  delete process.env.CLAIMS_FROM_PROCESS_VERSION;
});

describe('3.1: CapeSwap labels only', () => {
  const ENV = { ...LABELS, PROTECT_LABELS_ONLY: 'true' };

  it('runs only when returns ship on CapeSwap labels too', () => {
    expect(isProtectionOn('labelsOnly', ENV)).toBe(true);
    expect(isProtectionOn('labelsOnly', { ...ENV, ANTI_SCAM_LABEL_RETURNS: '' })).toBe(false);
    expect(isProtectionOn('labelsOnly', { ...ENV, CAPESWAP_LABELS_ENABLED: 'false' })).toBe(false);
  });

  it('no typed tracking number from $150, and no "shipped" without a label', async () => {
    as(SELLER);
    setWorld({ cents: 15000 });
    const typed = { transactionId: TX, carrier: 'usps', number: '9400100000000000000000' };
    expect((await call(orderTracking.save, typed, ENV)).body.reason).toBe('capeswap-label-only');
    expect((await step('mark-delivered', ENV)).body.reason).toBe('capeswap-ship-label-needed');
    expect(transition).not.toHaveBeenCalled();
    expect(metadata().capeswapTracking).toBeUndefined();
  });

  it("ships on the label's own number", async () => {
    as(SELLER);
    setWorld({
      cents: 15000,
      metadata: {
        capeswapLabel: label(),
        capeswapTracking: { carrier: 'usps', number: '9400100000000000000000' },
      },
    });
    expect((await step('mark-delivered', ENV)).statusCode).toBe(200);
    expect(metadata().capeswapTracking).toMatchObject({ carrier: 'ups', number: OUT });
    const same = { transactionId: TX, carrier: 'ups', number: OUT };
    expect((await call(orderTracking.save, same, ENV)).statusCode).toBe(200);
  });

  it('leaves cheaper orders, pickups and items no label can insure alone', async () => {
    as(SELLER);
    const orders = [
      { cents: 14999 },
      { cents: 40000, protectedData: { deliveryMethod: 'pickup' } },
      { cents: 1000001 },
    ];
    for (const order of orders) {
      setWorld(order);
      const res = await step('mark-delivered', ENV);
      expect(res.body?.reason).not.toBe('capeswap-ship-label-needed');
    }
    setWorld({ cents: 40000 });
    expect((await step('mark-delivered', LABELS)).statusCode).toBe(200);
  });

  it('an admin can let one order ship on another label, and take that back', async () => {
    process.env.PROTECT_LABELS_ONLY = 'true';
    setWorld({ cents: 40000 });
    as(ADMIN, true);
    await call(protection.ownLabel, { transactionId: TX, allow: true }, ENV);
    expect(metadata().capeswapOwnLabelAllowed).toMatchObject({ by: 'admin' });
    as(SELLER);
    expect((await step('mark-delivered', ENV)).statusCode).toBe(200);
    as(ADMIN, true);
    await call(protection.ownLabel, { transactionId: TX, allow: false }, ENV);
    expect(metadata().capeswapOwnLabelAllowed).toBeUndefined();
    delete process.env.PROTECT_LABELS_ONLY;
  });

  it('sells no label for an order the bank froze', async () => {
    as(SELLER);
    setWorld({
      cents: 40000,
      metadata: { capeswapChargeback: { id: 'dp_1', status: 'needs_response' } },
    });
    const res = await call(
      labels.rates,
      { transactionId: TX, lengthIn: 12, widthIn: 9, heightIn: 6, weightLb: 3 },
      ENV,
      labelCompany({})
    );
    expect(res.body.reason).toBe('bank-dispute');
  });
});

describe('4.1: an order of a banned buyer', () => {
  it('gets no label and cannot ship with only the new ban switch on', async () => {
    const env = {
      ...LABELS,
      PROTECT_BAN_GRAPH: 'true',
      ANTI_SCAM_HASH_SECRET: 'test-secret-0123456789',
    };
    expect(isProtectionOn('banGraph', env)).toBe(true);
    const matches = jest.spyOn(identifiers, 'orderMatches').mockResolvedValue(['address']);
    const flagged = jest.spyOn(identifiers, 'flagForReview').mockResolvedValue(undefined);
    try {
      setWorld();
      as(SELLER);
      expect((await step('mark-delivered', env)).body.reason).toBe('account-review');
      const priced = await call(labels.rates, { transactionId: TX, ...BOX }, env);
      expect(priced.body.reason).toBe('account-review');
      expect(flagged).toHaveBeenCalledTimes(2);
      // Off: as before
      matches.mockClear();
      expect((await step('mark-delivered', LABELS)).statusCode).toBe(200);
      expect(matches).not.toHaveBeenCalled();
    } finally {
      matches.mockRestore();
      flagged.mockRestore();
    }
  });
});

describe('3.2: a signature at delivery', () => {
  const ENV = { ...LABELS, PROTECT_DELIVERY_LOCK: 'true' };
  const ask = (wanted, env = ENV) =>
    call(protection.deliveryLock, { transactionId: TX, wanted }, env);

  it('can be asked for from $150 to $499.99, by the buyer or the seller', async () => {
    setWorld({ cents: 20000 });
    as(BUYER);
    expect((await ask(true)).body.saved).toMatchObject({ wanted: true, wantedBy: 'customer' });
    // The seller can't take back what the buyer asked for
    as(SELLER);
    expect((await ask(false)).body.reason).toBe('not-yours');
    as(BUYER);
    expect((await ask(false)).body.saved).toEqual({ wanted: false });
  });

  it('is not a choice from $500, under $150, for strangers, or once there is a label', async () => {
    as(BUYER);
    setWorld({ cents: 50000 });
    expect((await ask(true)).statusCode).toBe(409);
    setWorld({ cents: 14999 });
    expect((await ask(true)).statusCode).toBe(409);
    setWorld({ cents: 20000, metadata: { capeswapLabel: label() } });
    expect((await ask(true)).statusCode).toBe(409);
    setWorld({ cents: 20000 });
    as('00000000-0000-4000-8000-00000000cccc');
    expect((await ask(true)).statusCode).toBe(404);
    expect((await ask(true, LABELS)).statusCode).toBe(404);
  });

  const rate = (id, shipment, provider, amount, token, name) => ({
    object_id: id,
    shipment,
    provider,
    amount,
    currency: 'USD',
    servicelevel: { name, token },
    estimated_days: 2,
    test: true,
  });
  // USPS gets dearer with a signature; UPS doesn't, so it isn't really on the label
  const company = () =>
    labelCompany({
      'GET /carrier_accounts/': {
        results: [
          { object_id: 'ca_usps', carrier: 'usps', active: true, test: true },
          { object_id: 'ca_ups', carrier: 'ups', active: true, test: true },
        ],
      },
      'POST /shipments/': body => {
        const signed = !!body.extra?.signature_confirmation;
        const id = signed ? 'shpsigned' : 'shpplain';
        return {
          object_id: id,
          test: true,
          rates: [
            rate(`usps${id}`, id, 'USPS', signed ? '12.40' : '8.45', 'usps_priority', 'Priority'),
            rate(`ups${id}`, id, 'UPS', '12.10', 'ups_ground', 'Ground'),
          ],
        };
      },
      'GET /rates/uspsshpsigned': rate(
        'uspsshpsigned',
        'shpsigned',
        'USPS',
        '12.40',
        'usps_priority',
        'Priority'
      ),
      'GET /rates/uspsshpplain': rate(
        'uspsshpplain',
        'shpplain',
        'USPS',
        '8.45',
        'usps_priority',
        'Priority'
      ),
      'GET /shipments/shpsigned': {
        object_id: 'shpsigned',
        metadata: `capeswap-order:${TX}`,
        extra: { signature_confirmation: 'STANDARD' },
      },
      'GET /shipments/shpplain': {
        object_id: 'shpplain',
        metadata: `capeswap-order:${TX}`,
        extra: {},
      },
      'POST /transactions/': {
        object_id: 'label1234567',
        status: 'SUCCESS',
        tracking_number: '9400100000000000000017',
        label_url: 'https://deliver.goshippo.com/label.pdf',
        test: true,
      },
    });

  it('at exactly $500 only prices with a signature show, and the label keeps what it asks for', async () => {
    as(SELLER);
    setWorld({ cents: 50000 });
    const { transport } = company();
    const prices = await call(labels.rates, { transactionId: TX, ...BOX }, ENV, { transport });
    expect(prices.body).toMatchObject({
      ok: true,
      extras: { signature: 'STANDARD', insuredCents: null },
    });
    expect(prices.body.rates.map(r => [r.rateId, r.signatureCents])).toEqual([
      ['uspsshpsigned', 395],
    ]);
    // A price without a signature can't be bought
    const plain = await call(labels.buy, { transactionId: TX, rateId: 'uspsshpplain' }, ENV, {
      transport,
    });
    expect(plain.body.reason).toBe('extras-missing');
    const bought = await call(labels.buy, { transactionId: TX, rateId: 'uspsshpsigned' }, ENV, {
      transport,
    });
    expect(bought.statusCode).toBe(200);
    expect(metadata().capeswapLabel.extras).toMatchObject({
      signature: 'STANDARD',
      insuredCents: null,
      signatureCents: 395,
    });
    // Blocking address changes isn't offered by the label company, and that's what is saved
    expect(metadata().capeswapDeliveryLock.applied).toMatchObject({
      level: 'required',
      carrier: 'usps',
      signature: 'STANDARD',
      noReroute: false,
    });
  });

  it('nothing changes under $500 when nobody asked', async () => {
    as(SELLER);
    setWorld({ cents: 20000 });
    const { transport } = company();
    const res = await call(labels.rates, { transactionId: TX, ...BOX }, ENV, { transport });
    expect(res.body.extras).toBeNull();
    expect(res.body.rates.length).toBe(2);
  });
});

describe('3.3: the weight going out against the weight coming back', () => {
  const ENV = { ...LABELS, PROTECT_WEIGHT_AUDIT: 'true' };
  const SHIPPED_BACK = [
    [T('mark-delivered'), '2026-12-20T18:00:00.000Z', 'provider'],
    [T('dispute'), '2026-12-21T09:00:00.000Z', 'customer'],
    [T('operator-approve-return'), '2026-12-21T10:00:00.000Z', 'operator'],
    [T('add-return-label'), '2026-12-21T11:00:00.000Z', 'provider'],
    [T('mark-return-shipped'), '2026-12-21T12:00:00.000Z', 'customer'],
  ];
  const reading = (side, source, oz) => ({ side, source, oz, by: 'x', at: '2026-12-21T00:00:00Z' });
  const returning = (readings = [reading('outbound', 'label', 48)]) =>
    setWorld({
      cents: 30000,
      steps: SHIPPED_BACK,
      metadata: {
        capeswapLabel: label(),
        capeswapWeights: { readings },
        capeswapReturnLabel: {
          labelKey: `return-label/${'d'.repeat(32)}.pdf`,
          capeswap: { carrier: 'ups', trackingNumber: BACK, test: true },
        },
        capeswapReturnTracking: { carrier: 'ups', number: BACK },
      },
    });
  // What the carrier weighed, asked for with the package details
  const weighs = (value, unit = 'LBS', status = 'DELIVERED') =>
    labelCompany({
      'POST /tracks/': body => ({
        tracking_number: body.tracking_number,
        tracking_status: { status },
        ...(body.include_package_details ? { weight: [{ value, unit }] } : {}),
      }),
    });
  const trackingUpdate = async (note, number, transport, env = ENV) =>
    labelsWebhook.webhook(
      {
        query: { token: WEBHOOK_TOKEN },
        body: {
          event: 'track_updated',
          data: {
            carrier: 'ups',
            tracking_number: number,
            metadata: note,
            tracking_status: { status: 'TRANSIT' },
          },
        },
      },
      fakeRes(),
      { env, transport }
    );

  it('a return that weighs far less is flagged from the tracking update, and nothing moves', async () => {
    returning();
    const { transport, calls } = weighs('1.5');
    await trackingUpdate(`capeswap-return:${TX}`, BACK, transport);
    expect(calls[0].body).toMatchObject({ include_package_details: true, tracking_number: BACK });
    expect(metadata().capeswapWeightAudit).toMatchObject({
      flag: 'WEIGHT_MISMATCH',
      outboundOz: 48,
      returnOz: 24,
      returnSource: 'carrier',
      diffOz: -24,
      diffPercent: 50,
    });
    expect(sendWeightEmail).toHaveBeenCalledTimes(1);
    expect(lastStep()).toBe(T('mark-return-shipped'));
    // The next update about the same parcel doesn't ask again
    await trackingUpdate(`capeswap-return:${TX}`, BACK, transport);
    expect(calls.length).toBe(1);
  });

  it('"delivered" doesn\'t start the refund timer until an admin looked at the weights', async () => {
    returning();
    const { transport } = weighs('1.5');
    const look = () =>
      lookOnce({
        client: world.client,
        getTrack: async () => ({ status: 'DELIVERED' }),
        fromVersion: 8,
        log: () => {},
        env: ENV,
        transport,
      });
    expect(await look()).toMatchObject({ delivered: 0, held: 1 });
    expect(lastStep()).toBe(T('mark-return-shipped'));
    as(SELLER);
    expect((await step('mark-return-received', ENV)).body.reason).toBe('weight-mismatch');
    as(ADMIN, true);
    expect((await decide('return-delivered', ENV)).body.reason).toBe('weight-mismatch');
    expect((await openClaimOrders(world.client, ENV)).weights).toMatchObject([
      { id: TX, state: 'return-shipped', weightAudit: { outboundOz: 48, returnOz: 24 } },
    ]);

    expect((await decide('clear-weight', ENV)).statusCode).toBe(200);
    expect(metadata().capeswapWeightAudit).toMatchObject({ clearedBy: 'admin' });
    expect((await openClaimOrders(world.client, ENV)).weights).toEqual([]);
    expect(await look()).toMatchObject({ delivered: 1 });
    expect(lastStep()).toBe(T('operator-mark-return-delivered'));
  });

  it('a return within 5% and 4 oz goes on by itself', async () => {
    returning([reading('outbound', 'label', 80)]);
    const { transport } = weighs('78', 'OZ');
    await trackingUpdate(`capeswap-return:${TX}`, BACK, transport);
    expect(metadata().capeswapWeightAudit).toMatchObject({ flag: null, diffPercent: 2.5 });
    expect(sendWeightEmail).not.toHaveBeenCalled();
    const looked = await lookOnce({
      client: world.client,
      getTrack: async () => ({ status: 'DELIVERED' }),
      fromVersion: 8,
      log: () => {},
      env: ENV,
      transport,
    });
    expect(looked).toMatchObject({ delivered: 1 });
  });

  it('either limit is enough, and both can be changed in the settings', async () => {
    // 3 oz of 40 is 7.5%: over the percent, under the ounces
    const back = { transactionId: TX, side: 'return', weight: '37 oz' };
    as(SELLER);
    returning([reading('outbound', 'label', 40)]);
    await call(antiScamRoutes.weight, back, ENV);
    expect(metadata().capeswapWeightAudit.flag).toBe('WEIGHT_MISMATCH');
    returning([reading('outbound', 'label', 40)]);
    await call(antiScamRoutes.weight, back, { ...ENV, PROTECT_WEIGHT_PERCENT: '10' });
    expect(metadata().capeswapWeightAudit.flag).toBeNull();
  });

  it("the outbound label's own weight gives way to what UPS measured", async () => {
    returning();
    world.store.get(TX).attributes.lastTransition = T('mark-delivered');
    const { transport } = weighs('3.25', 'LBS', 'TRANSIT');
    await trackingUpdate(`capeswap-order:${TX}`, OUT, transport);
    const { readings } = metadata().capeswapWeights;
    expect(readings.find(r => r.source === 'carrier')).toMatchObject({ side: 'outbound', oz: 52 });
  });

  it('while the switch is off nothing is asked, flagged or held', async () => {
    returning();
    const { transport, calls } = weighs('1.5');
    await trackingUpdate(`capeswap-return:${TX}`, BACK, transport, LABELS);
    expect(calls).toEqual([]);
    expect(metadata().capeswapWeightAudit).toBeUndefined();
  });
});
