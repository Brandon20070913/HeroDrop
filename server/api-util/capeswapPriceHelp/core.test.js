const { salePriceCentsOf, summarizeSales } = require('./core');

const steps = last => [
  { transition: 'transition/request-payment' },
  { transition: 'transition/confirm-payment' },
  { transition: 'transition/mark-delivered' },
  { transition: 'transition/mark-received' },
  { transition: last },
];

const tx = (lines, last = 'transition/auto-complete') => ({
  attributes: { lastTransition: last, transitions: steps(last), lineItems: lines },
});

const line = (code, cents, extra = {}) => ({
  code,
  unitPrice: { amount: cents, currency: 'USD' },
  lineTotal: { amount: cents, currency: 'USD' },
  ...extra,
});

describe('price help: CapeSwap sales of an item (fix #37)', () => {
  it('reads the item price of a completed sale, without shipping', () => {
    expect(
      salePriceCentsOf(tx([line('line-item/item', 4500), line('line-item/shipping-fee', 800)]))
    ).toBe(4500);
  });

  it('an accepted offer is the sale price', () => {
    expect(
      salePriceCentsOf(tx([line('line-item/item', 5000), line('line-item/offer', 4200)]))
    ).toBe(4200);
  });

  it('two of the same item: the price for one', () => {
    expect(
      salePriceCentsOf(
        tx([line('line-item/item', 3000, { quantity: 2, lineTotal: { amount: 6000 } })])
      )
    ).toBe(3000);
  });

  it('orders that were not completed sales give nothing', () => {
    const cancelled = {
      attributes: {
        lastTransition: 'transition/cancel',
        transitions: [{ transition: 'transition/cancel' }],
        lineItems: [line('line-item/item', 4500)],
      },
    };
    expect(salePriceCentsOf(cancelled)).toBeNull();
  });

  it('prices only from 3 sales: count, lowest, highest and the middle one', () => {
    expect(summarizeSales([4000, 5000])).toEqual({ count: 2 });
    expect(summarizeSales([5500, 4000, 4800])).toEqual({
      count: 3,
      lowCents: 4000,
      highCents: 5500,
      middleCents: 4800,
    });
    expect(summarizeSales([4000, 5000, 6000, 9000]).middleCents).toBe(5500);
  });
});
