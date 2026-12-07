import { types as sdkTypes } from './sdkLoader';
import {
  canSellAnother,
  copyForSellAnother,
  isSellAnotherCopy,
  sellAnotherOne,
  NOT_COPIED,
} from './capeswapSellAnother';

const { UUID, Money, LatLng } = sdkTypes;

const sold = (overrides = {}) => ({
  id: new UUID('listing-1'),
  type: 'ownListing',
  attributes: {
    title: 'Hot Toys Iron Man Mark 85',
    description: 'One-sixth scale. Box has a small dent.',
    price: new Money(42500, 'USD'),
    geolocation: new LatLng(40, -74),
    state: 'closed',
    publicData: {
      listingType: 'sell-new-products',
      transactionProcessAlias: 'default-purchase/release-1',
      unitType: 'item',
      categoryLevel1: 'statues',
      universe: 'marvel',
      shippingEnabled: true,
      shippingPriceInSubunitsOneItem: 2500,
      boxContents: {
        itemKey: 'hot toys|mms528',
        items: [{ name: 'Figure', count: 1, have: true }],
      },
      condition: 'good',
      box: 'opened',
      contents: 'complete',
      flaws: 'minor',
      conditionNote: 'Small dent on the box.',
      grade: 'grade-9',
      certNumber: '123456',
    },
    privateData: { capeswapAi: { identity: { brand: 'Hot Toys' } } },
    metadata: { photoProof: { imageId: 'img-1', date: '2026-12-01' } },
    ...overrides,
  },
  images: [{ id: new UUID('img-1') }],
});

describe('Sell another one', () => {
  it('copies the item, price, shipping and box contents, and nothing about this one copy', () => {
    const copy = copyForSellAnother(sold());
    expect(copy.title).toBe('Hot Toys Iron Man Mark 85');
    expect(copy.price.amount).toBe(42500);
    expect(copy.publicData).toMatchObject({
      categoryLevel1: 'statues',
      universe: 'marvel',
      shippingEnabled: true,
      shippingPriceInSubunitsOneItem: 2500,
      boxContents: { itemKey: 'hot toys|mms528' },
    });
    NOT_COPIED.forEach(key => expect(copy.publicData).not.toHaveProperty(key));
    // No photos, photo proof, quantity or private data from the old listing
    expect(copy).not.toHaveProperty('images');
    expect(copy).not.toHaveProperty('metadata');
    expect(copy).not.toHaveProperty('stock');
    expect(copy.privateData).toEqual({ capeswapCopy: { from: 'listing-1' } });
    expect(isSellAnotherCopy({ attributes: { privateData: copy.privateData } })).toBe(true);
  });

  it('is offered on live and sold listings only, never on drafts, collection items or listings under review', () => {
    expect(canSellAnother(sold())).toBe(true);
    expect(canSellAnother(sold({ state: 'published' }))).toBe(true);
    expect(canSellAnother(sold({ state: 'draft' }))).toBe(false);
    expect(canSellAnother(sold({ state: 'pendingApproval' }))).toBe(false);
    expect(canSellAnother(sold({ publicData: { listingType: 'capeswap-collection' } }))).toBe(
      false
    );
    expect(canSellAnother(sold({ metadata: { capeswapReview: { state: 'open' } } }))).toBe(false);
    expect(
      canSellAnother(
        sold({ metadata: { capeswapReview: { state: 'kept-closed', closedByReview: true } } })
      )
    ).toBe(false);
  });

  it('makes a new draft with 1 in stock', async () => {
    const calls = [];
    const sdk = {
      ownListings: {
        createDraft: (body, query) => {
          calls.push(['createDraft', body, query]);
          return Promise.resolve({
            data: { data: { id: new UUID('draft-1'), attributes: { title: body.title } } },
          });
        },
      },
      stock: {
        compareAndSet: body => {
          calls.push(['stock', body]);
          return Promise.resolve({});
        },
      },
    };
    const draft = await sellAnotherOne(sold())(() => {}, () => ({}), sdk);
    expect(draft.id.uuid).toBe('draft-1');
    expect(calls[0][1].publicData).not.toHaveProperty('condition');
    expect(calls[1][1]).toEqual({ listingId: draft.id, oldTotal: null, newTotal: 1 });
  });
});
