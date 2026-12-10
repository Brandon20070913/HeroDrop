/**
 * CapeSwap trust rebuild (6-3): the Hall of Fame list.
 */
const trust = require('../../src/config/configCapeSwapTrust');
const { setIntegrationClientForTests } = require('../api-util/capeswapIntegration');
const { list, clearCacheForTests } = require('./capeswapHallOfFame');

const userOf = (id, { rank, showName, banned = false, image = false } = {}) => ({
  id: { uuid: id },
  type: 'user',
  attributes: {
    banned,
    deleted: false,
    email: `${id}@example.com`,
    profile: {
      displayName: `name-${id}`,
      abbreviatedName: 'NN',
      firstName: 'First',
      lastName: 'Last',
      publicData: showName ? { showNameOnBoards: true } : {},
      metadata: rank ? { rank, successfulSales: 120, buyerBadges: { 'good-citizen': true } } : {},
    },
  },
  relationships: image
    ? { profileImage: { data: { id: { uuid: `img-${id}` }, type: 'image' } } }
    : {},
});
const imageOf = id => ({
  id: { uuid: `img-${id}` },
  type: 'image',
  attributes: {
    variants: {
      'square-small': { url: `https://img/${id}.jpg`, width: 240, height: 240, name: 'x' },
    },
  },
});

const LEGEND_SELLER = { level: 'legend', seller: 'legend', buyer: 'rookie' };
const LEGEND_BUYER = { level: 'legend', seller: 'rookie', buyer: 'legend' };
const HERO = { level: 'hero', seller: 'hero', buyer: 'rookie' };

const fakeRes = () => {
  const res = { headers: {} };
  res.status = code => {
    res.statusCode = code;
    return res;
  };
  res.json = body => {
    res.body = body;
    return res;
  };
  res.set = (k, v) => {
    res.headers[k] = v;
    return res;
  };
  return res;
};

describe('Hall of Fame list', () => {
  let before;
  let reads;
  beforeEach(() => {
    before = trust.switches.ranks;
    trust.switches.ranks = true;
    clearCacheForTests();
    reads = 0;
    setIntegrationClientForTests({
      get: async (path, query) => {
        reads += 1;
        expect(path).toBe('users/query');
        expect(query.include).toBe('profileImage');
        return {
          data: [
            userOf('s1', { rank: LEGEND_SELLER, image: true }),
            userOf('b1', { rank: LEGEND_BUYER, showName: true }),
            userOf('b2', { rank: LEGEND_BUYER }),
            userOf('h1', { rank: HERO }),
            userOf('x1', { rank: LEGEND_SELLER, banned: true }),
            userOf('r1'),
          ],
          included: [imageOf('s1')],
          meta: { totalPages: 1 },
        };
      },
    });
  });
  afterEach(() => {
    trust.switches.ranks = before;
    setIntegrationClientForTests(null);
  });

  it('lists Legend sellers, and Legend buyers only when they chose to show their name', async () => {
    const res = fakeRes();
    await list({}, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.sellers.map(m => m.id)).toEqual(['s1']);
    expect(res.body.buyers.map(m => m.id)).toEqual(['b1']);
  });

  it('gives only the public name and photo: never an email, a count or a rank number', async () => {
    const res = fakeRes();
    await list({}, res);
    expect(res.body.sellers[0]).toEqual({
      id: 's1',
      name: 'name-s1',
      initials: 'NN',
      image: { 'square-small': { url: 'https://img/s1.jpg', width: 240, height: 240 } },
    });
    const text = JSON.stringify(res.body);
    expect(text).not.toMatch(/example\.com|First|Last|120|good-citizen|metadata/);
  });

  it('reads Sharetribe once an hour at most', async () => {
    await list({}, fakeRes());
    await list({}, fakeRes());
    expect(reads).toBe(1);
  });

  it('without the Integration API keys: not available yet', async () => {
    setIntegrationClientForTests(null);
    const keys = [
      process.env.SHARETRIBE_INTEGRATION_CLIENT_ID,
      process.env.SHARETRIBE_INTEGRATION_CLIENT_SECRET,
    ];
    delete process.env.SHARETRIBE_INTEGRATION_CLIENT_ID;
    delete process.env.SHARETRIBE_INTEGRATION_CLIENT_SECRET;
    try {
      const res = fakeRes();
      await list({}, res);
      expect(res.body).toEqual({ ok: true, available: false, sellers: [], buyers: [] });
    } finally {
      if (keys[0]) process.env.SHARETRIBE_INTEGRATION_CLIENT_ID = keys[0];
      if (keys[1]) process.env.SHARETRIBE_INTEGRATION_CLIENT_SECRET = keys[1];
    }
  });

  it('not found while ranks are switched off', async () => {
    trust.switches.ranks = false;
    const res = fakeRes();
    await list({}, res);
    expect(res.statusCode).toBe(404);
  });
});
