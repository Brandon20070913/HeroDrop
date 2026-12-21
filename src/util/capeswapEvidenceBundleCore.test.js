/**
 * CapeSwap anti-swap round 2, gap 4: the plain text for a Stripe dispute answer.
 */
const { stepName, stripeSummaryOf } = require('./capeswapEvidenceBundleCore');

const BANNED = /authentic|verified|official|licensed|guaranteed real/i;

describe('text for Stripe', () => {
  const bundle = {
    order: {
      id: 'tx-1',
      title: 'Loose figure',
      payinTotal: { amount: 25000, currency: 'USD' },
      createdAt: '2026-12-20T10:00:00.000Z',
      signatureRule: false,
    },
    timeline: [
      { transition: 'transition/confirm-payment', at: '2026-12-20T10:00:00.000Z' },
      { transition: 'transition/mark-delivered', at: '2026-12-21T10:00:00.000Z' },
      { transition: 'transition/dispute', at: '2026-12-24T10:00:00.000Z' },
    ],
    shipping: {
      address: { line1: '1 Main St', city: 'Austin', state: 'TX', postalCode: '78701' },
      sellerTracking: { carrier: 'USPS', number: '9400' },
    },
    evidence: {
      boxPhotos: { slots: [] },
      packingPhotos: {
        tag: 'TT-1',
        slots: [
          {
            slot: 'front',
            saved: true,
            at: '2026-12-21T09:00:00.000Z',
            record: { original: { sha256: 'a'.repeat(64) }, received: { sha256: 'b'.repeat(64) } },
          },
          { slot: 'back', saved: false },
        ],
      },
      returnTracking: { carrier: 'UPS', number: '1Z', deliveredAt: '2026-12-28T10:00:00.000Z' },
      returnCheck: { matches: false, note: 'different figure', at: '2026-12-29T10:00:00.000Z' },
    },
    claimText: { reason: 'arm missing', reasonType: 'missing-parts', videoUrl: null },
  };

  it('lists the order, the photos with fingerprints, shipping, the claim and the return', () => {
    const text = stripeSummaryOf(bundle);
    expect(text).toContain('CapeSwap order tx-1');
    expect(text).toContain('Paid by buyer: $250.00 USD');
    expect(text).toContain('2026-12-21 10:00 UTC: Seller marked shipped');
    expect(text).toContain(
      `Packing photo, front, 2026-12-21 09:00 UTC (original file SHA-256 ${'a'.repeat(64)}`
    );
    expect(text).not.toContain('Packing photo, back');
    expect(text).toContain('Numbered tamper tag on the item: TT-1');
    expect(text).toContain('Tracking: USPS 9400');
    expect(text).toContain('The buyer gave no unboxing video link');
    expect(text).toContain('the returned item does not match what was shipped');
    expect(text).toContain('Return delivered to the seller: 2026-12-28 10:00 UTC');
    expect(text).not.toMatch(BANNED);
  });

  it('is empty without an order', () => {
    expect(stripeSummaryOf(null)).toBe('');
  });

  it('names steps it does not know from their code', () => {
    expect(stepName('transition/operator-approve-return')).toBe('Operator approve return');
  });
});
