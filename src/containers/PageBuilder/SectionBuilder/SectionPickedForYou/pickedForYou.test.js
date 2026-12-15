import { types as sdkTypes } from '../../../../util/sdkLoader';
import {
  PICKS_FROM_HEARTS,
  PICKS_FROM_HEROES,
  PICKS_FROM_VIEWED,
  PICKS_TRENDING,
  loadPicks,
} from './pickedForYou';

const { UUID } = sdkTypes;

// A listing as the search hands it back
const listing = (id, universe, category, authorId = 'seller') => ({
  id: new UUID(id),
  type: 'listing',
  attributes: { title: `Title ${id}`, publicData: { universe, categoryLevel1: category } },
  relationships: { author: { data: { id: new UUID(authorId), type: 'user' } } },
});
const author = id => ({ id: new UUID(id), type: 'user', attributes: { profile: {} } });

// A pretend Sharetribe: "ids" finds those listings, a universe or category search filters the
// catalog, and anything else is the newest listings
const fakeSdk = catalog => {
  const calls = [];
  const respond = data => ({
    data: { data, included: [author('seller'), author('me')] },
  });
  return {
    calls,
    listings: {
      query: params => {
        calls.push(params);
        if (params.ids) {
          return Promise.resolve(respond(catalog.filter(l => params.ids.includes(l.id.uuid))));
        }
        const u = params.pub_universe;
        const c = params.pub_categoryLevel1;
        const found = catalog.filter(
          l =>
            (!u || l.attributes.publicData.universe === u) &&
            (!c || l.attributes.publicData.categoryLevel1 === c)
        );
        return Promise.resolve(respond(found));
      },
    },
  };
};

const config = {
  layout: { listingImage: { aspectWidth: 1, aspectHeight: 1, variantPrefix: 'listing-card' } },
  listing: { listingTypes: [{ listingType: 'sell-item' }] },
};
const settings = { count: 12, minimum: 4, perUniverse: 2 };

const run = (catalog, params) => {
  const sdk = fakeSdk(catalog);
  const dispatch = jest.fn();
  return loadPicks({ config, settings, ...params })(dispatch, () => ({}), sdk).then(result => ({
    result,
    sdk,
    ids: result.ids.map(id => id.uuid),
  }));
};

const statues = n => [...Array(n).keys()].map(i => listing(`statue-${i}`, 'marvel', 'statues'));

describe('loadPicks()', () => {
  it('signed in with hearts: same universe and category, not hearted, not their own', async () => {
    const hearted = listing('hearted', 'marvel', 'statues');
    const catalog = [
      hearted,
      ...statues(5),
      listing('mine', 'marvel', 'statues', 'me'),
      listing('comic', 'marvel', 'comics'),
    ];
    const { result, ids } = await run(catalog, { ownUserId: 'me', heartedIds: ['hearted'] });

    expect(result.kind).toBe(PICKS_FROM_HEARTS);
    expect(result.title).toBe('Title hearted');
    expect(ids).toEqual(['statue-0', 'statue-1', 'statue-2', 'statue-3', 'statue-4']);
  });

  it('names the most recently hearted listing that gave picks', async () => {
    const catalog = [
      listing('old', 'dc', 'comics'),
      listing('new', 'marvel', 'statues'),
      ...statues(4),
      listing('dc-comic', 'dc', 'comics'),
    ];
    // The newest heart is the last in the list
    const { result } = await run(catalog, { ownUserId: 'me', heartedIds: ['old', 'new'] });
    expect(result.title).toBe('Title new');
  });

  it('too few like the hearts: goes on to what this browser looked at', async () => {
    const catalog = [
      listing('hearted', 'pixar', 'apparel'),
      listing('viewed', 'dc', 'comics'),
      ...[...Array(4).keys()].map(i => listing(`comic-${i}`, 'dc', 'comics')),
    ];
    const { result, ids } = await run(catalog, {
      ownUserId: 'me',
      heartedIds: ['hearted'],
      viewedIds: ['viewed'],
    });
    expect(result.kind).toBe(PICKS_FROM_VIEWED);
    // The viewed listing itself is not picked again
    expect(ids).toEqual(['comic-0', 'comic-1', 'comic-2', 'comic-3']);
  });

  it('nothing to go by: the newest, mixed across universes, at most 2 from one', async () => {
    const catalog = [
      ...statues(3),
      listing('dc-1', 'dc', 'comics'),
      listing('sw-1', 'star-wars', 'lego-sets'),
      listing('dc-2', 'dc', 'comics'),
    ];
    const { result, ids, sdk } = await run(catalog, {});
    expect(result.kind).toBe(PICKS_TRENDING);
    expect(ids).toEqual(['statue-0', 'dc-1', 'sw-1', 'statue-1', 'dc-2']);
    // The newest first, and never a collection item
    expect(sdk.calls[0]).toMatchObject({ sort: 'createdAt', pub_listingType: ['sell-item'] });
  });

  it('no shopping history yet: uses the heroes the member picked (22 features, 24)', async () => {
    const catalog = [
      ...statues(3),
      listing('dc-1', 'dc', 'comics'),
      listing('dc-2', 'dc', 'comics'),
      listing('mine', 'marvel', 'statues', 'me'),
      listing('sw-1', 'star-wars', 'statues'),
    ];
    const { result, ids, sdk } = await run(catalog, {
      ownUserId: 'me',
      heroes: { universes: ['marvel', 'dc'], characters: [] },
    });
    expect(result.kind).toBe(PICKS_FROM_HEROES);
    // The picks take turns, the member's own listing is left out, other universes too
    expect(ids).toEqual(['statue-0', 'dc-1', 'statue-1', 'dc-2', 'statue-2']);
    expect(sdk.calls.map(c => c.pub_universe).filter(Boolean)).toEqual(['marvel', 'dc']);
  });

  it('leaves out characters picked before the list went universes-only', async () => {
    const { sdk } = await run(statues(5), {
      heroes: { universes: [], characters: ['A character picked before'] },
    });
    expect(sdk.calls.some(c => c.keywords)).toBe(false);
  });

  it('hearts still come first, and too few hero listings hand over to the newest', async () => {
    const hearted = [listing('h1', 'marvel', 'statues'), ...statues(5)];
    const first = await run(hearted, {
      heartedIds: ['h1'],
      heroes: { universes: ['dc'], characters: [] },
    });
    expect(first.result.kind).toBe(PICKS_FROM_HEARTS);

    const second = await run(
      [
        ...statues(2),
        listing('dc-1', 'dc', 'comics'),
        listing('sw-1', 'star-wars', 'statues'),
        listing('sw-2', 'star-wars', 'comics'),
      ],
      {
        heroes: { universes: ['dc'], characters: [] },
      }
    );
    expect(second.result.kind).toBe(PICKS_TRENDING);
  });

  it('fewer than the minimum anywhere: nothing to show', async () => {
    const { result } = await run(statues(3), {});
    expect(result).toEqual({ kind: null, title: '', ids: [] });
  });

  it('a failed search shows nothing and does not throw', async () => {
    const sdk = { listings: { query: () => Promise.reject(new Error('down')) } };
    const result = await loadPicks({ config, settings })(jest.fn(), () => ({}), sdk);
    expect(result.kind).toBe(null);
  });
});
