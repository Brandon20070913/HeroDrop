import {
  productAvailability,
  productCondition,
  productSchema,
  productShipping,
  schemaCondition,
} from './capeswapSeoCore';
import { countriesOf, shipsToOf, storedShipsToOf } from './capeswapShipsToCore';

describe('Google search snippets (22 features, 27): the product data of a listing', () => {
  const full = {
    name: 'Amazing Spider-Man 300',
    description: 'First full appearance of Venom.',
    images: ['https://img.example/1.jpg', 'https://img.example/2.jpg'],
    url: 'https://capeswap.com/l/amazing-spider-man-300/abc',
    price: '500.00',
    currency: 'USD',
    availability: 'InStock',
    condition: 'https://schema.org/UsedCondition',
    shipping: { rate: '8.00', currency: 'USD', countries: ['US', 'CA'], handlingDays: 3 },
  };

  it('holds the name, photos, description and an offer with everything Google reads', () => {
    expect(productSchema(full)).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: 'Amazing Spider-Man 300',
      description: 'First full appearance of Venom.',
      image: ['https://img.example/1.jpg', 'https://img.example/2.jpg'],
      offers: {
        '@type': 'Offer',
        url: 'https://capeswap.com/l/amazing-spider-man-300/abc',
        price: '500.00',
        priceCurrency: 'USD',
        availability: 'https://schema.org/InStock',
        itemCondition: 'https://schema.org/UsedCondition',
        shippingDetails: {
          '@type': 'OfferShippingDetails',
          shippingRate: { '@type': 'MonetaryAmount', value: '8.00', currency: 'USD' },
          shippingDestination: [
            { '@type': 'DefinedRegion', addressCountry: 'US' },
            { '@type': 'DefinedRegion', addressCountry: 'CA' },
          ],
          deliveryTime: {
            '@type': 'ShippingDeliveryTime',
            handlingTime: {
              '@type': 'QuantitativeValue',
              minValue: 0,
              maxValue: 3,
              unitCode: 'DAY',
            },
          },
        },
      },
    });
  });

  it('leaves out what the listing does not say, and never guesses', () => {
    expect(
      productSchema({ name: 'A statue', url: 'https://capeswap.com/l/a/b', availability: null })
    ).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: 'A statue',
      offers: { '@type': 'Offer', url: 'https://capeswap.com/l/a/b' },
    });
  });

  it('says sold out for an item with none left and for a closed listing', () => {
    expect(productAvailability({ state: 'published', stock: 1 })).toBe('InStock');
    expect(productAvailability({ state: 'published', stock: 0 })).toBe('SoldOut');
    expect(productAvailability({ state: 'closed', stock: 1 })).toBe('SoldOut');
    expect(productAvailability({ state: 'published', stock: null })).toBeNull();
    expect(productSchema({ ...full, availability: 'SoldOut' }).offers.availability).toBe(
      'https://schema.org/SoldOut'
    );
  });

  it('maps every condition to new or used', () => {
    expect(productCondition({ condition: 'new-sealed' })).toBe('https://schema.org/NewCondition');
    expect(productCondition({ condition: 'like-new' })).toBe('https://schema.org/UsedCondition');
    expect(productCondition({ condition: 'good' })).toBe('https://schema.org/UsedCondition');
    expect(productCondition({ condition: 'graded' })).toBe('https://schema.org/UsedCondition');
    expect(productCondition({ condition: 'something-else' })).toBeNull();
    expect(productCondition({})).toBeNull();
    // The older reader still leaves graded items out
    expect(schemaCondition({ condition: 'graded' })).toBeNull();
  });

  it('adds shipping only when the fee is one fixed amount', () => {
    expect(productShipping(null)).toBeNull();
    expect(productShipping({ currency: 'USD' })).toBeNull();
    expect(productSchema({ ...full, shipping: null }).offers.shippingDetails).toBeUndefined();
    // Free shipping is a fixed fee too
    expect(productShipping({ rate: '0.00', currency: 'USD', countries: ['US'] })).toEqual({
      '@type': 'OfferShippingDetails',
      shippingRate: { '@type': 'MonetaryAmount', value: '0.00', currency: 'USD' },
      shippingDestination: [{ '@type': 'DefinedRegion', addressCountry: 'US' }],
    });
  });
});

describe('Ships to (22 features, 12): where a listing ships', () => {
  it('reads the stored choice, and falls back to United States only', () => {
    expect(storedShipsToOf({ shipsTo: 'us-canada' })).toBe('us-canada');
    expect(storedShipsToOf({ shipsTo: 'worldwide' })).toBe('worldwide');
    expect(storedShipsToOf({ shipsTo: 'mars' })).toBe('us-only');
    expect(storedShipsToOf({})).toBe('us-only');
    expect(storedShipsToOf(null)).toBe('us-only');
    // US-only launch rule: a choice no longer offered ships within the United States only
    expect(shipsToOf({ shipsTo: 'us-canada' })).toBe('us-only');
    expect(shipsToOf({ shipsTo: 'worldwide' })).toBe('us-only');
  });

  it('counts an older "ships internationally: yes" as worldwide until the seller picks', () => {
    expect(storedShipsToOf({ shipsInternationally: 'yes' })).toBe('worldwide');
    expect(storedShipsToOf({ shipsInternationally: 'no' })).toBe('us-only');
    expect(storedShipsToOf({ shipsInternationally: 'yes', shipsTo: 'us-only' })).toBe('us-only');
  });

  it('names the countries of each choice', () => {
    expect(countriesOf('us-only')).toEqual(['US']);
    expect(countriesOf('us-canada')).toEqual(['US', 'CA']);
    expect(countriesOf('worldwide')).toBeNull();
  });
});
