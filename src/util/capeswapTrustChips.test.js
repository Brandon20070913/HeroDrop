import { MAX_TRUST_CHIPS, TRUST_CHIP_ORDER, trustChipsOf } from './capeswapTrustChips';
import { OLD_TRUST_LOOK, withTrustSwitches } from './testHelpers';

// These tests check the look before Stage 3 (Trusted Seller badge, stars), which the trust
// switches can bring back
withTrustSwitches(OLD_TRUST_LOOK);

// A listing that earns all 8 chips
const everything = () => ({
  id: { uuid: 'listing-1' },
  attributes: {
    state: 'published',
    price: { amount: 24000, currency: 'USD' },
    publicData: {
      inHand: true,
      boxFlaws: [{ face: 'front', x: 0.5, y: 0.5, type: 'dent', imageIndex: 1 }],
      brand: 'Hot Toys',
      imageLabels: { 'img-2': 'sticker' },
      editionNumber: 12,
      editionSize: 500,
      retailPrice: 23500,
    },
    metadata: {
      editionCheck: { unique: true, key: '12/500' },
      receipt: { status: 'approved', store: 'Sideshow', month: '2024-03' },
    },
  },
  images: [{ id: { uuid: 'img-1' } }, { id: { uuid: 'img-2' } }],
  currentStock: { attributes: { quantity: 1 } },
  author: {
    attributes: {
      profile: {
        metadata: { sellerStatus: 'trusted-seller', packingScore: { avg: 4.8, count: 9 } },
      },
    },
  },
});

const ids = chips => chips.map(c => c.id);

describe('trustChipsOf (fix #18)', () => {
  it('keeps the owner’s order and stops at 3', () => {
    expect(MAX_TRUST_CHIPS).toBe(3);
    const all = trustChipsOf({ listing: everything(), max: 8 });
    expect(ids(all)).toEqual(TRUST_CHIP_ORDER);
    expect(ids(trustChipsOf({ listing: everything() }))).toEqual([
      'trustedSeller',
      'inHand',
      'boxFlaws',
    ]);
  });

  it('moves the next ones up when the first ones don’t apply', () => {
    const listing = everything();
    listing.author = null;
    listing.attributes.publicData.inHand = false;
    expect(ids(trustChipsOf({ listing }))).toEqual(['boxFlaws', 'stickerShown', 'uniqueEdition']);
  });

  it('uses the seller handed in over the listing’s own copy', () => {
    const listing = everything();
    listing.author = null;
    const chips = trustChipsOf({ listing, author: everything().author, max: 8 });
    expect(ids(chips)).toContain('trustedSeller');
    expect(ids(chips)).toContain('packsLikeAPro');
  });

  it('counts box flaws, and says "no flaws" only when the seller marked it', () => {
    const listing = everything();
    expect(trustChipsOf({ listing, max: 8 }).find(c => c.id === 'boxFlaws').count).toBe(1);
    listing.attributes.publicData.boxFlaws = [];
    expect(ids(trustChipsOf({ listing, max: 8 }))).not.toContain('boxFlaws');
    listing.attributes.publicData.boxNoFlaws = true;
    expect(trustChipsOf({ listing, max: 8 }).find(c => c.id === 'boxFlaws').count).toBe(0);
  });

  it('shows no box chip on a comic, even with box flaws saved earlier (Extra 1)', () => {
    const listing = everything();
    listing.attributes.publicData.categoryLevel1 = 'comics';
    expect(ids(trustChipsOf({ listing, max: 8 }))).not.toContain('boxFlaws');
    listing.attributes.publicData.categoryLevel1 = 'statues';
    expect(ids(trustChipsOf({ listing, max: 8 }))).toContain('boxFlaws');
  });

  it('follows the same rules as the full parts', () => {
    const listing = everything();
    listing.currentStock.attributes.quantity = 0; // sold out: no In hand
    listing.attributes.publicData.noSticker = true; // seller says there is no sticker
    listing.attributes.metadata.editionCheck.key = '13/500'; // check was for another number
    listing.attributes.metadata.receipt.status = 'pending'; // not approved yet
    listing.author.attributes.profile.metadata.packingScore = { avg: 4.2, count: 9 }; // not pro
    listing.attributes.price.currency = 'EUR'; // retail check is for USD prices only
    expect(ids(trustChipsOf({ listing, max: 8 }))).toEqual(['trustedSeller', 'boxFlaws']);
  });

  it('leaves out chips whose first is switched off', () => {
    const off = ['inHand', 'boxMap', 'stickerCheck'];
    const chips = trustChipsOf({ listing: everything(), isOn: name => !off.includes(name) });
    expect(ids(chips)).toEqual(['trustedSeller', 'uniqueEdition', 'receiptOnFile']);
  });

  it('gives nothing for a missing listing or a banned seller with nothing else', () => {
    expect(trustChipsOf({ listing: null })).toEqual([]);
    const listing = { attributes: { publicData: {}, metadata: {} }, author: everything().author };
    listing.author.attributes.banned = true;
    listing.author.attributes.profile.metadata.packingScore = null;
    expect(trustChipsOf({ listing })).toEqual([]);
  });
});
