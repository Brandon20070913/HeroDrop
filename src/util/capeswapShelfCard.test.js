import { types as sdkTypes } from './sdkLoader';
import { orderIdsFromSearch, searchForOrders, shelfCardOf } from './capeswapShelfCard';

const { UUID } = sdkTypes;
const A = '00000000-0000-4000-8000-0000000000f1';
const B = '00000000-0000-4000-8000-0000000000f2';

const order = (lastTransition, listingAttributes = {}) => ({
  id: new UUID(A),
  type: 'transaction',
  attributes: { lastTransition },
  listing: {
    id: new UUID('00000000-0000-4000-8000-0000000000e1'),
    type: 'listing',
    attributes: {
      title: 'Batman premium format',
      publicData: { line: 'Arkham', releaseYear: 2019, editionNumber: 123, editionSize: 1000 },
      ...listingAttributes,
    },
  },
});

describe('Shelf Card (19)', () => {
  it('a card for a delivered order: name, line, year and edition', () => {
    expect(shelfCardOf(order('transition/mark-delivered'))).toEqual({
      id: A,
      name: 'Batman premium format',
      line: 'Arkham',
      year: 2019,
      edition: { number: 123, size: 1000 },
      editionText: '',
    });
    expect(shelfCardOf(order('transition/auto-complete'))).not.toBe(null);
  });

  it('none before delivery or for a deleted listing', () => {
    expect(shelfCardOf(order('transition/confirm-payment'))).toBe(null);
    expect(shelfCardOf(order('transition/mark-delivered', { deleted: true }))).toBe(null);
  });

  it('reads at most 10 order IDs from the address', () => {
    expect(orderIdsFromSearch(`?orders=${A},not-an-id,${B.toUpperCase()},${A}`)).toEqual([A, B]);
    const many = Array.from({ length: 12 }, (_, i) => `${A.slice(0, -2)}${10 + i}`);
    expect(orderIdsFromSearch(`?orders=${many.join(',')}`)).toHaveLength(10);
    expect(searchForOrders([A, B])).toBe(`?orders=${A},${B}`);
    expect(searchForOrders([])).toBe('');
  });
});
