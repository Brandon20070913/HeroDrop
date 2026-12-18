/**
 * CapeSwap launch switch (LAUNCH_MODE): sellers_only keeps every purchase and offer closed on
 * the server; open lets them through. The order endpoints are run for real, with a stand-in for
 * Sharetribe that must never be called while buying is closed.
 */
jest.mock('./sdk', () => ({
  getSdk: jest.fn(),
  getTrustedSdk: jest.fn(),
  createCookieTokenStore: jest.fn(() => ({})),
  fetchCommission: jest.fn(),
  handleError: jest.fn(),
  serialize: jest.fn(data => data),
}));

const sdkUtil = require('./sdk');
const core = require('../../src/util/capeswapLaunchModeCore');
const launch = require('./capeswapLaunchMode');
const { browserBuyingSwitches, buyingSwitches } = require('./capeswapBuying/switches');
const initiatePrivileged = require('../api/initiate-privileged');
const transitionPrivileged = require('../api/transition-privileged');

const fakeRes = () => {
  const res = { statusCode: null, body: null, headers: {} };
  res.status = jest.fn(code => {
    res.statusCode = code;
    return res;
  });
  res.set = jest.fn((k, v) => {
    res.headers[k] = v;
    return res;
  });
  res.send = jest.fn(body => {
    res.body = JSON.parse(body);
    return res;
  });
  res.end = jest.fn(() => res);
  return res;
};

const withLaunchMode = (value, fn) => {
  const before = process.env.LAUNCH_MODE;
  if (value === undefined) {
    delete process.env.LAUNCH_MODE;
  } else {
    process.env.LAUNCH_MODE = value;
  }
  try {
    return fn();
  } finally {
    process.env.LAUNCH_MODE = before;
  }
};

describe('LAUNCH_MODE setting', () => {
  it('is sellers_only unless the setting is exactly the word open', () => {
    expect(core.readLaunchMode(undefined)).toBe('sellers_only');
    expect(core.readLaunchMode('')).toBe('sellers_only');
    expect(core.readLaunchMode('sellers_only')).toBe('sellers_only');
    expect(core.readLaunchMode('opne')).toBe('sellers_only');
    expect(core.readLaunchMode('true')).toBe('sellers_only');
    expect(core.readLaunchMode('open')).toBe('open');
    expect(core.readLaunchMode(' OPEN ')).toBe('open');
  });

  it('reads the day buying opens, and falls back to January 20 for anything else', () => {
    expect(core.readBuyingOpens('2027-02-01')).toBe('2027-02-01');
    expect(core.readBuyingOpens(undefined)).toBe('2027-01-20');
    expect(core.readBuyingOpens('January 20')).toBe('2027-01-20');
    expect(core.readBuyingOpens('2027-02-30')).toBe('2027-01-20');
    expect(core.launchModeOf({ LAUNCH_MODE: 'open', LAUNCH_BUYING_OPENS: '2027-03-01' })).toEqual({
      mode: 'open',
      buyingOpens: '2027-03-01',
    });
  });
});

describe('which order steps close while buying is closed', () => {
  const closed = [
    'transition/request-payment',
    'transition/request-payment-after-inquiry',
    'transition/request-payment-for-offer',
    'transition/request-payment-to-accept-offer',
    'transition/request-klarna-payment',
    'transition/autopay-offer',
    'transition/make-offer-1',
    'transition/make-offer-2-auto-accept',
    'transition/accept-offer-1',
    'transition/counter-offer-3',
    'transition/accept-counter-2',
  ];
  const stillOpen = [
    'transition/confirm-payment',
    'transition/confirm-klarna-payment',
    'transition/confirm-offer-payment',
    'transition/mark-delivered',
    'transition/mark-received',
    'transition/dispute',
    'transition/cancel',
    'transition/decline-offer-1',
    'transition/withdraw-offer-2',
    'transition/expire-offer-1',
    'transition/review-1-by-customer',
    'transition/inquire',
  ];

  it.each(closed)('%s is refused', t => expect(core.isClosedStep(t)).toBe(true));
  it.each(stillOpen)('%s still runs', t => expect(core.isClosedStep(t)).toBe(false));

  it('refuses a real order start but not a price preview', () => {
    const env = {};
    expect(launch.isRefusedWhileClosed({ kind: 'initiate', isSpeculative: false }, env)).toBe(true);
    expect(launch.isRefusedWhileClosed({ kind: 'initiate', isSpeculative: true }, env)).toBe(false);
    expect(
      launch.isRefusedWhileClosed(
        { kind: 'initiate', isSpeculative: false },
        { LAUNCH_MODE: 'open' }
      )
    ).toBe(false);
  });
});

describe('offers while buying is closed', () => {
  it('tells the browser offers are off, whatever OFFERS says', () => {
    const env = { OFFERS: 'true', OFFERS_AUTOPAY: 'true', CHECKOUT_FAST: 'true' };
    expect(buyingSwitches(env).offers).toBe(true);
    expect(browserBuyingSwitches(env)).toMatchObject({
      offers: false,
      offersAutopay: false,
      checkoutFast: true,
    });
    expect(browserBuyingSwitches({ ...env, LAUNCH_MODE: 'open' })).toMatchObject({
      offers: true,
      offersAutopay: true,
    });
  });
});

describe('the order endpoints', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sdkUtil.getSdk.mockImplementation(() => {
      throw new Error('Sharetribe must not be asked while buying is closed');
    });
  });

  it('initiate-privileged refuses a purchase with 403 and the day buying opens', () => {
    const res = fakeRes();
    withLaunchMode(undefined, () =>
      initiatePrivileged(
        {
          body: {
            isSpeculative: false,
            orderData: {},
            bodyParams: { transition: 'transition/request-payment', params: {} },
          },
        },
        res
      )
    );
    expect(res.statusCode).toBe(403);
    expect(res.body.data).toEqual({ code: 'capeswap-buying-closed', buyingOpens: '2027-01-20' });
    expect(sdkUtil.getSdk).not.toHaveBeenCalled();
    expect(sdkUtil.getTrustedSdk).not.toHaveBeenCalled();
  });

  it('transition-privileged refuses paying for an offer while closed', () => {
    const res = fakeRes();
    withLaunchMode('sellers_only', () =>
      transitionPrivileged(
        {
          body: {
            isSpeculative: false,
            orderData: {},
            bodyParams: {
              id: 'tx-1',
              transition: 'transition/request-payment-for-offer',
              params: {},
            },
          },
        },
        res
      )
    );
    expect(res.statusCode).toBe(403);
    expect(sdkUtil.getSdk).not.toHaveBeenCalled();
  });

  it('transition-privileged lets a step after payment through while closed', () => {
    const res = fakeRes();
    // The gate passes it on; the stand-in then answers for Sharetribe
    sdkUtil.getSdk.mockImplementation(() => ({
      transactions: { show: jest.fn(() => Promise.reject(new Error('stand-in'))) },
      listings: { show: jest.fn(() => Promise.reject(new Error('stand-in'))) },
    }));
    withLaunchMode('sellers_only', () =>
      transitionPrivileged(
        {
          body: {
            isSpeculative: false,
            orderData: {},
            bodyParams: { id: 'tx-1', transition: 'transition/mark-delivered', params: {} },
          },
        },
        res
      )
    );
    expect(res.statusCode).not.toBe(403);
    expect(sdkUtil.getSdk).toHaveBeenCalled();
  });
});

describe('the top bar close note per mode', () => {
  it('has its own note while buying is closed, and the plain offer key once open', () => {
    expect(core.promoBarKeyOf('GRANDOPENING|2027-07-31', true)).toBe(
      'GRANDOPENING|2027-07-31|buying-closed'
    );
    expect(core.promoBarKeyOf('GRANDOPENING|2027-07-31', false)).toBe('GRANDOPENING|2027-07-31');
  });

  it("the server's early script reads the closed-mode note while buying is closed", () => {
    const { heroDropPromoBarScript } = require('../renderer');
    const promoSettings = require('../../src/config/heroDropPromo');
    const promoCore = require('../../src/util/heroDropPromoCore');
    const offerKey = promoCore.promoKey(promoSettings);
    const saved = process.env.LAUNCH_MODE;
    try {
      process.env.LAUNCH_MODE = 'sellers_only';
      const closedScript = heroDropPromoBarScript('');
      expect(closedScript).toContain(JSON.stringify(`${offerKey}|buying-closed`));

      process.env.LAUNCH_MODE = 'open';
      const openScript = heroDropPromoBarScript('');
      // Once open, the script is there only while the grand opening offer runs
      if (openScript) {
        expect(openScript).toContain(JSON.stringify(`${offerKey}`));
        expect(openScript).not.toContain('buying-closed');
      }
    } finally {
      process.env.LAUNCH_MODE = saved;
    }
  });
});
