import { getHostedConfiguration } from './testHelpers';
import { createListing, createStock, createUser } from './testData';
import { mergeConfig } from '../config/mergeConfig';
import defaultConfig from '../config/configDefault';
import { types as sdkTypes } from './sdkLoader';
import { today } from './capeswapDeals';
import {
  bundleBuyValues,
  bundleForGroup,
  bundleProblem,
  saveBundleSettings,
} from './capeswapBundles';

const { Money, UUID } = sdkTypes;

const config = mergeConfig(getHostedConfiguration(), defaultConfig);
const listingType = config.listing.listingTypes.find(
  t => t.transactionType?.process === 'default-purchase' || t.listingType
)?.listingType;

const seller = bundle =>
  createUser('seller-1', {
    profile: { displayName: 'seller', publicData: bundle ? { capeswapBundle: bundle } : {} },
  });

const item = (id, priceCents, shippingCents, extra = {}) => ({
  ...createListing(id, {
    price: new Money(priceCents, 'USD'),
    publicData: {
      listingType,
      transactionProcessAlias: 'default-purchase/release-1',
      unitType: 'item',
      shippingEnabled: true,
      shippingPriceInSubunitsOneItem: shippingCents,
      ...(extra.publicData || {}),
    },
    ...(extra.state ? { state: extra.state } : {}),
  }),
  author: { id: new UUID(extra.seller || 'seller-1') },
  currentStock: createStock(`stock-${id}`, { quantity: extra.stock ?? 1 }),
});

const group = (bundle, listings) => ({ seller: seller(bundle), listings });
const TEN = { percent: 10, extraShippingCents: 200 };

describe('CapeSwap Bundle and save: the cart’s offer', () => {
  it('adds up a bundle: the discount, one shipping fee and the extra-item fee', () => {
    const offer = bundleForGroup(
      group(TEN, [item('a', 10000, 800), item('b', 5000, 500), item('c', 3000, 1200)]),
      { config }
    );
    expect(offer.count).toBe(3);
    expect(offer.itemsCents).toBe(18000);
    expect(offer.discountCents).toBe(1800);
    // The highest fee once, plus $2 for each of the two other items
    expect(offer.shippingCents).toBe(1600);
    expect(offer.totalCents).toBe(17800);
    // One by one: $180 for the items plus $25 shipping
    expect(offer.savingCents).toBe(2700);
    expect(bundleBuyValues(offer)).toEqual({
      quantity: '1',
      deliveryMethod: 'shipping',
      bundleListingIds: ['b', 'c'],
    });
  });

  it('offers nothing when the seller has no bundle settings, or fewer than 2 items fit', () => {
    const two = [item('a', 10000, 800), item('b', 5000, 500)];
    expect(bundleForGroup(group(null, two), { config })).toBe(null);
    expect(bundleForGroup(group(TEN, [two[0]]), { config })).toBe(null);
    // Sold, the buyer's own, or pickup only: not part of a bundle
    expect(
      bundleForGroup(group(TEN, [two[0], item('s', 5000, 500, { stock: 0 })]), { config })
    ).toBe(null);
    expect(
      bundleForGroup(group(TEN, [two[0], item('o', 5000, 500, { seller: 'me' })]), {
        config,
        currentUserId: 'me',
      })
    ).toBe(null);
    expect(
      bundleForGroup(
        group(TEN, [two[0], item('p', 5000, 500, { publicData: { shippingEnabled: false } })]),
        { config }
      )
    ).toBe(null);
  });

  it('offers nothing when the bundle would cost the buyer more', () => {
    // No discount, and the extra-item fee is more than the second item's own shipping
    const costly = { percent: 0, extraShippingCents: 900 };
    expect(
      bundleForGroup(group(costly, [item('a', 10000, 800), item('b', 5000, 500)]), { config })
    ).toBe(null);
  });

  it('counts a running sale: the order gets the larger discount, not both', () => {
    const sale = { capeswapSale: { percent: 20, startsAt: today(), endsAt: today() } };
    const listings = [
      item('a', 10000, 800, { publicData: sale }),
      item('b', 5000, 500, { publicData: sale }),
    ];
    const offer = bundleForGroup(group(TEN, listings), { config, salesOn: true });
    // The sale takes $30 off, the bundle would take $15: the buyer keeps the sale
    expect(offer.discountCents).toBe(3000);
    // What is saved is the shipping only: $13 apart, $10 together
    expect(offer.savingCents).toBe(300);
    expect(bundleForGroup(group(TEN, listings), { config }).discountCents).toBe(1500);
  });
});

describe('CapeSwap Bundle and save: the seller’s settings', () => {
  it('checks the percent and the extra-item fee', () => {
    expect(bundleProblem({ percent: 10, extraShippingCents: 200 })).toBe(null);
    expect(bundleProblem({ percent: 0, extraShippingCents: 0 })).toBe(null);
    expect(bundleProblem({ percent: 51, extraShippingCents: 0 })).toBe('percent');
    expect(bundleProblem({ percent: NaN, extraShippingCents: 0 })).toBe('percent');
    expect(bundleProblem({ percent: 10, extraShippingCents: 5001 })).toBe('shipping');
    expect(bundleProblem({ percent: 10, extraShippingCents: NaN })).toBe('shipping');
  });

  it('saves them in the public profile, and null stops offering bundles', async () => {
    const saved = [];
    const sdk = {
      currentUser: {
        updateProfile: async body => {
          saved.push(body);
          return {};
        },
      },
    };
    const run = bundle => saveBundleSettings(bundle)(async () => ({}), () => ({}), sdk);
    expect(await run({ percent: 10, extraShippingCents: 200, extra: 'x' })).toEqual({ ok: true });
    expect(await run(null)).toEqual({ ok: true });
    expect(saved).toEqual([
      { publicData: { capeswapBundle: { percent: 10, extraShippingCents: 200 } } },
      { publicData: { capeswapBundle: null } },
    ]);
    expect(await saveBundleSettings(null)(async () => ({}), () => ({}), {})).toEqual({ ok: false });
  });
});
