/**
 * Protection suite, Phase 2.3: a bank dispute freezes the order, and can't end in two refunds.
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

const crypto = require('crypto');
const { requireUser } = require('../capeswapFirsts/routeHelpers');
const { getTrustedSdk } = require('../sdk');
const { getIntegrationClient } = require('../capeswapIntegration');
const webhookRoute = require('../../api/capeswapDisputeWebhook');
const protectionRoutes = require('../../api/capeswapProtection');
const claims = require('../../api/capeswapClaims');
const { lookOnce } = require('../capeswapClaims/returnWatch');
const chargebacks = require('./chargebacks');
const vault = require('./vault');
const { ENV: BASE, fakeBucket, fakeOrders, paidOrder } = require('./testHelpers');

const SECRET = 'whsec_test_secret';
const ENV = {
  ...BASE,
  PROTECT_CHARGEBACKS: 'true',
  PROTECT_ORDER_VAULT: 'true',
  STRIPE_DISPUTE_WEBHOOK_SECRET: SECRET,
  CAPESWAP_OWNER_EMAIL: 'owner@example.com',
  SEALED_PROTECTION: 'true',
  CLAIMS_FROM_PROCESS_VERSION: '8',
};
const TX = '00000000-0000-4000-8000-0000000000f1';
const BUYER = '00000000-0000-4000-8000-00000000b001';
const SELLER = '00000000-0000-4000-8000-000000005001';
const NOW = Date.parse('2026-12-21T12:00:00.000Z');
const SECONDS = NOW / 1000;
const T = name => `transition/${name}`;

const fakeRes = () => {
  const res = { statusCode: null, body: null, headers: {} };
  res.status = code => {
    res.statusCode = code;
    return res;
  };
  res.set = headers => {
    Object.assign(res.headers, typeof headers === 'object' ? headers : {});
    return res;
  };
  res.json = body => {
    res.body = body;
    return res;
  };
  res.send = body => {
    res.body = body;
    return res;
  };
  res.end = () => res;
  return res;
};

const dispute = (extra = {}) => ({
  id: 'dp_test1234567890',
  object: 'dispute',
  amount: 36500,
  currency: 'usd',
  reason: 'product_not_received',
  status: 'needs_response',
  created: SECONDS - 60,
  evidence_details: { due_by: SECONDS + 7 * 86400 },
  payment_intent: 'pi_test1234567890',
  ...extra,
});

let bucket;
let world;
let mails;
let emailWorks;
const sender = {
  send: async mail => {
    if (!emailWorks) {
      return { ok: false };
    }
    mails.push(mail);
    return { ok: true };
  },
};

const notify = async (
  type,
  object,
  { created = SECONDS, secret = SECRET, env = ENV, transport = bucket.transport } = {}
) => {
  const body = Buffer.from(
    JSON.stringify({ id: 'evt_1', type, created, livemode: false, data: { object } })
  );
  const v1 = crypto
    .createHmac('sha256', secret)
    .update(`${SECONDS}.`)
    .update(body)
    .digest('hex');
  const res = fakeRes();
  await webhookRoute.webhook(
    {
      body,
      get: name => (name === 'stripe-signature' ? `t=${SECONDS},v1=${v1}` : undefined),
    },
    res,
    { env, now: NOW, client: world.client, transport, sender }
  );
  return res;
};

const setWorld = (orderExtra = {}) => {
  world = fakeOrders({
    orders: [paidOrder({ id: TX, ...orderExtra })],
    listings: [
      {
        id: '00000000-0000-4000-8000-000000001001',
        type: 'listing',
        attributes: {
          title: 'LEGO 76178 Daily Bugle',
          description: 'Sealed box.',
          price: { amount: 35000, currency: 'USD' },
          publicData: { box: 'sealed' },
          metadata: {},
        },
        images: [],
      },
    ],
    users: [
      { id: BUYER, type: 'user', attributes: { email: 'bea@example.com', profile: {} } },
      { id: SELLER, type: 'user', attributes: { email: 'sam@example.com', profile: {} } },
    ],
  });
  getIntegrationClient.mockReturnValue(world.client);
};
const SHIPPED = [[T('mark-delivered'), '2026-12-20T18:00:00.000Z', 'provider']];
const steps = () => world.writes.filter(w => w.path === 'transactions/transition');
const saved = () => world.store.get(TX).attributes.metadata.capeswapChargeback;
const listed = () => chargebacks.readDisputes({ env: ENV, transport: bucket.transport });
// Sharetribe refuses the next steps on the order, with this answer
const refuseSteps = (count, status, before = () => {}) => {
  const { post } = world.client;
  let left = count;
  world.client.post = async (path, body) => {
    if (path === 'transactions/transition' && left > 0) {
      left -= 1;
      before();
      throw Object.assign(new Error('refused'), { status });
    }
    return post(path, body);
  };
};

beforeEach(() => {
  bucket = fakeBucket();
  mails = [];
  emailWorks = true;
  setWorld({ steps: SHIPPED });
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('the notice from Stripe', () => {
  it('is not found while the switch is off, and refused with a wrong signature', async () => {
    const off = await notify('charge.dispute.created', dispute(), {
      env: { ...ENV, PROTECT_CHARGEBACKS: '' },
    });
    expect(off.statusCode).toBe(404);
    const wrong = await notify('charge.dispute.created', dispute(), { secret: 'whsec_other' });
    expect(wrong.statusCode).toBe(400);
    expect(world.writes).toEqual([]);
  });

  it('created: writes the dispute, holds the payout and emails the owner', async () => {
    const res = await notify('charge.dispute.created', dispute());
    expect(res.statusCode).toBe(200);
    // The buyer and the seller can read the order: nothing about the dispute itself is on it
    expect(saved()).toEqual({
      id: 'dp_test1234567890',
      status: 'needs_response',
      stateBefore: 'delivered',
      eventAt: SECONDS,
      updatedAt: '2026-12-21T12:00:00.000Z',
      hold: { step: T('operator-dispute'), at: '2026-12-21T12:00:00.000Z' },
    });
    expect(await listed()).toMatchObject([
      {
        id: 'dp_test1234567890',
        transactionId: TX,
        reason: 'product_not_received',
        amount: 36500,
        currency: 'USD',
        dueBy: '2026-12-28T12:00:00.000Z',
        emailed: 'needs_response',
      },
    ]);
    // The note that freezes the order comes before the step that holds the payout
    expect(world.writes[0].path).toBe('transactions/update_metadata');
    expect(steps().map(s => s.body.transition)).toEqual([T('operator-dispute')]);
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toBe('owner@example.com');
    expect(mails[0].subject).toContain('answer needed');
  });

  it('holds the payout of an order the carrier delivered too', async () => {
    setWorld({
      steps: [
        ...SHIPPED,
        [T('operator-mark-carrier-delivered'), '2026-12-21T09:00:00Z', 'operator'],
      ],
    });
    await notify('charge.dispute.created', dispute());
    expect(steps()[0].body.transition).toBe(T('operator-dispute-after-carrier-delivered'));
  });

  it('leaves an open claim where it is, frozen', async () => {
    setWorld({ steps: [...SHIPPED, [T('dispute'), '2026-12-21T09:00:00.000Z', 'customer']] });
    await notify('charge.dispute.created', dispute());
    expect(steps()).toEqual([]);
    expect(saved().stateBefore).toBe('disputed');
  });

  it('works once for a notice Stripe sends twice, and skips an older one', async () => {
    await notify('charge.dispute.created', dispute());
    await notify('charge.dispute.created', dispute());
    expect(steps()).toHaveLength(1);
    expect(mails).toHaveLength(1);
    await notify('charge.dispute.closed', dispute({ status: 'won' }), { created: SECONDS + 50 });
    // "updated" was made before "closed", and arrives after it
    await notify('charge.dispute.updated', dispute({ status: 'under_review' }), {
      created: SECONDS + 10,
    });
    expect(saved().status).toBe('won');
  });

  it('asks Stripe to send it again when Sharetribe is down', async () => {
    world.client.post = async () => {
      throw Object.assign(new Error('down'), { status: 503 });
    };
    expect((await notify('charge.dispute.created', dispute())).statusCode).toBe(500);
  });

  it('emails the owner after all when the first try broke off halfway', async () => {
    // Sharetribe answers the note, and not the step that holds the payout
    refuseSteps(1, 503);
    expect((await notify('charge.dispute.created', dispute())).statusCode).toBe(500);
    expect(mails).toHaveLength(0);
    expect((await notify('charge.dispute.created', dispute())).statusCode).toBe(200);
    expect(mails).toHaveLength(1);
    expect(saved().hold.step).toBe(T('operator-dispute'));
  });

  it('emails after all when the private list could not be saved, and holds once', async () => {
    let broken = 1;
    const transport = async (url, options) => {
      if (options?.method === 'PUT' && url.includes('protection-disputes') && broken > 0) {
        broken -= 1;
        return { ok: false, status: 500 };
      }
      return bucket.transport(url, options);
    };
    const first = await notify('charge.dispute.created', dispute(), { transport });
    expect(first.statusCode).toBe(500);
    await notify('charge.dispute.created', dispute(), { transport });
    expect(mails).toHaveLength(1);
    expect(steps()).toHaveLength(1);
  });

  it('has Stripe send the notice again when the email failed, for one hour', async () => {
    emailWorks = false;
    expect((await notify('charge.dispute.created', dispute())).statusCode).toBe(500);
    // The order is frozen and held all the same
    expect(saved().hold.step).toBe(T('operator-dispute'));
    const old = { created: SECONDS - 2 * 60 * 60 };
    const second = dispute({ id: 'dp_test0000000002', payment_intent: 'pi_somebodyelse123' });
    expect((await notify('charge.dispute.created', second, old)).statusCode).toBe(200);
    emailWorks = true;
    expect((await notify('charge.dispute.created', dispute())).statusCode).toBe(200);
    expect(mails).toHaveLength(1);
    expect(steps()).toHaveLength(1);
  });

  it('does not make Stripe repeat itself when no owner email is set', async () => {
    const env = { ...ENV, CAPESWAP_OWNER_EMAIL: '' };
    expect((await notify('charge.dispute.created', dispute(), { env })).statusCode).toBe(200);
  });

  it('holds the payout when the carrier delivers in the same moment', async () => {
    refuseSteps(1, 409, () => {
      world.store.get(TX).attributes.lastTransition = T('operator-mark-carrier-delivered');
    });
    await notify('charge.dispute.created', dispute());
    expect(steps().map(s => s.body.transition)).toEqual([
      T('operator-dispute-after-carrier-delivered'),
    ]);
    expect(saved().hold.step).toBe(T('operator-dispute-after-carrier-delivered'));
  });

  it('tries the hold again with the next notice when it was refused', async () => {
    refuseSteps(2, 409);
    await notify('charge.dispute.created', dispute());
    expect(saved().hold).toMatchObject({ step: null, failed: true });
    await notify('charge.dispute.updated', dispute(), { created: SECONDS + 5 });
    expect(saved().hold.step).toBe(T('operator-dispute'));
  });

  it('stays frozen while another dispute about the same order is open', async () => {
    await notify('charge.dispute.created', dispute());
    const other = dispute({ id: 'dp_test0000000002', status: 'won' });
    await notify('charge.dispute.closed', other, { created: SECONDS + 5 });
    expect(saved()).toMatchObject({ id: 'dp_test1234567890', status: 'needs_response' });
    expect((await listed()).map(d => d.status)).toEqual(['needs_response', 'won']);
  });

  it('shows the buyer and the seller only that there is one', async () => {
    await notify('charge.dispute.created', dispute());
    process.env.SEALED_PROTECTION = 'true';
    process.env.CLAIMS_FROM_PROCESS_VERSION = '8';
    try {
      for (const userId of [BUYER, SELLER]) {
        requireUser.mockResolvedValue({ userId, isAdmin: false, sdk: {} });
        const res = fakeRes();
        await claims.evidence({ query: { transactionId: TX } }, res, { env: ENV });
        expect(res.body.evidence.chargeback).toBeTruthy();
        expect(JSON.stringify(res.body.evidence.chargeback)).not.toMatch(
          /product_not_received|36500|2026-12-28|dp_test/
        );
      }
    } finally {
      delete process.env.SEALED_PROTECTION;
      delete process.env.CLAIMS_FROM_PROCESS_VERSION;
    }
  });

  it('keeps a dispute whose order it cannot find, for a person', async () => {
    await notify('charge.dispute.created', dispute({ payment_intent: 'pi_somebodyelse123' }));
    requireUser.mockResolvedValue({ userId: 'admin', isAdmin: true });
    const res = fakeRes();
    await protectionRoutes.adminReview({}, res, { env: ENV, transport: bucket.transport });
    expect(res.body.disputes).toMatchObject([{ transactionId: null, stage: 'answer' }]);
    expect(mails[0].subject).toContain('no order found');
  });
});

describe('no double refund', () => {
  const asBuyer = () => requireUser.mockResolvedValue({ userId: BUYER, isAdmin: false, sdk: {} });
  const asSeller = () => requireUser.mockResolvedValue({ userId: SELLER, isAdmin: false, sdk: {} });
  const asAdmin = () => requireUser.mockResolvedValue({ userId: 'admin', isAdmin: true, sdk: {} });
  const transition = jest.fn();
  beforeEach(() => {
    transition.mockReset();
    transition.mockResolvedValue({ status: 200, statusText: 'OK', data: {} });
    getTrustedSdk.mockResolvedValue({ transactions: { transition } });
    process.env.SEALED_PROTECTION = 'true';
    process.env.CLAIMS_FROM_PROCESS_VERSION = '8';
  });
  afterEach(() => {
    delete process.env.SEALED_PROTECTION;
    delete process.env.CLAIMS_FROM_PROCESS_VERSION;
  });
  const step = async (name, body = {}) => {
    const res = fakeRes();
    await claims.step(
      { body: { transactionId: TX, transition: T(name), ...body }, get: () => null },
      res,
      { env: ENV }
    );
    return res;
  };
  const decide = async action => {
    const res = fakeRes();
    await claims.adminDecide({ body: { transactionId: TX, action } }, res, { env: ENV });
    return res;
  };

  it('stops the refund steps of the seller, the buyer and the admin while the bank decides', async () => {
    setWorld({
      steps: [...SHIPPED, [T('mark-return-received'), '2026-12-21T09:00:00.000Z', 'provider']],
    });
    await notify('charge.dispute.created', dispute());
    world.writes.length = 0;
    asSeller();
    const refund = await step('refund-after-return-check');
    expect(refund.statusCode).toBe(409);
    expect(refund.body.statusText).toBe('capeswapClaims/bank-dispute');
    expect(transition).not.toHaveBeenCalled();
    expect(world.writes).toEqual([]);

    setWorld({ steps: [...SHIPPED, [T('dispute'), '2026-12-21T09:00:00.000Z', 'customer']] });
    await notify('charge.dispute.updated', dispute({ status: 'under_review' }));
    world.writes.length = 0;
    asAdmin();
    for (const action of ['refund-no-return', 'deny', 'approve-return']) {
      expect((await decide(action)).body.reason).toBe('bank-dispute');
    }
    expect(world.writes).toEqual([]);
  });

  it('stops a new claim and the shipping of an order that has not left yet', async () => {
    setWorld();
    await notify('charge.dispute.created', dispute());
    expect(steps()).toEqual([]);
    asSeller();
    expect((await step('mark-delivered')).body.reason).toBe('bank-dispute');
    asBuyer();
    expect((await step('dispute')).body.reason).toBe('bank-dispute');
  });

  it('stays frozen after the bank gave the money back, and opens again after a win', async () => {
    setWorld({ steps: [...SHIPPED, [T('dispute'), '2026-12-21T09:00:00.000Z', 'customer']] });
    await notify('charge.dispute.closed', dispute({ status: 'lost' }));
    asAdmin();
    expect((await decide('refund-no-return')).body.reason).toBe('bank-dispute');
    expect(mails[0].text).toContain("Don't refund this order");

    setWorld({ steps: [...SHIPPED, [T('dispute'), '2026-12-21T09:00:00.000Z', 'customer']] });
    bucket = fakeBucket();
    await notify('charge.dispute.closed', dispute({ status: 'won' }));
    expect((await decide('deny')).statusCode).toBe(200);
  });

  it('the return watch does not start the timer that refunds a frozen return', async () => {
    setWorld({
      steps: [...SHIPPED, [T('mark-return-shipped'), '2026-12-21T09:00:00.000Z', 'customer']],
      metadata: { capeswapReturnTracking: { carrier: 'usps', number: '9400111899223197428490' } },
    });
    await notify('charge.dispute.created', dispute());
    world.writes.length = 0;
    const counts = await lookOnce({
      client: world.client,
      getTrack: async () => ({ status: 'DELIVERED' }),
      fromVersion: 8,
      log: () => {},
    });
    expect(counts).toMatchObject({ frozen: 1, delivered: 0 });
    expect(world.writes).toEqual([]);
  });
});

describe('the evidence pack', () => {
  const JPEG = Buffer.concat([
    Buffer.from('ffd8ffc0001108000a001403012200021101031101', 'hex'),
    Buffer.alloc(200, 7),
    Buffer.from('ffd9', 'hex'),
  ]);
  const photoKey = `box-photo/${'a'.repeat(32)}.jpg`;
  const lotKey = `box-photo/${'b'.repeat(32)}.jpg`;
  const stripeCalls = [];
  const stripeTransport = async (url, options) => {
    stripeCalls.push({ url, options });
    const answer = url.endsWith('/files')
      ? { id: `file_test${stripeCalls.length}00000000` }
      : { id: 'dp_test1234567890', status: 'needs_response' };
    return { ok: true, status: 200, json: async () => answer };
  };
  const admin = () => requireUser.mockResolvedValue({ userId: 'admin', isAdmin: true });
  const env = { ...ENV, PROTECT_DISPUTES_STRIPE_KEY: 'rk_test_abc123' };
  const call = async (handler, req, options = {}) => {
    const res = fakeRes();
    await handler(req, res, { env, transport: bucket.transport, stripeTransport, ...options });
    return res;
  };

  beforeEach(async () => {
    stripeCalls.length = 0;
    admin();
    bucket.files.set(photoKey, JPEG);
    bucket.files.set(lotKey, JPEG);
    setWorld({
      steps: SHIPPED,
      metadata: {
        capeswapBoxPhotos: {
          photos: {
            front: { photoKey, at: '2026-12-20T17:00:00.000Z' },
            lotCode: { photoKey: lotKey, at: '2026-12-20T17:05:00.000Z' },
          },
        },
        capeswapTracking: {
          carrier: 'usps',
          number: '9400111899223197428490',
          savedAt: '2026-12-20T18:00:00.000Z',
        },
      },
    });
    await vault.syncOrder({
      client: world.client,
      transactionId: TX,
      messages: [
        {
          id: 'm1',
          from: BUYER,
          text: 'Thanks, it arrived (great box!)',
          at: '2026-12-21T08:00:00Z',
        },
      ],
      env,
      transport: bucket.transport,
      fetchPhoto: async () => ({ ok: false }),
      now: () => NOW,
    });
    await notify('charge.dispute.created', dispute(), { env });
  });

  it('gathers the order record into text fields and files', async () => {
    const res = await call(protectionRoutes.disputePack, { query: { transactionId: TX } });
    expect(res.body.record).toMatchObject({ source: 'record', intact: true });
    expect(res.body.dispute).toMatchObject({ stage: 'answer', payoutHeld: true, frozen: true });
    // Held in "disputed": without a decision the order's own timer refunds after 60 days
    expect(res.body.dispute.nextTimer.does).toBe('refund');
    expect(res.body.texts).toMatchObject({
      customer_email_address: 'bea@example.com',
      shipping_tracking_number: '9400111899223197428490',
      shipping_date: '2026-12-20',
    });
    expect(res.body.texts.shipping_address).toContain('1 Main St');
    expect(res.body.files.map(f => f.name)).toEqual(['receipt', 'shipping', 'messages']);
    const total = res.body.files.reduce((sum, f) => sum + f.bytes, 0);
    expect(total).toBeLessThan(4.5 * 1024 * 1024);
  });

  it('gives each file as a PDF with the photos in it, and the whole record as JSON', async () => {
    const shipping = await call(protectionRoutes.disputeFile, {
      query: { transactionId: TX, name: 'shipping' },
    });
    expect(shipping.headers['Content-Type']).toBe('application/pdf');
    const pdf = shipping.body.toString('latin1');
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.match(/\/Subtype \/Image/g)).toHaveLength(2);
    expect(pdf).toContain('the factory stamp');
    const messages = await call(protectionRoutes.disputeFile, {
      query: { transactionId: TX, name: 'messages' },
    });
    expect(messages.body.toString('latin1')).toContain('\\(great box!\\)');
    const record = await call(protectionRoutes.disputeFile, {
      query: { transactionId: TX, name: 'record' },
    });
    expect(JSON.parse(record.body.toString('utf8')).entries.map(e => e.kind)).toContain('payment');
  });

  it('puts it on the dispute as a draft, and submits only when asked', async () => {
    const draft = await call(protectionRoutes.disputeSend, {
      body: { transactionId: TX, submit: false },
    });
    expect(draft.statusCode).toBe(200);
    const last = stripeCalls[stripeCalls.length - 1];
    expect(last.url).toBe('https://api.stripe.com/v1/disputes/dp_test1234567890');
    const form = new URLSearchParams(last.options.body);
    expect(form.get('submit')).toBe('false');
    expect(form.get('evidence[receipt]')).toMatch(/^file_/);
    expect(form.get('evidence[shipping_documentation]')).toMatch(/^file_/);
    expect((await listed())[0].sent).toMatchObject({ submitted: false });
    // Not on the order, which the buyer can read
    expect(saved().sent).toBeUndefined();

    // Stripe's own notice about the answer changes the status, and keeps what was sent
    await notify('charge.dispute.updated', dispute({ status: 'needs_response' }), {
      env,
      created: SECONDS + 5,
    });
    expect((await listed())[0].sent).toMatchObject({ submitted: false });

    await call(protectionRoutes.disputeSend, { body: { transactionId: TX, submit: true } });
    const sent = new URLSearchParams(stripeCalls[stripeCalls.length - 1].options.body);
    expect(sent.get('submit')).toBe('true');
    // A notice that came while it was being sent keeps its newer status
    await notify('charge.dispute.updated', dispute({ status: 'under_review' }), {
      env,
      created: SECONDS + 9,
    });
    await chargebacks.noteSent({
      disputeId: 'dp_test1234567890',
      sent: { submitted: true },
      env,
      transport: bucket.transport,
    });
    expect((await listed())[0]).toMatchObject({
      status: 'under_review',
      sent: { submitted: true },
    });
    expect(saved().status).toBe('under_review');
    // Once and for good
    const again = await call(protectionRoutes.disputeSend, {
      body: { transactionId: TX, submit: true },
    });
    expect(again.statusCode).toBe(409);
  });

  it('can still be read and downloaded without the Stripe key, but not sent', async () => {
    const noKey = { ...ENV };
    const shown = await call(
      protectionRoutes.disputePack,
      { query: { transactionId: TX } },
      { env: noKey }
    );
    expect(shown.body.canSend).toBe(false);
    const res = await call(
      protectionRoutes.disputeSend,
      { body: { transactionId: TX, submit: true } },
      { env: noKey }
    );
    expect(res.statusCode).toBe(503);
    expect(stripeCalls).toEqual([]);
  });
});
