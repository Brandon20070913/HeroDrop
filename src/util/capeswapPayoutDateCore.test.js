import { payoutDateOf } from './capeswapPayoutDateCore';

const settings = { autoReceivedDays: 14, bankBusinessDaysUpTo: 10 };
const NOW = new Date('2026-12-09T18:00:00Z');
const steps = (...names) =>
  names.map(([transition, createdAt]) => ({ transition, createdAt: new Date(createdAt) }));

const of = (lastTransition, transitions = []) =>
  payoutDateOf({ lastTransition, transitions, now: NOW, timeZone: 'America/New_York', settings });

describe('payoutDateOf (fix #29)', () => {
  it('before shipping: shipped today, the payout is sent 14 days later', () => {
    // Dec 9 + 14 = Dec 23. User friction Q7: the bank day isn't promised
    expect(of('transition/confirm-payment')).toEqual({
      status: 'notShipped',
      sentAbout: '2026-12-23',
    });
  });

  it('shipped: counts from the day it was marked shipped', () => {
    const transitions = steps(
      ['transition/confirm-payment', '2026-12-01T15:00:00Z'],
      ['transition/mark-delivered', '2026-12-02T15:00:00Z']
    );
    // Dec 2 + 14 = Dec 16
    expect(of('transition/mark-delivered', transitions)).toEqual({
      status: 'shipped',
      sentAbout: '2026-12-16',
    });
  });

  it('received: the payout was sent that day, also after reviews', () => {
    const transitions = steps(
      ['transition/confirm-payment', '2026-12-01T15:00:00Z'],
      ['transition/mark-delivered', '2026-12-02T15:00:00Z'],
      ['transition/mark-received', '2026-12-04T15:00:00Z'],
      ['transition/auto-complete', '2026-12-04T15:00:01Z'],
      ['transition/review-1-by-customer', '2026-12-05T15:00:00Z']
    );
    expect(of('transition/review-1-by-customer', transitions)).toEqual({
      status: 'sent',
      sentOn: '2026-12-04',
    });
  });

  it('uses the seller time zone for the day', () => {
    const transitions = steps(['transition/mark-delivered', '2026-12-03T03:00:00Z']);
    // 03:00 UTC on Dec 3 is still Dec 2 in New York
    expect(of('transition/mark-delivered', transitions).sentAbout).toBe('2026-12-16');
  });

  it('a claim has no date; canceled and unpaid orders show nothing', () => {
    expect(of('transition/dispute')).toEqual({ status: 'claim' });
    expect(of('transition/cancel').status).toBe('none');
    expect(of('transition/request-payment').status).toBe('none');
    expect(of('transition/expire-payment').status).toBe('none');
  });
});
