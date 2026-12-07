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
