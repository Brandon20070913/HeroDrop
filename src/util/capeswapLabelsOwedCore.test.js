const owedCore = require('./capeswapLabelsOwedCore');

const { LABELS_LINE_CODE, owedOf, labelOwedOn, takenOn } = owedCore;

const label = (costCents, boughtAt) => ({
  capeswapLabel: {
    labelId: `lbl_${boughtAt}`,
    carrier: 'usps',
    service: 'Ground Advantage',
    trackingNumber: '9400100000000000000000',
    costCents,
    boughtAt,
  },
});

const line = (amount, reversal = false) => ({
  code: LABELS_LINE_CODE,
  lineTotal: { amount, currency: 'USD' },
  includeFor: ['provider'],
  reversal,
});

const sale = (id, { metadata = {}, lineItems = [] } = {}) => ({
  id,
  attributes: {
    metadata,
    lineItems: [
      { code: 'line-item/item', lineTotal: { amount: 5000, currency: 'USD' } },
      ...lineItems,
    ],
  },
});

describe('what a seller owes for CapeSwap labels', () => {
  it('is nothing without labels', () => {
    expect(owedOf([sale('a'), sale('b')])).toEqual({
      owedCents: 0,
      creditCents: 0,
      chargedCents: 0,
      takenCents: 0,
      labels: [],
    });
  });

  it('counts every label bought, also on an order that was later cancelled', () => {
    const owed = owedOf([
      sale('a', { metadata: label(969, '2026-12-16T08:00:00.000Z') }),
      sale('b', { metadata: label(1210, '2026-12-17T08:00:00.000Z') }),
    ]);
    expect(owed.owedCents).toBe(2179);
    expect(owed.labels).toEqual([
      { txId: 'a', chargeCents: 969, remainingCents: 969 },
      { txId: 'b', chargeCents: 1210, remainingCents: 1210 },
    ]);
  });

  it('takes off what label lines on later sales took, oldest label first', () => {
    const owed = owedOf([
      sale('b', { metadata: label(1210, '2026-12-17T08:00:00.000Z') }),
      sale('a', { metadata: label(969, '2026-12-16T08:00:00.000Z') }),
      sale('c', { lineItems: [line(-1000)] }),
    ]);
    expect(owed.owedCents).toBe(1179);
    expect(owed.takenCents).toBe(1000);
    expect(labelOwedOn(owed, 'a')).toEqual({ txId: 'a', chargeCents: 969, remainingCents: 0 });
    expect(labelOwedOn(owed, 'b')).toEqual({ txId: 'b', chargeCents: 1210, remainingCents: 1179 });
  });

  it('owes a label again when the sale that paid for it was refunded', () => {
    const refunded = sale('c', { lineItems: [line(-969), line(969, true)] });
    expect(takenOn(refunded)).toBe(0);
    const owed = owedOf([
      sale('a', { metadata: label(969, '2026-12-16T08:00:00.000Z') }),
      refunded,
    ]);
    expect(owed.owedCents).toBe(969);
  });

  it('never owes less than nothing', () => {
    const owed = owedOf([
      sale('a', { metadata: label(969, '2026-12-16T08:00:00.000Z') }),
      sale('c', { lineItems: [line(-2000)] }),
    ]);
    expect(owed.owedCents).toBe(0);
    expect(labelOwedOn(owed, 'a').remainingCents).toBe(0);
  });

  it('skips a label with no cost and reads ids in both shapes', () => {
    const owed = owedOf([
      sale({ uuid: 'a' }, { metadata: label(null, '2026-12-16T08:00:00.000Z') }),
      sale({ uuid: 'b' }, { metadata: label(500, '2026-12-16T09:00:00.000Z') }),
    ]);
    expect(owed.owedCents).toBe(500);
    expect(labelOwedOn(owed, { uuid: 'b' })).toMatchObject({ remainingCents: 500 });
    expect(labelOwedOn(owed, 'a')).toBeNull();
  });
});

describe('a cancelled label (Build 2)', () => {
  const labelsCore = require('./capeswapLabelsCore');
  const cancelled = (status, cost = 969) => ({
    ...label(cost, '2026-12-16T08:00:00.000Z'),
    capeswapLabelRefund: { refundId: 'refund_12345678', status, by: 'seller' },
  });

  it('is not owed while the carrier checks it, nor once refunded', () => {
    expect(owedOf([sale('a', { metadata: cancelled('QUEUED') })]).owedCents).toBe(0);
    expect(owedOf([sale('a', { metadata: cancelled('PENDING') })]).owedCents).toBe(0);
    expect(owedOf([sale('a', { metadata: cancelled('SUCCESS') })]).owedCents).toBe(0);
  });

  it('is owed again when the refund is turned down (the label was used)', () => {
    expect(owedOf([sale('a', { metadata: cancelled('ERROR') })]).owedCents).toBe(969);
  });

  it('turns what a sale already took for it into credit toward later labels', () => {
    const owed = owedOf([
      sale('a', { metadata: cancelled('SUCCESS') }),
      sale('b', { lineItems: [line(-969)] }),
    ]);
    expect(owed).toMatchObject({ owedCents: 0, creditCents: 969 });
    const withNext = owedOf([
      sale('a', { metadata: cancelled('SUCCESS') }),
      sale('b', { lineItems: [line(-969)] }),
      sale('c', { metadata: label(1210, '2026-12-18T08:00:00.000Z') }),
    ]);
    expect(withNext).toMatchObject({ owedCents: 241, creditCents: 0 });
  });

  it('is not mailed: the ship form and tracking leave it out, unless it was used', () => {
    expect(labelsCore.usableLabelOf(cancelled('QUEUED'))).toBeNull();
    expect(labelsCore.usableLabelOf(cancelled('SUCCESS'))).toBeNull();
    expect(labelsCore.usableLabelOf(cancelled('ERROR'))).toMatchObject({
      labelId: expect.any(String),
    });
    expect(labelsCore.usableLabelOf(label(969, '2026-12-16T08:00:00.000Z'))).toMatchObject({
      costCents: 969,
    });
    expect(labelsCore.refundOf({ capeswapLabelRefund: { status: 'MAYBE' } })).toBeNull();
  });
});

describe("the carrier's extra charges (Build 5)", () => {
  const labelsCore = require('./capeswapLabelsCore');
  const extra = (cents, id = 'abc123def456') => ({
    id,
    cents,
    note: 'n',
    at: '2026-12-16T10:00:00.000Z',
  });

  it('are owed with the label, and also when the label was cancelled', () => {
    const metadata = {
      ...label(969, '2026-12-16T08:00:00.000Z'),
      capeswapLabelExtraCharges: [extra(410)],
    };
    expect(owedOf([sale('a', { metadata })]).owedCents).toBe(1379);
    const cancelled = {
      ...metadata,
      capeswapLabelRefund: { refundId: 'refund_12345678', status: 'SUCCESS', by: 'seller' },
    };
    expect(owedOf([sale('a', { metadata: cancelled })]).owedCents).toBe(410);
  });

  it('leave out wrong entries', () => {
    expect(
      labelsCore
        .extraChargesOf({
          capeswapLabelExtraCharges: [
            extra(410),
            extra(0, 'zero00'),
            extra(100001, 'toobig'),
            extra(5.5, 'halfcent'),
            { ...extra(200), id: 'BAD ID' },
            null,
          ],
        })
        .map(e => e.cents)
    ).toEqual([410]);
    expect(labelsCore.extraChargesOf({ capeswapLabelExtraCharges: 'x' })).toEqual([]);
  });
});
