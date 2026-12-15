/**
 * Launch basics, Build 5: which orders follow the new rules, the tracking check, and the
 * "paid about" and "report by" dates.
 *
 * Days in March 2027 (no US holidays): Mon 1, Mon 8, Thu 11, Mon 15, Wed 17.
 */
const core = require('./capeswapPayoutAfterDeliveryCore');

const TZ = 'America/New_York';
const at = iso => new Date(iso);
const step = (transition, iso) => ({ transition, createdAt: at(iso) });
const PAID = step('transition/confirm-payment', '2027-03-01T14:00:00Z');
const SHIPPED = step('transition/mark-delivered', '2027-03-01T15:00:00Z');
const DELIVERED = step('transition/operator-mark-carrier-delivered', '2027-03-04T15:00:00Z');
const USPS = { capeswapTracking: { carrier: 'usps', number: '9400100000000000000000' } };
const OTHER = { capeswapTracking: { carrier: 'other', number: 'ABC12345678' } };

describe('fromVersionOf', () => {
  it('reads a whole number above 0', () => {
    expect(core.fromVersionOf('3')).toBe(3);
    expect(core.fromVersionOf(' 12 ')).toBe(12);
  });
  it('answers null for anything else', () => {
    ['', ' ', '0', '-1', '2.5', 'three', null, undefined].forEach(raw =>
      expect(core.fromVersionOf(raw)).toBeNull()
    );
  });
});

describe('isNewFlowOrder', () => {
  it('is true from the new process version on', () => {
    expect(core.isNewFlowOrder({ processName: 'default-purchase', processVersion: 3 }, 3)).toBe(
      true
    );
    expect(core.isNewFlowOrder({ processName: 'default-purchase', processVersion: 4 }, 3)).toBe(
      true
    );
  });
  it('is false for older versions, other processes, or while Build 5 is off', () => {
    expect(core.isNewFlowOrder({ processName: 'default-purchase', processVersion: 2 }, 3)).toBe(
      false
    );
    expect(core.isNewFlowOrder({ processName: 'default-booking', processVersion: 9 }, 3)).toBe(
      false
    );
    expect(core.isNewFlowOrder({ processName: 'default-purchase', processVersion: 3 }, null)).toBe(
      false
    );
  });
});

describe('checkTracking', () => {
  it('takes the number without spaces or dashes, in capitals', () => {
    expect(core.checkTracking({ carrier: 'ups', number: '1z 999-aa1 0123456784' })).toEqual({
      ok: true,
      carrier: 'ups',
      number: '1Z999AA10123456784',
    });
  });
  it('needs a carrier from the form and a number', () => {
    expect(core.checkTracking({ carrier: 'pigeon', number: '1Z999AA10123456784' })).toEqual({
      ok: false,
      reason: 'carrier',
    });
    expect(core.checkTracking({ carrier: 'usps', number: '  ' })).toEqual({
      ok: false,
      reason: 'number',
    });
    expect(core.checkTracking({ carrier: 'usps', number: 'call me' })).toEqual({
      ok: false,
      reason: 'number',
    });
  });
  it("takes Shippo's pretend numbers only with a test key", () => {
    expect(core.checkTracking({ carrier: 'usps', number: 'shippo_delivered' })).toEqual({
      ok: false,
      reason: 'number',
    });
    expect(
      core.checkTracking({ carrier: 'usps', number: 'SHIPPO_DELIVERED', allowTest: true })
    ).toEqual({ ok: true, carrier: 'shippo', number: 'SHIPPO_DELIVERED' });
  });
});

describe('trackingOf and isFollowable', () => {
  it('reads the saved tracking', () => {
    expect(core.trackingOf(USPS)).toEqual({
      carrier: 'usps',
      number: '9400100000000000000000',
      savedAt: null,
    });
    expect(core.trackingOf({})).toBeNull();
    expect(core.trackingOf({ capeswapTracking: { carrier: 'usps' } })).toBeNull();
  });
  it('follows USPS, UPS, FedEx, DHL Express and the test carrier, not "other"', () => {
    expect(core.isFollowable(core.trackingOf(USPS))).toBe(true);
    expect(core.shippoCarrierOf('dhl')).toBe('dhl_express');
    expect(core.isFollowable({ carrier: 'shippo', number: 'SHIPPO_DELIVERED' })).toBe(true);
    expect(core.isFollowable(core.trackingOf(OTHER))).toBe(false);
    expect(core.isFollowable(null)).toBe(false);
  });
});

describe('payoutAfterDeliveryOf', () => {
  const of = (lastTransition, transitions, metadata, nowIso) =>
    core.payoutAfterDeliveryOf({
      lastTransition,
      transitions,
      metadata,
      now: at(nowIso),
      timeZone: TZ,
    });

  // User friction Q7: the day the payout is sent; the bank day isn't promised
  it('not shipped: if shipped today, 5 business days in the mail, then 3 days', () => {
    expect(of('transition/confirm-payment', [PAID], {}, '2027-03-01T16:00:00Z')).toEqual({
      status: 'notShipped',
      sentAbout: '2027-03-11',
    });
  });

  it('on its way with tracking: counted from the usual delivery day, with the 14-day date', () => {
    expect(of('transition/mark-delivered', [PAID, SHIPPED], USPS, '2027-03-02T16:00:00Z')).toEqual({
      status: 'onItsWay',
      sentAbout: '2027-03-11',
      fallbackSentAbout: '2027-03-15',
    });
  });

  it('on its way and late: counted from today', () => {
    expect(of('transition/mark-delivered', [PAID, SHIPPED], USPS, '2027-03-12T16:00:00Z')).toEqual({
      status: 'onItsWay',
      sentAbout: '2027-03-15',
      fallbackSentAbout: '2027-03-15',
    });
  });

  it('on its way without tracking CapeSwap can follow: the 14-day timer', () => {
    expect(of('transition/mark-delivered', [PAID, SHIPPED], OTHER, '2027-03-02T16:00:00Z')).toEqual(
      { status: 'noTracking', sentAbout: '2027-03-15' }
    );
    expect(of('transition/mark-delivered', [PAID, SHIPPED], {}, '2027-03-02T16:00:00Z')).toEqual({
      status: 'noTracking',
      sentAbout: '2027-03-15',
    });
  });

  it('delivered: sent exactly 3 days later', () => {
    expect(
      of(
        'transition/operator-mark-carrier-delivered',
        [PAID, SHIPPED, DELIVERED],
        USPS,
        '2027-03-05T16:00:00Z'
      )
    ).toEqual({
      status: 'delivered',
      deliveredOn: '2027-03-04',
      sentOn: '2027-03-07',
    });
  });

  it('leaves the other steps to the payout date of today', () => {
    expect(
      of('transition/auto-mark-received-after-carrier-delivered', [], USPS, '2027-03-08T16:00:00Z')
    ).toBeNull();
    expect(of('transition/dispute-after-carrier-delivered', [], USPS, '2027-03-05T16:00:00Z')).toBe(
      null
    );
  });
});

describe('reportByOf', () => {
  const of = (lastTransition, metadata, nowIso, deliveryMethod = 'shipping') =>
    core.reportByOf({
      lastTransition,
      transitions: [PAID, SHIPPED, DELIVERED],
      metadata,
      deliveryMethod,
      now: Date.parse(nowIso),
    });
  const END = Date.parse('2027-03-07T15:00:00Z');

  it('on its way: waits for tracking, or falls back without it', () => {
    expect(of('transition/mark-delivered', USPS, '2027-03-02T16:00:00Z')).toEqual({
      status: 'onItsWay',
    });
    expect(of('transition/mark-delivered', OTHER, '2027-03-02T16:00:00Z')).toEqual({
      status: 'noTracking',
    });
  });

  it('delivered: open for exactly 3 days, then ended', () => {
    expect(of('transition/operator-mark-carrier-delivered', USPS, '2027-03-05T15:00:00Z')).toEqual({
      status: 'open',
      deliveredAt: Date.parse('2027-03-04T15:00:00Z'),
      endsAt: END,
      msLeft: 2 * 24 * 60 * 60 * 1000,
    });
    expect(
      of('transition/operator-mark-carrier-delivered', USPS, '2027-03-07T15:00:00Z').status
    ).toBe('ended');
  });

  it('shows nothing for pickup orders or other steps', () => {
    expect(of('transition/mark-delivered', USPS, '2027-03-02T16:00:00Z', 'pickup')).toEqual({
      status: 'none',
    });
    expect(of('transition/mark-received', USPS, '2027-03-02T16:00:00Z')).toEqual({
      status: 'none',
    });
  });
});
