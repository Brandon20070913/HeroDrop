/**
 * CapeSwap creator codes (22 features, 28): making, removing and listing codes.
 */
const store = require('./creatorStore');
const { expectMemberNotesPrivate } = require('../capeswapPrivate/publicTestHelpers');

const CREATOR = '6b126070-7743-46ae-ae02-e562907cb120';
const OTHER = '6b126070-0000-4000-8000-00000000000c';
const now = new Date('2026-12-15T20:00:00Z');

// The server's own secret, for the check codes (capeswapPrivate/memberNotes.js)
const secretBefore = process.env.SHARETRIBE_INTEGRATION_CLIENT_SECRET;
beforeAll(() => {
  process.env.SHARETRIBE_INTEGRATION_CLIENT_SECRET = 'test-secret';
});
afterAll(() => {
  if (secretBefore === undefined) {
    delete process.env.SHARETRIBE_INTEGRATION_CLIENT_SECRET;
  } else {
    process.env.SHARETRIBE_INTEGRATION_CLIENT_SECRET = secretBefore;
  }
});

// Keeps users' data like Sharetribe does (a save replaces the top-level keys it names)
const fakeClient = (users = {}) => {
  const metadata = JSON.parse(JSON.stringify(users));
  const privateData = {};
  const posts = [];
  return {
    metadata,
    privateData,
    posts,
    get: async (path, query) => {
      if (!(query.id in metadata)) {
        const error = new Error('not found');
        error.status = 404;
        throw error;
      }
      const banned = metadata[query.id].banned === true;
      return {
        data: {
          id: query.id,
          attributes: {
            banned,
            profile: {
              displayName: 'Cape Fan',
              metadata: metadata[query.id],
              privateData: privateData[query.id] || {},
            },
          },
        },
      };
    },
    post: async (path, body) => {
      posts.push({ path, body });
      expectMemberNotesPrivate(body, ['CAPEFAN', 'creditCents']);
      metadata[body.id] = { ...(metadata[body.id] || {}), ...body.metadata };
      privateData[body.id] = { ...(privateData[body.id] || {}), ...body.privateData };
      return { data: {} };
    },
  };
};

const fakeKeeper = (value = null) => {
  const notes = { [store.CODES_KEY]: value };
  return {
    notes,
    read: async key => (notes[key] === undefined ? null : notes[key]),
    update: async (key, change) => {
      const next = await change(notes[key] === undefined ? null : notes[key]);
      if (next !== undefined) {
        notes[key] = next;
      }
      return notes[key];
    },
  };
};

const make = (client, keeper, extra = {}) =>
  store.createCode({
    client,
    keeper,
    code: ' capefan ',
    creatorId: CREATOR,
    creditCents: 700,
    reservedCode: 'GRANDOPENING',
    now,
    ...extra,
  });

describe('CapeSwap creator codes: making a code', () => {
  it('saves the code in the admin notebook and on the creator’s own page', async () => {
    const client = fakeClient({ [CREATOR]: {} });
    const keeper = fakeKeeper();
    expect(await make(client, keeper)).toEqual({ ok: true, code: 'CAPEFAN', name: 'Cape Fan' });
    expect(keeper.notes[store.CODES_KEY].codes).toEqual({
      CAPEFAN: { u: CREATOR, c: 700, n: 'Cape Fan', at: now.toISOString() },
    });
    expect(client.privateData[CREATOR].capeswapCreator).toEqual({ codes: ['CAPEFAN'], pending: 0 });
    expect(await store.findCode(keeper, 'capefan')).toEqual({
      code: 'CAPEFAN',
      creatorId: CREATOR,
      creditCents: 700,
    });
  });

  it('keeps what the creator already earned', async () => {
    const earned = { codes: ['OLD'], uses: 2, creditCents: 1000, pendingIds: ['a'], pending: 1 };
    const client = fakeClient({ [CREATOR]: { capeswapCreator: earned } });
    await make(client, fakeKeeper());
    expect(client.privateData[CREATOR].capeswapCreator).toEqual({
      ...earned,
      codes: ['OLD', 'CAPEFAN'],
    });
  });

  it('refuses what breaks the rules, and saves nothing then', async () => {
    const client = fakeClient({ [CREATOR]: {}, [OTHER]: { banned: true } });
    const keeper = fakeKeeper();
    const error = async extra => (await make(client, keeper, extra)).error;
    expect(await error({ code: 'ab' })).toBe('text');
    expect(await error({ code: 'CAPE FAN-1' })).toBe('text');
    expect(await error({ code: 'grandopening' })).toBe('reserved');
    expect(await error({ creatorId: 'someone' })).toBe('creator');
    expect(await error({ creatorId: '6b126070-0000-4000-8000-0000000000ff' })).toBe('creator');
    expect(await error({ creatorId: OTHER })).toBe('creator');
    expect(await error({ creditCents: -1 })).toBe('credit');
    expect(await error({ creditCents: 5001 })).toBe('credit');
    expect(await error({ creditCents: 7.5 })).toBe('credit');
    expect(await error({ client: null })).toBe('setup-needed');
    expect(keeper.notes[store.CODES_KEY]).toBe(null);
    expect(client.posts).toHaveLength(0);
  });

  it('refuses a code that exists, and one more than the most allowed', async () => {
    const client = fakeClient({ [CREATOR]: {} });
    const keeper = fakeKeeper();
    await make(client, keeper);
    expect((await make(client, keeper)).error).toBe('taken');
    const settings = { ...require('../../../src/config/configFeatures22'), creatorMaxCodes: 1 };
    expect((await make(client, keeper, { code: 'SECOND', settings })).error).toBe('max');
  });
});

describe('CapeSwap creator codes: numbers a creator changed', () => {
  // Members can write their own private data, and the credit is money
  it('are not used: the server reads them back from the admin notebook', async () => {
    const client = fakeClient({ [CREATOR]: {} });
    const keeper = fakeKeeper();
    await make(client, keeper);
    const count = saved => ({ uses: saved.uses + 1, creditCents: saved.creditCents + 700 });
    const { totals } = await store.saveCreator(client, CREATOR, count, { keeper });
    await store.copyTotals(keeper, CREATOR, totals);

    client.privateData[CREATOR].capeswapCreator.creditCents = 999900;
    const next = await store.saveCreator(client, CREATOR, count, { keeper });
    expect(next.totals).toEqual({ codes: ['CAPEFAN'], uses: 2, creditCents: 1400, pending: 0 });

    delete client.privateData[CREATOR].capeswapCreator;
    const last = await store.saveCreator(client, CREATOR, () => null, { keeper });
    expect(last.totals.creditCents).toBe(700);
  });
});

describe('CapeSwap creator codes: removing and listing', () => {
  it('takes the code away and leaves the creator’s numbers', async () => {
    const client = fakeClient({ [CREATOR]: {} });
    const keeper = fakeKeeper();
    await make(client, keeper);
    await store.saveCreator(client, CREATOR, () => ({ uses: 3, creditCents: 2100 }));
    expect(await store.removeCode({ client, keeper, code: 'capefan' })).toEqual({ ok: true });
    expect(await store.findCode(keeper, 'CAPEFAN')).toBe(null);
    expect(client.privateData[CREATOR].capeswapCreator).toEqual({
      codes: [],
      uses: 3,
      creditCents: 2100,
      pending: 0,
    });
    // Removing it again changes nothing
    const writes = client.posts.length;
    expect(await store.removeCode({ client, keeper, code: 'capefan' })).toEqual({ ok: true });
    expect(client.posts).toHaveLength(writes);
  });

  it('lists every code with its creator’s numbers, newest first', async () => {
    const client = fakeClient({ [CREATOR]: {}, [OTHER]: {} });
    const keeper = fakeKeeper();
    await make(client, keeper);
    await make(client, keeper, {
      code: 'NEWER',
      creatorId: OTHER,
      creditCents: 0,
      now: new Date('2026-12-16T20:00:00Z'),
    });
    await store.copyTotals(keeper, CREATOR, { uses: 2, creditCents: 1400, pending: 1 });
    const before = JSON.stringify(keeper.notes);
    // The same numbers again are not saved again
    await store.copyTotals(keeper, CREATOR, { uses: 2, creditCents: 1400, pending: 1 });
    expect(JSON.stringify(keeper.notes)).toBe(before);
    expect(await store.listCodes(keeper)).toEqual([
      {
        code: 'NEWER',
        creatorId: OTHER,
        name: 'Cape Fan',
        creditCents: 0,
        at: '2026-12-16T20:00:00.000Z',
        uses: 0,
        earnedCents: 0,
        pending: 0,
      },
      {
        code: 'CAPEFAN',
        creatorId: CREATOR,
        name: 'Cape Fan',
        creditCents: 700,
        at: now.toISOString(),
        uses: 2,
        earnedCents: 1400,
        pending: 1,
      },
    ]);
    expect(await store.listCodes(null)).toEqual([]);
  });
});
