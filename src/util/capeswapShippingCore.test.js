import settings from '../config/configCapeSwapShipping';
import { estimateShipping, needsSignatureAndInsurance, boxById } from './capeswapShippingCore';

describe('the shipping rate table', () => {
  it('prices a box by weight, rounded up to a whole dollar', () => {
    expect(
      estimateShipping(settings, { box: 'mailer', weightPounds: 0.5, itemPriceUSD: 20 })
    ).toMatchObject({
      cents: 600,
      signatureAndInsurance: false,
    });
    expect(
      estimateShipping(settings, { box: 'large', weightPounds: 4.2, itemPriceUSD: 120 }).cents
    ).toBe(3200); // $22 + 4 more pounds at $2.50
  });

  it('adds signature and insurance over $500, and only then', () => {
    expect(needsSignatureAndInsurance(settings, 500)).toBe(false);
    expect(needsSignatureAndInsurance(settings, 500.01)).toBe(true);
    expect(
      estimateShipping(settings, { box: 'small', weightPounds: 1, itemPriceUSD: 800 })
    ).toMatchObject({
      cents: 2100,
      signatureAndInsurance: true,
    });
  });

  it('refuses boxes and weights it has no price for', () => {
    expect(boxById(settings, 'crate')).toBe(null);
    expect(estimateShipping(settings, { box: 'crate', weightPounds: 1 })).toBe(null);
    expect(estimateShipping(settings, { box: 'small', weightPounds: 0 })).toBe(null);
    expect(estimateShipping(settings, { box: 'small', weightPounds: 900 })).toBe(null);
  });
});

describe('the flat boxes for LEGO sets and boxed figures', () => {
  it('are flat, have a price, and sit next to the boxes they are priced like', () => {
    const sides = id =>
      boxById(settings, id)
        .inches.split('x')
        .map(Number);
    expect(sides('flatFigure')).toEqual([14, 10, 4]);
    expect(sides('flatLego')).toEqual([20, 16, 6]);
    expect(
      estimateShipping(settings, { box: 'flatFigure', weightPounds: 1, itemPriceUSD: 40 }).cents
    ).toBe(estimateShipping(settings, { box: 'medium', weightPounds: 1, itemPriceUSD: 40 }).cents);
    expect(
      estimateShipping(settings, { box: 'flatLego', weightPounds: 3, itemPriceUSD: 40 }).cents
    ).toBe(estimateShipping(settings, { box: 'large', weightPounds: 3, itemPriceUSD: 40 }).cents);
    // The AI can pick them: every box has a price
    settings.boxes.forEach(b => expect(settings.rates[b.id]).toBeTruthy());
  });
});

describe("the seller's own box size in the rate table", () => {
  const { smallestBoxFitting } = require('./capeswapShippingCore');

  it('is priced as the smallest box it fits in, any way round', () => {
    expect(smallestBoxFitting(settings, [11, 8, 1])).toBe('mailer');
    expect(smallestBoxFitting(settings, [4, 13, 9])).toBe('flatFigure');
    expect(smallestBoxFitting(settings, [19, 15, 5])).toBe('flatLego');
    expect(smallestBoxFitting(settings, [12, 10, 8])).toBe('medium');
    expect(smallestBoxFitting(settings, [30, 20, 20])).toBe(null);
    expect(smallestBoxFitting(settings, [10, 0, 5])).toBe(null);
  });
});
