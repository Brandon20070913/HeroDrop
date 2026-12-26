/**
 * CapeSwap private notes: the move of what an older version left in metadata.
 */
const { MAX_LOOKS, moveAll } = require('../capeswapMembership/privateMove');
const { openAnswer, sealListingUpdate } = require('./listingNotes');
const { moveNotesOnce } = require('./move');
const { readNote } = require('./memberNotes');
const { expectListingNotesPrivate, expectMemberNotesPrivate } = require('./publicTestHelpers');

const env = { SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'test-secret' };
const ANN = '6b1260c9-5fc6-4123-ac37-32b8a7061aaa';
const BEA = '6b126070-7743-46ae-ae02-e562907cb120';
const GONE = '6b126070-0000-4000-8000-00000000000d';
const REPORTED = '6b20727c-0000-4000-8000-00000000000a';
const CLEAN = '6b208245-0000-4000-8000-00000000000b';

const reports = { open: [{ reason: 'scam', at: '2026-12-20T20:00:00.000Z', by: 'ab' }] };

// Keeps accounts and listings like Sharetribe does
const world = () => {
  const users = {
    [ANN]: {
      metadata: {
        capeswapCart: { seen: { [CLEAN]: '2026-12-20T20:00:00.000Z' }, sent: {} },
        capeswapEmailOff: { alerts: true },
        capeswapLinks: {
          instagram: { handle: 'ann', url: 'x', code: 'CAPE-AAAAAA', status: 'approved' },
          reddit: { handle: 'ann_r', code: 'CAPE-BBBBBB', status: 'pending' },
        },
        premium: true,
      },
      privateData: { cart: [CLEAN] },
    },
    [BEA]: { metadata: { sellerStatus: 'gold' }, privateData: {} },
    [GONE]: { metadata: { capeswapCart: { seen: {} } }, privateData: {}, deleted: true },
  };
  const listings = {
    [REPORTED]: { metadata: { capeswapReports: reports, photoProof: { imageId: 'a' } } },
    [CLEAN]: { metadata: {} },
  };
  const posts = [];
  const copy = value => JSON.parse(JSON.stringify(value));
  const userOf = id => ({
    id,
    type: 'user',
    attributes: { deleted: !!users[id].deleted, profile: copy(users[id]) },
  });
  const listingOf = id => ({ id, type: 'listing', attributes: copy(listings[id]) });
  const getAsSaved = async (path, query) => {
    if (path === 'users/query') {
      return { data: Object.keys(users).map(userOf), meta: { totalPages: 1 } };
    }
    if (path === 'users/show') {
      return { data: userOf(query.id) };
    }
    return path === 'listings/query'
      ? { data: Object.keys(listings).map(listingOf), meta: { totalPages: 1 } }
      : { data: listingOf(query.id) };
  };
  const client = {
    getAsSaved,
    get: async (path, query) => openAnswer(env, await getAsSaved(path, query)),
    post: async (path, asked) => {
      const isUser = path === 'users/update_profile';
      const body = isUser ? asked : sealListingUpdate(env, asked);
      (isUser ? expectMemberNotesPrivate : expectListingNotesPrivate)(body, ['scam', 'ann_r']);
      posts.push({ path, id: body.id });
      const saved = isUser ? users[body.id] : listings[body.id];
      ['metadata', 'privateData'].forEach(place => {
        Object.entries(body[place] || {}).forEach(([key, value]) => {
          saved[place] = { ...saved[place], [key]: value };
          if (value === null) {
            delete saved[place][key];
          }
        });
      });
      return { data: {} };
    },
  };
  return { client, users, listings, posts, userOf };
};

describe('CapeSwap private notes: the move', () => {
  it('takes every note out of public, once, and changes nothing else', async () => {
    const w = world();
    expect(await moveNotesOnce({ client: w.client, env })).toEqual({
      found: 2,
      moved: 2,
      failed: 0,
    });
    expect(w.posts.map(p => p.id)).toEqual([ANN, REPORTED]);
    const { metadata, privateData } = w.users[ANN];
    expect(metadata.premium).toBe(true);
    expect(metadata.capeswapLinks).toEqual({
      instagram: { handle: 'ann', url: 'x', status: 'approved' },
    });
    expect(JSON.stringify(metadata)).not.toMatch(/capeswapCart|capeswapEmailOff|ann_r|CAPE-/);
    expect(privateData).toMatchObject({
      cart: [CLEAN],
      capeswapEmailOff: { alerts: true },
      capeswapLinkRequests: { reddit: { handle: 'ann_r', status: 'pending' } },
    });
    expect(readNote(w.userOf(ANN), 'capeswapCart', env).value.seen).toHaveProperty(CLEAN);
    expect(JSON.stringify(w.listings[REPORTED].metadata)).not.toMatch(/scam|capeswapReports/);
    const shown = await w.client.get('listings/show', { id: REPORTED });
    expect(shown.data.attributes.metadata).toEqual({
      capeswapReports: reports,
      photoProof: { imageId: 'a' },
    });

    expect(await moveNotesOnce({ client: w.client, env })).toEqual({
      found: 0,
      moved: 0,
      failed: 0,
    });
    expect(w.posts).toHaveLength(2);
  });

  it('goes on after a failed write, looks again until nothing is left, and logs counts only', async () => {
    const w = world();
    const { post } = w.client;
    let failures = 1;
    w.client.post = async (path, body) => {
      if (failures > 0) {
        failures -= 1;
        throw new Error('down');
      }
      return post(path, body);
    };
    const log = jest.fn();
    const wait = jest.fn(async () => {});
    const options = { client: w.client, env, log, wait, lookOnce: moveNotesOnce };
    expect(await moveAll(options)).toBe(true);
    expect(log.mock.calls.map(([entry]) => entry)).toEqual([
      { event: 'look', look: 1, found: 2, moved: 1, failed: 1 },
      { event: 'look', look: 2, found: 1, moved: 1, failed: 0 },
      { event: 'look', look: 3, found: 0, moved: 0, failed: 0 },
    ]);
    expect(wait).toHaveBeenCalledTimes(2);

    w.client.getAsSaved = async () => {
      throw new Error('down');
    };
    w.client.get = w.client.getAsSaved;
    log.mockClear();
    expect(await moveAll(options)).toBe(false);
    expect(log).toHaveBeenCalledTimes(MAX_LOOKS + 1);
  });
});
