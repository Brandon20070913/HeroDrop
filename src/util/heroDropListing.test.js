import {
  formatSellerName,
  getListingFieldLabel,
  getListingMetaLabels,
  getPlaceholderTintIndex,
  isNewListing,
} from './heroDropListing';

// The same shape as config.listing.listingFields
const listingFields = [
  {
    key: 'universe',
    schemaType: 'enum',
    enumOptions: [
      { option: 'marvel', label: 'Marvel' },
      { option: 'star-wars', label: 'Star Wars' },
    ],
  },
  {
    key: 'condition',
    schemaType: 'enum',
    enumOptions: [
      { option: 'new-sealed', label: 'New, sealed' },
      { option: 'graded', label: 'Graded' },
    ],
  },
  {
    key: 'grade',
    schemaType: 'enum',
    enumOptions: [{ option: 'grade-9-5-to-9-9', label: 'Graded 9.5 to 9.9' }],
  },
];

describe('heroDropListing', () => {
  describe('getListingFieldLabel', () => {
    it('gives the Console label of the option the seller picked', () => {
      const publicData = { universe: 'star-wars' };
      expect(getListingFieldLabel(listingFields, 'universe', publicData)).toEqual('Star Wars');
    });

    it('gives null when the listing has no value, or a value Console does not know', () => {
      expect(getListingFieldLabel(listingFields, 'universe', {})).toBeNull();
      expect(getListingFieldLabel(listingFields, 'universe', { universe: 'gone' })).toBeNull();
      expect(
        getListingFieldLabel(listingFields, 'missing-field', { universe: 'marvel' })
      ).toBeNull();
      expect(getListingFieldLabel(undefined, 'universe', undefined)).toBeNull();
    });
  });

  describe('getListingMetaLabels', () => {
    it('gives the universe, then the condition', () => {
      const publicData = { universe: 'marvel', condition: 'new-sealed' };
      expect(getListingMetaLabels(listingFields, publicData)).toEqual(['Marvel', 'New, sealed']);
    });

    it('shows the grade in place of the condition when there is one', () => {
      const publicData = { universe: 'marvel', condition: 'graded', grade: 'grade-9-5-to-9-9' };
      expect(getListingMetaLabels(listingFields, publicData)).toEqual([
        'Marvel',
        'Graded 9.5 to 9.9',
      ]);
    });

    it('leaves out a part the listing does not have', () => {
      expect(getListingMetaLabels(listingFields, { condition: 'graded' })).toEqual(['Graded']);
      expect(getListingMetaLabels(listingFields, {})).toEqual([]);
    });
  });

  describe('isNewListing', () => {
    const now = new Date('2026-12-10T12:00:00.000Z');

    it('is true for 7 days after the listing was posted', () => {
      expect(isNewListing(new Date('2026-12-10T11:59:00.000Z'), now)).toBe(true);
      expect(isNewListing(new Date('2026-12-03T12:00:01.000Z'), now)).toBe(true);
      expect(isNewListing('2026-12-05T00:00:00.000Z', now)).toBe(true);
    });

    it('is false after 7 days, and when the date is missing or not a date', () => {
      expect(isNewListing(new Date('2026-12-03T12:00:00.000Z'), now)).toBe(false);
      expect(isNewListing(new Date('2026-01-01T00:00:00.000Z'), now)).toBe(false);
      expect(isNewListing(undefined, now)).toBe(false);
      expect(isNewListing('not a date', now)).toBe(false);
    });
  });

  describe('formatSellerName', () => {
    it('puts @ in front of a name without spaces', () => {
      expect(formatSellerName('brickbay')).toEqual('@brickbay');
    });

    it('leaves a name with spaces as it is', () => {
      expect(formatSellerName('Jamie L')).toEqual('Jamie L');
    });

    it('does not double the @ and gives an empty text when there is no name', () => {
      expect(formatSellerName('@brickbay')).toEqual('@brickbay');
      expect(formatSellerName('')).toEqual('');
      expect(formatSellerName(undefined)).toEqual('');
    });
  });

  describe('getPlaceholderTintIndex', () => {
    it('gives the same tile color for the same listing every time', () => {
      const id = '6a3f0b9e-2c1d-4e5f-8a7b-9c0d1e2f3a4b';
      const first = getPlaceholderTintIndex(id);
      expect(getPlaceholderTintIndex(id)).toEqual(first);
      expect([0, 1, 2, 3]).toContain(first);
      expect(getPlaceholderTintIndex(undefined)).toEqual(0);
    });
  });
});
