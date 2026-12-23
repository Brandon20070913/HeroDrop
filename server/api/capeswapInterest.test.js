/**
 * The addresses of the hearts and carts totals (finding 17): totals only, and never from a
 * browser.
 */
let mockUser = null;
let mockOn = true;
jest.mock('../api-util/sdk', () => ({
  ...jest.requireActual('../api-util/sdk'),
  getSdk: () => ({
    currentUser: {
      show: () =>
        mockUser
          ? Promise.resolve({ data: { data: mockUser } })
          : Promise.reject(Object.assign(new Error('signed out'), { status: 401 })),
    },
  }),
}));
jest.mock('../api-util/capeswapListingStats', () => ({ isOn: () => mockOn }));

const { createInterest, setInterestForTests } = require('../api-util/capeswapInterest');
const { totals, changed } = require('./capeswapInterest');

const LEGO = '00000000-0000-4000-8000-000000000001';
const SELLER = '00000000-0000-4000-8000-000000000010';
const ANA = '00000000-0000-4000-8000-000000000011';

const call = async (handler, req) => {
  const answer = { status: null, body: null };
  const res = {
    status: code => {
      answer.status = code;
      return res;
    },
    set: () => res,
    json: body => {
      answer.body = body;
      return res;
    },
    end: () => res,
  };
  await handler(req, res);
  return answer;
};
const userOf = (uuid, privateData) => ({
  id: { uuid },
  attributes: { profile: { privateData } },
});

describe('hearts and carts addresses', () => {
  beforeEach(() => {
    mockUser = null;
    mockOn = true;
    const interest = createInterest({
      getClient: () => ({
        get: async () => ({
          data: {
            attributes: { state: 'published' },
            relationships: { author: { data: { id: SELLER } } },
          },
        }),
      }),
    });
    interest.setEveryone([], Date.now() - 60 * 60 * 1000);
    setInterestForTests(interest);
  });
  afterAll(() => setInterestForTests(null));

  it('counts what Sharetribe has on the account, whatever the browser sends', async () => {
    mockUser = userOf(ANA, { favorites: [LEGO] });
    const body = { hearts: 500, carts: 500, listingId: LEGO, userId: SELLER, favorites: [LEGO] };
    expect((await call(changed, { body })).status).toBe(200);
    await call(changed, { body });
    const answer = await call(totals, { query: { listingId: LEGO } });
    // Two numbers, and nothing about who
    expect(answer.body).toEqual({ ok: true, hearts: 1, carts: 0 });
  });

  it('refuses a visitor who isn’t signed in, and an id that isn’t one', async () => {
    expect((await call(changed, { body: {} })).status).toBe(401);
    expect((await call(totals, { query: { listingId: 'x' } })).status).toBe(400);
    expect((await call(totals, { query: { listingId: [LEGO, LEGO] } })).status).toBe(400);
  });

  it('answers without totals while the feature is off', async () => {
    mockOn = false;
    const answer = await call(totals, { query: { listingId: LEGO } });
    expect(answer.body).toEqual({ ok: true, hearts: null, carts: null });
  });
});
