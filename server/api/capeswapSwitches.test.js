/**
 * CapeSwap Build 8: the owner's switches page, the server's answer.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const { switchesReport, ORDER } = require('../api-util/capeswapBuying/report');
const configBuying = require('../../src/config/configCapeSwapBuying');
const { adminSwitches } = require('./capeswapSwitches');

const ADMIN = '00000000-0000-4000-8000-0000000000a1';
const KEYS = {
  SHARETRIBE_INTEGRATION_CLIENT_ID: 'id-for-tests',
  SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'secret-for-tests',
};
const EMAIL = {
  CAPESWAP_EMAIL_PROVIDER: 'resend',
  RESEND_API_KEY: 'key-for-tests',
  CAPESWAP_EMAIL_FROM: 'CapeSwap <hello@send.example.com>',
  CAPESWAP_EMAIL_POSTAL_ADDRESS: 'CapeSwap, 123 Example Street, City, ST 00000',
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
  res.end = () => res;
  return res;
};

const byId = (report, id) => report.switches.find(s => s.id === id);
const need = (entry, id) => entry.needs.find(n => n.id === id);

describe('the switches report', () => {
  it('lists every build of the job once, in the order to switch them on', () => {
    const report = switchesReport({});
    expect(report.switches.map(s => s.id)).toEqual(ORDER);
    expect(
      report.switches
        .map(s => s.id)
        .slice()
        .sort()
    ).toEqual(
      configBuying.flags
        .map(f => f.id)
        .slice()
        .sort()
    );
    expect(report.switches.map(s => s.setting)).toEqual([
      'CHECKOUT_FAST',
      'CHECKOUT_WALLETS',
      'CHECKOUT_WALLETS_EXPRESS',
      'PRICE_CHECK',
      'ALERTS',
      'FOLLOW_SELLERS',
      'OFFERS',
      'OFFERS_AUTOPAY',
      'CHECKOUT_KLARNA',
    ]);
    // The ones that touch payments come last
    expect(report.switches.filter(s => s.money).map(s => s.id)).toEqual([
      'offers',
      'offersAutopay',
      'checkoutKlarna',
    ]);
  });

  it('says Klarna needs the keys, and what to check by hand', () => {
    const without = byId(switchesReport({ CHECKOUT_KLARNA: 'true' }), 'checkoutKlarna');
    expect(without.on).toBe(true);
    // Without the keys the server could not finish a paid order by itself
    expect(without.working).toBe(false);
    expect(need(without, 'integrationKeys').met).toBe(false);
    const withKeys = byId(switchesReport({ CHECKOUT_KLARNA: 'true', ...KEYS }), 'checkoutKlarna');
    expect(withKeys.working).toBe(true);
    expect(withKeys.money).toBe(true);
    expect(withKeys.byHand).toEqual(['klarnaProcess', 'klarnaStripe', 'klarnaSharetribe']);
    expect(byId(switchesReport(KEYS), 'checkoutKlarna').on).toBe(false);
  });

  it('says everything is off with no settings', () => {
    const report = switchesReport({});
    expect(report.switches.every(s => s.on === false && s.working === false)).toBe(true);
    expect(report.lowestOfferPercent).toBe(60);
    expect(report.emailPracticeRun).toBe(false);
  });

  it('is on only for the word true', () => {
    expect(byId(switchesReport({ CHECKOUT_FAST: 'true' }), 'checkoutFast').on).toBe(true);
    expect(byId(switchesReport({ CHECKOUT_FAST: ' TRUE ' }), 'checkoutFast').on).toBe(true);
    expect(byId(switchesReport({ CHECKOUT_FAST: 'yes' }), 'checkoutFast').on).toBe(false);
    expect(byId(switchesReport({ CHECKOUT_FAST: '1' }), 'checkoutFast').on).toBe(false);
  });

  it('says a build is on but not working while its keys are missing', () => {
    const without = byId(switchesReport({ PRICE_CHECK: 'true' }), 'buyerPriceCheck');
    expect(without.on).toBe(true);
    expect(without.working).toBe(false);
    expect(need(without, 'integrationKeys')).toEqual({
      id: 'integrationKeys',
      kind: 'keys',
      met: false,
    });
    const withKeys = byId(switchesReport({ PRICE_CHECK: 'true', ...KEYS }), 'buyerPriceCheck');
    expect(withKeys.working).toBe(true);
  });

  it('knows automatic payment needs offers and the faster checkout', () => {
    const alone = byId(switchesReport({ OFFERS_AUTOPAY: 'true', ...KEYS }), 'offersAutopay');
    expect(alone.on).toBe(true);
    expect(alone.working).toBe(false);
    expect(need(alone, 'offers').met).toBe(false);
    expect(need(alone, 'checkoutFast').met).toBe(false);
    const all = byId(
      switchesReport({
        OFFERS_AUTOPAY: 'true',
        OFFERS: 'true',
        CHECKOUT_FAST: 'true',
        ...KEYS,
      }),
      'offersAutopay'
    );
    expect(all.working).toBe(true);
    expect(all.byHand).toEqual(['autopayProcess']);
  });

  it("knows Stripe's newer wallet button needs the wallet button's own switch", () => {
    const alone = byId(
      switchesReport({ CHECKOUT_WALLETS_EXPRESS: 'true' }),
      'checkoutWalletsExpress'
    );
    expect(alone.on).toBe(true);
    expect(alone.working).toBe(false);
    expect(need(alone, 'checkoutWallets')).toEqual({
      id: 'checkoutWallets',
      kind: 'switch',
      met: false,
    });
    const both = byId(
      switchesReport({ CHECKOUT_WALLETS: 'true', CHECKOUT_WALLETS_EXPRESS: 'true' }),
      'checkoutWalletsExpress'
    );
    expect(both.working).toBe(true);
    expect(both.money).toBe(false);
    expect(both.byHand).toEqual(['stripeDomainExpress', 'applePayLiveTest']);
    // It comes right after the wallet button, and that one is not changed by it
    expect(ORDER.indexOf('checkoutWalletsExpress')).toBe(ORDER.indexOf('checkoutWallets') + 1);
    const wallets = byId(switchesReport({ CHECKOUT_WALLETS: 'true' }), 'checkoutWallets');
    expect(wallets.working).toBe(true);
    expect(wallets.needs).toEqual([]);
    expect(wallets.byHand).toEqual(['stripeDomain', 'applePayLiveTest']);
  });

  it('counts alerts as working without an email service, and says emails are not set', () => {
    const quiet = byId(switchesReport({ ALERTS: 'true', ...KEYS }), 'alerts');
    expect(quiet.working).toBe(true);
    expect(need(quiet, 'emailService')).toEqual({
      id: 'emailService',
      kind: 'optional',
      met: false,
    });
    expect(need(quiet, 'postalAddress').met).toBe(false);
    const sending = byId(switchesReport({ ALERTS: 'true', ...KEYS, ...EMAIL }), 'alerts');
    expect(need(sending, 'emailService').met).toBe(true);
    expect(need(sending, 'postalAddress').met).toBe(true);
  });

  it('says a practice run is not a real email service', () => {
    const report = switchesReport({ ALERTS: 'true', ...KEYS, CAPESWAP_EMAIL_PROVIDER: 'log' });
    expect(report.emailPracticeRun).toBe(true);
    expect(need(byId(report, 'alerts'), 'emailService').met).toBe(false);
  });

  it('reads the lowest offer from its setting', () => {
    expect(switchesReport({ OFFERS_MIN_PERCENT: '75' }).lowestOfferPercent).toBe(75);
    expect(switchesReport({ OFFERS_MIN_PERCENT: 'abc' }).lowestOfferPercent).toBe(60);
  });

  it('never hands out a value of a setting', () => {
    const env = {
      ...KEYS,
      ...EMAIL,
      CHECKOUT_FAST: 'true',
      OFFERS: 'true',
      SHIPPO_API_TOKEN: 'shippo_test_0123456789',
      ADMIN_USER_IDS: ADMIN,
    };
    const text = JSON.stringify(switchesReport(env));
    [
      KEYS.SHARETRIBE_INTEGRATION_CLIENT_ID,
      KEYS.SHARETRIBE_INTEGRATION_CLIENT_SECRET,
      EMAIL.RESEND_API_KEY,
      EMAIL.CAPESWAP_EMAIL_FROM,
      EMAIL.CAPESWAP_EMAIL_POSTAL_ADDRESS,
      env.SHIPPO_API_TOKEN,
      ADMIN,
    ].forEach(value => expect(text).not.toContain(value));
  });
});

describe('GET /api/capeswap/admin/switches', () => {
  afterEach(() => {
    requireUser.mockReset();
  });

  it('answers an admin with the report', async () => {
    requireUser.mockResolvedValue({ userId: ADMIN, isAdmin: true });
    const res = fakeRes();
    await adminSwitches({}, res, { env: { OFFERS: 'true', ...KEYS } });
    expect(requireUser).toHaveBeenCalledWith({}, res, { admin: true });
    expect(res.statusCode).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.switches).toHaveLength(9);
    expect(res.body.switches.find(s => s.id === 'offers').on).toBe(true);
  });

  it('answers nothing more once the admin check has refused', async () => {
    // requireUser has already sent "not allowed" (or "sign in") and hands back null
    requireUser.mockResolvedValue(null);
    const res = fakeRes();
    await adminSwitches({}, res, { env: {} });
    expect(res.body).toBe(null);
  });
});
