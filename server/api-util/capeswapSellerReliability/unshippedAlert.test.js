/**
 * CapeSwap seller reliability, Build 6: the owner's daily list of paid orders not shipped.
 */
const { lookOnce, findUnshipped } = require('./unshippedAlert');

const ON = {
  RELIABILITY_UNSHIPPED_ALERT_ENABLED: 'true',
  CAPESWAP_OWNER_EMAIL: 'owner@example.com',
};
// Tue Dec 22, 2026, 10:00 in New York
const NOW = Date.parse('2026-12-22T15:00:00Z');

const order = (id, paidAt, more = {}) => ({
  id: { uuid: id },
  attributes: {
    lastTransition: 'transition/confirm-payment',
    transitions: [{ transition: 'transition/confirm-payment', createdAt: paidAt }],
    protectedData: { deliveryMethod: 'shipping' },
    metadata: {},
    ...more,
  },
  relationships: {
    customer: { data: { id: { uuid: `b-${id}` } } },
    provider: { data: { id: { uuid: `s-${id}` } } },
  },
});
const user = (id, displayName) => ({
  id: { uuid: id },
  type: 'user',
  attributes: { profile: { displayName } },
});

const fakeClient = orders => ({
  get: jest.fn(async (path, query) => {
    expect(path).toBe('transactions/query');
    // Paid and not shipped yet: a normal order, an accepted offer that was paid (Build 6), by
    // hand or automatically (Build 6B), or an order paid with Klarna (CHECKOUT_KLARNA), finished
    // by the buyer or by CapeSwap's server
    expect(query.lastTransitions).toBe(
      [
        'transition/confirm-payment',
        'transition/confirm-offer-payment',
        'transition/autopay-offer',
        'transition/confirm-klarna-payment',
        'transition/operator-confirm-klarna-payment',
      ].join(',')
    );
    return {
      data: orders,
      included: [
        user('b-aaaaaaaa-1', 'Sam P'),
        user('s-aaaaaaaa-1', 'Alex K'),
        user('b-bbbbbbbb-2', 'Robin T'),
        user('s-bbbbbbbb-2', 'Jo M'),
      ],
      meta: { totalPages: 1 },
    };
  }),
  post: jest.fn(),
});
const fakeSender = () => {
  const sent = [];
  return { sent, send: jest.fn(async email => (sent.push(email), { ok: true })) };
};

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  console.log.mockRestore(); // eslint-disable-line no-console
});

describe('Seller reliability, Build 6: daily unshipped alert', () => {
  // Paid Tue Dec 15 at 9 PM New York (Wed Dec 16 in UTC): 7 New York days on Dec 22
  const seven = order('aaaaaaaa-1', '2026-12-16T02:00:00Z');
  // Paid Wed Dec 16 New York: 6 days
  const six = order('cccccccc-3', '2026-12-16T15:00:00Z');
  // Paid Dec 10, local pickup: 12 days
  const pickup = order('bbbbbbbb-2', '2026-12-10T15:00:00Z', {
    protectedData: { deliveryMethod: 'pickup' },
  });

  it('finds paid orders waiting 7 calendar days or more, longest first', async () => {
    const found = await findUnshipped({ client: fakeClient([seven, six, pickup]), now: NOW });
    expect(found.map(o => [o.id, o.days, o.buyer, o.seller, o.pickup])).toEqual([
      ['bbbbbbbb-2', 12, 'Robin T', 'Jo M', true],
      ['aaaaaaaa-1', 7, 'Sam P', 'Alex K', false],
    ]);
  });

  it('emails the owner once a day: order, buyer, seller, days waiting', async () => {
    const sender = fakeSender();
    const sentDays = new Set();
    const client = fakeClient([seven, six, pickup]);
    const first = await lookOnce({ client, now: NOW, env: ON, sender, sentDays });
    expect(first).toEqual({ orders: 2, sent: true });
    const email = sender.sent[0];
    expect(email.to).toBe('owner@example.com');
    expect(email.subject).toBe('2 paid orders not shipped after 7 days');
    expect(email.idempotencyKey).toBe('unshipped-alert-2026-12-22');
    expect(email.text).toContain(
      '- Order BBBBBBBB: 12 days waiting (local pickup). Buyer Robin T, seller Jo M.'
    );
    expect(email.text).toContain(
      '- Order AAAAAAAA: 7 days waiting. Buyer Sam P, seller Alex K. Ship-by date Fri, Dec 18.'
    );
    expect(email.text).toContain('Nothing was cancelled or refunded.');

    // An hour later, the same day: nothing more
    const again = await lookOnce({ client, now: NOW + 3600 * 1000, env: ON, sender, sentDays });
    expect(again).toEqual({ skipped: 'sent-today' });
    expect(sender.sent).toHaveLength(1);
    // Only reads
    expect(client.post).not.toHaveBeenCalled();
  });

  it('sends nothing when no order waits that long, while off, or without an address', async () => {
    const sender = fakeSender();
    expect(
      await lookOnce({ client: fakeClient([six]), now: NOW, env: ON, sender, sentDays: new Set() })
    ).toEqual({ orders: 0, sent: false });
    expect(
      await lookOnce({
        client: fakeClient([seven]),
        now: NOW,
        env: {},
        sender,
        sentDays: new Set(),
      })
    ).toEqual({ skipped: 'off' });
    expect(
      await lookOnce({
        client: fakeClient([seven]),
        now: NOW,
        env: { RELIABILITY_UNSHIPPED_ALERT_ENABLED: 'true' },
        sender,
        sentDays: new Set(),
      })
    ).toEqual({ skipped: 'no-owner-email' });
    expect(sender.sent).toHaveLength(0);
  });
});
