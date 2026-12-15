import {
  isTrustPartRequired,
  partFitsItemType,
  trustLevelOf,
  trustPartsOf,
} from './capeswapTrustLevel';
import {
  CARE,
  BOX_CONDITION,
  PROOF,
  firstsTabsAfterPhotos,
  proofPartsOf,
} from '../containers/EditListingPage/EditListingWizard/CapeSwapFirsts/firstsTabs';

const ALL_ON = {
  careBadges: true,
  boxMap: true,
  stickerCheck: true,
  editionGuard: true,
  retailCheck: true,
  receiptOnFile: true,
  protector: true,
  returnFingerprint: true,
};

// A loose item (no box to map) that is not from a sticker brand
const listingOf = (publicData = {}, extra = {}) => ({
  id: { uuid: 'listing-1' },
  attributes: {
    title: 'Figure',
    price: { amount: 5000, currency: 'USD' },
    publicData: { box: 'no-box', ...publicData },
    privateData: {},
    metadata: {},
    ...extra,
  },
  images: [],
});

describe('Quick list and Boost trust (fix #28)', () => {
  it('only asks what fits the item type', () => {
    expect(partFitsItemType('edition', { categoryLevel1: 'statues' })).toBe(true);
    expect(partFitsItemType('edition', { categoryLevel1: 'comics' })).toBe(false);
    expect(partFitsItemType('protector', { categoryLevel1: 'apparel' })).toBe(false);
    expect(partFitsItemType('retail', { categoryLevel1: 'bundles-lots' })).toBe(false);
    // No item type yet: everything
    expect(partFitsItemType('edition', {})).toBe(true);

    const comic = listingOf({ categoryLevel1: 'comics' });
    const ids = trustPartsOf(comic, { firsts: ALL_ON }).map(p => p.id);
    expect(ids).toEqual(['care', 'retail', 'receipt', 'protector', 'fingerprint']);
  });

  it('gives a comic no box map, even with a box answer saved earlier (Extra 1)', () => {
    const comic = listingOf({ categoryLevel1: 'comics', box: 'opened' });
    const ids = trustPartsOf(comic, { firsts: ALL_ON }).map(p => p.id);
    expect(ids).not.toContain('boxMap');
    expect(firstsTabsAfterPhotos(ALL_ON, comic, [], { quickList: true })).not.toContain(
      BOX_CONDITION
    );
    const figure = listingOf({ categoryLevel1: 'action-figures', box: 'opened' });
    expect(trustPartsOf(figure, { firsts: ALL_ON }).map(p => p.id)).toContain('boxMap');
  });

  it('counts what is done: "Trust level 3 of 6"', () => {
    const statue = listingOf(
      {
        categoryLevel1: 'statues',
        smokeFree: true,
        petFree: true,
        sunSafe: false,
        displayedInCase: false,
        lightsUp: false,
        retailPrice: 23500,
        editionNumber: 12,
        editionSize: 500,
      },
      { metadata: { receipt: { status: 'rejected' } } }
    );
    const parts = trustPartsOf(statue, { firsts: ALL_ON });
    expect(parts.map(p => p.id)).toEqual([
      'care',
      'edition',
      'retail',
      'receipt',
      'protector',
      'fingerprint',
    ]);
    expect(parts.filter(p => p.done).map(p => p.id)).toEqual(['care', 'edition', 'retail']);
    expect(trustLevelOf(parts)).toEqual({ done: 3, total: 6 });
    // Each part points at its step of the sell form
    expect(parts.find(p => p.id === 'retail').tab).toBe('pricing-and-stock');
    expect(parts.find(p => p.id === 'edition').tab).toBe('proof');
  });

  it('leaves out parts whose feature is switched off', () => {
    const parts = trustPartsOf(listingOf({ categoryLevel1: 'statues' }), {
      firsts: { careBadges: true, retailCheck: true },
    });
    expect(parts.map(p => p.id)).toEqual(['care', 'retail']);
  });

  it('keeps the required rules: box map, sticker, and the fingerprint from $100', () => {
    expect(isTrustPartRequired('boxMap', listingOf())).toBe(true);
    expect(isTrustPartRequired('sticker', listingOf())).toBe(true);
    expect(isTrustPartRequired('care', listingOf())).toBe(false);
    expect(isTrustPartRequired('fingerprint', listingOf())).toBe(false);
    const pricey = listingOf({}, { price: { amount: 15000, currency: 'USD' } });
    expect(isTrustPartRequired('fingerprint', pricey)).toBe(true);
  });

  it('gives a new listing only the steps it cannot be published without', () => {
    const loose = listingOf({ categoryLevel1: 'statues' });
    // Editing a live listing: every step
    expect(firstsTabsAfterPhotos(ALL_ON, loose, [])).toEqual([CARE, PROOF]);
    // A new loose item under $100, not a sticker brand: straight to publishing
    expect(firstsTabsAfterPhotos(ALL_ON, loose, [], { quickList: true })).toEqual([]);
    // From $100 the return fingerprint is required, so Proof stays, with only that part
    const pricey = listingOf(
      { categoryLevel1: 'statues' },
      { price: { amount: 15000, currency: 'USD' } }
    );
    expect(firstsTabsAfterPhotos(ALL_ON, pricey, [], { quickList: true })).toEqual([PROOF]);
    expect(proofPartsOf(ALL_ON, pricey, [], { requiredOnly: true })).toEqual(['fingerprint']);
    // A boxed item keeps its box map
    const boxed = listingOf({ categoryLevel1: 'statues', box: 'box-good' });
    expect(firstsTabsAfterPhotos(ALL_ON, boxed, [], { quickList: true })).toEqual([BOX_CONDITION]);
  });

  it('asks for the edition only where it fits', () => {
    const comic = listingOf({ categoryLevel1: 'comics' });
    expect(proofPartsOf(ALL_ON, comic, [])).toEqual(['receipt', 'fingerprint']);
  });
});
