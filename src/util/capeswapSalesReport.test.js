import { csvCell, saleRowsOf, saleYearsOf, salesCsv } from './capeswapSalesReport';

const money = amount => ({ amount, currency: 'USD' });
const line = (code, amount, includeFor = ['customer', 'provider']) => ({
  code,
  lineTotal: money(amount),
  includeFor,
  reversal: false,
});

const sale = (id, createdAt, steps, lines, payout) => ({
  id: { uuid: id },
  attributes: {
    createdAt: new Date(createdAt),
    transitions: steps.map(transition => ({ transition })),
    lineItems: lines,
    payoutTotal: money(payout),
  },
  relationships: { listing: { data: { id: { uuid: `listing-${id}` } } } },
});

const COMPLETED = [
  'transition/confirm-payment',
  'transition/mark-delivered',
  'transition/complete',
];

describe('yearly sales report (fix #35)', () => {
  const txs = [
    sale(
      'a',
      '2026-03-02T15:00:00',
      COMPLETED,
      [
        line('line-item/item', 10500),
        line('line-item/shipping-fee', 800),
        line('line-item/protector', 400),
        line('line-item/provider-commission', -1050, ['provider']),
        line('line-item/grand-opening-discount', -500, ['customer']),
      ],
      10650
    ),
    // Refunded: left out
    sale('b', '2026-04-01T10:00:00', ['transition/confirm-payment', 'transition/cancel'], [], 0),
    // Not completed yet: left out
    sale('c', '2026-05-01T10:00:00', ['transition/confirm-payment'], [], 0),
    // Last year: left out
    sale('d', '2025-12-30T10:00:00', COMPLETED, [line('line-item/item', 2000)], 1800),
  ];

  // Fix round 3: only years that have a completed sale are offered
  it('lists the years that have a completed sale, newest first', () => {
    expect(saleYearsOf(txs)).toEqual([2026, 2025]);
    // A refunded or unfinished order makes no year
    expect(saleYearsOf([txs[1], txs[2]])).toEqual([]);
    expect(saleYearsOf([])).toEqual([]);
    expect(saleYearsOf(null)).toEqual([]);
  });

  it('lists completed sales of the year with the seller side of each order', () => {
    const rows = saleRowsOf(txs, { 'listing-a': 'Storm figure' }, 2026);
    expect(rows).toEqual([
      {
        date: '2026-03-02',
        item: 'Storm figure',
        saleCents: 10900,
        shippingCents: 800,
        feeCents: 1050,
        payoutCents: 10650,
        currency: 'USD',
      },
    ]);
  });

  it('writes a CSV a spreadsheet can add up, with a total line', () => {
    const rows = saleRowsOf(txs, { 'listing-a': 'Storm, "mint" figure' }, 2026);
    const csv = salesCsv(rows, {
      headers: ['Order date', 'Item', 'Sale price', 'Shipping', 'CapeSwap fee', 'Paid out', 'Cur'],
      total: 'Total',
      noTitle: 'Listing removed',
    });
    expect(csv.split('\r\n')).toEqual([
      '﻿Order date,Item,Sale price,Shipping,CapeSwap fee,Paid out,Cur',
      '2026-03-02,"Storm, ""mint"" figure",109.00,8.00,10.50,106.50,USD',
      'Total,,109.00,8.00,10.50,106.50,USD',
      '',
    ]);
  });

  it('never lets a title run as a formula', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell('-5 off')).toBe("'-5 off");
    expect(csvCell(null)).toBe('');
  });
});
