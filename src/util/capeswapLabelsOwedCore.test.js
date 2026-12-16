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
