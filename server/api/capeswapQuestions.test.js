/**
 * Trust rebuild (1-6): the public questions and answers routes, with a fake Sharetribe that
 * keeps what was saved (so "after a refresh" is the next read).
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const { setIntegrationClientForTests } = require('../api-util/capeswapIntegration');
const { clearCacheForTests: clearBlocks } = require('../api-util/capeswapSafety/blocks');
const settings = require('../../src/config/configCapeSwapTrust');
const core = require('../../src/util/capeswapQuestionsCore');
const { ask, answer, askers, clearForTests } = require('./capeswapQuestions');

const LISTING = '00000000-0000-4000-8000-0000000000a1';
const SELLER = '00000000-0000-4000-8000-00000000005e';
const NOW = new Date('2026-12-10T12:00:00.000Z');
let count = 0;
const newMember = () => {
  count += 1;
  return `00000000-0000-4000-8000-${`${count}`.padStart(12, 'b')}`;
};

const fakeRes = () => {
  const res = { statusCode: null, body: null };
  res.status = code => {
    res.statusCode = code;
    return res;
  };
  res.set = () => res;
  res.json = body => {
    res.body = body;
    return res;
  };
  res.end = () => res;
  return res;
};

const wait = ms =>
  new Promise(resolve => {
    setTimeout(resolve, ms);
  });

// One listing and a few members. listings/update merges top-level keys, as Sharetribe does.
const fakeSharetribe = ({
  state = 'published',
  metadata = {},
  privateData = {},
  users = {},
} = {}) => {
  const listing = { state, metadata: { ...metadata }, privateData: { ...privateData } };
  const posts = [];
  return {
    listing,
    posts,
    get: jest.fn(async (path, params) => {
      await wait(2);
      if (path === 'listings/show') {
        return {
          data: {
            id: { uuid: LISTING },
            type: 'listing',
            attributes: {
              title: 'Amazing Fantasy 15',
              state: listing.state,
              metadata: listing.metadata,
              privateData: listing.privateData,
            },
            relationships: { author: { data: { id: { uuid: SELLER }, type: 'user' } } },
          },
        };
      }
      if (path === 'users/show') {
        const user = users[params.id];
        return { data: user ? { id: { uuid: params.id }, type: 'user', attributes: user } : null };
      }
      throw new Error(`unexpected ${path}`);
    }),
    post: jest.fn(async (path, body) => {
      await wait(2);
      posts.push({ path, body });
      if (path === 'listings/update') {
        listing.metadata = { ...listing.metadata, ...(body.metadata || {}) };
        listing.privateData = { ...listing.privateData, ...(body.privateData || {}) };
      }
      return { data: {} };
    }),
  };
};

const signedIn = (userId, { blocked = [] } = {}) => {
  requireUser.mockImplementationOnce(async () => ({
    sdk: {},
    userId,
    isAdmin: false,
    user: {
      id: { uuid: userId },
      attributes: { profile: { privateData: blocked.length ? { capeswapBlocked: blocked } : {} } },
    },
  }));
};

const signedOut = () => {
  requireUser.mockImplementationOnce(async (req, res) => {
    res.status(401).json({ ok: false, error: 'login' });
    return null;
  });
};

const call = async (handler, req, now = NOW) => {
  const res = fakeRes();
  await handler(req, res, { now });
  return res;
};

const asking = (userId, question) => {
  signedIn(userId);
  return call(ask, { body: { listingId: LISTING, question } });
};

const sellerUser = {
  profile: { displayName: 'vaultkid', privateData: {} },
  email: 'seller@example.com',
};

let saved;
beforeAll(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  saved = settings.switches.publicQuestions;
  settings.switches.publicQuestions = true;
});
afterAll(() => {
  console.log.mockRestore();
  settings.switches.publicQuestions = saved;
  setIntegrationClientForTests(null);
});
beforeEach(() => {
  clearForTests();
  clearBlocks();
});
afterEach(() => {
  requireUser.mockReset();
  delete process.env.CAPESWAP_EMAIL_PROVIDER;
});

describe('asking', () => {
  it('saves the question in the listing metadata and who asked in private data', async () => {
    const sharetribe = fakeSharetribe({ users: { [SELLER]: sellerUser } });
    setIntegrationClientForTests(sharetribe);
    const buyer = newMember();
    const res = await asking(buyer, '  Is the spine stress visible from the front?  ');
    expect(res.statusCode).toBe(200);
    expect(res.body.hidden).toBe(false);
    expect(res.body.questions).toEqual([
      {
        id: res.body.id,
        question: 'Is the spine stress visible from the front?',
        askedAt: NOW.toISOString(),
        answer: null,
        answeredAt: null,
      },
    ]);
    // Still there on the next read ("after a refresh")
    expect(core.questionsOf(sharetribe.listing.metadata)).toEqual(res.body.questions);
    expect(sharetribe.listing.privateData[core.ASKERS_KEY]).toEqual({ [res.body.id]: buyer });
    // Who asked is never in the public data
    expect(JSON.stringify(sharetribe.listing.metadata)).not.toContain(buyer);
  });

  it('hides contact details before saving', async () => {
    const sharetribe = fakeSharetribe({ users: { [SELLER]: sellerUser } });
    setIntegrationClientForTests(sharetribe);
    const res = await asking(newMember(), 'Is it bagged? Email me fan99@gmail.com or 555-123-4567');
    expect(res.statusCode).toBe(200);
    expect(res.body.hidden).toBe(true);
    const savedText = JSON.stringify(sharetribe.listing);
    expect(savedText).not.toContain('fan99');
    expect(savedText).not.toContain('4567');
    expect(res.body.questions[0].question).toBe(`Is it bagged? ${core.HIDDEN}`);
  });

  it('refuses a question that is only contact details', async () => {
    setIntegrationClientForTests(fakeSharetribe());
    const res = await asking(newMember(), 'fan99@gmail.com / 555 123 4567');
    expect(res.statusCode).toBe(400);
    expect(res.body.reason).toBe('only-contact');
  });

  it('needs a signed-in member', async () => {
    const sharetribe = fakeSharetribe();
    setIntegrationClientForTests(sharetribe);
    signedOut();
    const res = await call(ask, { body: { listingId: LISTING, question: 'Is it signed?' } });
    expect(res.statusCode).toBe(401);
    expect(sharetribe.posts).toEqual([]);
  });

  it('the seller can not ask on their own listing', async () => {
    const sharetribe = fakeSharetribe();
    setIntegrationClientForTests(sharetribe);
    const res = await asking(SELLER, 'Is it signed?');
    expect(res.statusCode).toBe(403);
    expect(res.body.reason).toBe('own-listing');
    expect(sharetribe.posts).toEqual([]);
  });

  it('a member the seller blocked can not ask, nor one who blocked the seller', async () => {
    const buyer = newMember();
    const sharetribe = fakeSharetribe({
      users: { [SELLER]: { profile: { privateData: { capeswapBlocked: [buyer] } } } },
    });
    setIntegrationClientForTests(sharetribe);
    const res = await asking(buyer, 'Is it signed?');
    expect(res.statusCode).toBe(403);
    expect(res.body.reason).toBe('blocked');

    const other = newMember();
    signedIn(other, { blocked: [SELLER] });
    const res2 = await call(ask, { body: { listingId: LISTING, question: 'Is it signed?' } });
    expect(res2.statusCode).toBe(403);
    expect(sharetribe.posts).toEqual([]);
  });

  it('only on a published listing', async () => {
    setIntegrationClientForTests(fakeSharetribe({ state: 'closed' }));
    const res = await asking(newMember(), 'Is it signed?');
    expect(res.statusCode).toBe(409);
    expect(res.body.reason).toBe('not-open');
  });

  it('two questions at the same moment are both kept', async () => {
    const sharetribe = fakeSharetribe({ users: { [SELLER]: sellerUser } });
    setIntegrationClientForTests(sharetribe);
    const [a, b] = await Promise.all([
      asking(newMember(), 'First question?'),
      asking(newMember(), 'Second question?'),
    ]);
    expect(a.statusCode).toBe(200);
    expect(b.statusCode).toBe(200);
    expect(
      core
        .questionsOf(sharetribe.listing.metadata)
        .map(q => q.question)
        .sort()
    ).toEqual(['First question?', 'Second question?']);
    expect(Object.keys(sharetribe.listing.privateData[core.ASKERS_KEY])).toHaveLength(2);
  });

  it('emails the seller once an email service is set up', async () => {
    process.env.CAPESWAP_EMAIL_PROVIDER = 'log';
    const sharetribe = fakeSharetribe({ users: { [SELLER]: sellerUser } });
    setIntegrationClientForTests(sharetribe);
    const res = await asking(newMember(), 'Is it signed?');
    expect(res.statusCode).toBe(200);
    expect(sharetribe.get).toHaveBeenCalledWith('users/show', { id: SELLER });
    const logged = console.log.mock.calls.map(args => args[0]).join('\n');
    expect(logged).toContain('"emailed":"sent"');
    expect(logged).not.toContain('seller@example.com');
  });

  it('answers 404 while the switch is off', async () => {
    settings.switches.publicQuestions = false;
    try {
      setIntegrationClientForTests(fakeSharetribe());
      const res = await asking(newMember(), 'Is it signed?');
      expect(res.statusCode).toBe(404);
    } finally {
      settings.switches.publicQuestions = true;
    }
  });
});

describe('answering', () => {
  const QID = 'q000000000001';
  const waiting = () => ({
    [core.QUESTIONS_KEY]: [{ id: QID, q: 'Is it signed?', at: '2026-12-09T10:00:00.000Z' }],
  });
  const answering = (userId, text) => {
    signedIn(userId);
    return call(answer, { body: { listingId: LISTING, questionId: QID, answer: text } });
  };

  it('only the seller can answer', async () => {
    const sharetribe = fakeSharetribe({ metadata: waiting() });
    setIntegrationClientForTests(sharetribe);
    const res = await answering(newMember(), 'Yes, it is.');
    expect(res.statusCode).toBe(403);
    expect(res.body.reason).toBe('not-seller');
    expect(sharetribe.posts).toEqual([]);
  });

  it("saves the seller's answer, with contact details hidden, and only once", async () => {
    const sharetribe = fakeSharetribe({ metadata: waiting() });
    setIntegrationClientForTests(sharetribe);
    const res = await answering(SELLER, 'Yes. More photos at www.myshop.net');
    expect(res.statusCode).toBe(200);
    expect(res.body.hidden).toBe(true);
    const [item] = core.questionsOf(sharetribe.listing.metadata);
    expect(item.answer).toBe(`Yes. More photos at ${core.HIDDEN}`);
    expect(item.answeredAt).toBe(NOW.toISOString());
    // Answers never touch who asked
    expect(sharetribe.posts[0].body.privateData).toBeUndefined();

    const again = await answering(SELLER, 'Changed my mind');
    expect(again.statusCode).toBe(409);
    expect(again.body.reason).toBe('answered');
  });

  it('a question that is not there', async () => {
    setIntegrationClientForTests(fakeSharetribe());
    const res = await answering(SELLER, 'Yes');
    expect(res.statusCode).toBe(404);
  });
});

describe('who asked', () => {
  const Q1 = 'q000000000001';
  const Q2 = 'q000000000002';

  it('only the seller sees who asked, with buyer badges held and nothing else', async () => {
    const buyer = newMember();
    const sharetribe = fakeSharetribe({
      metadata: {
        [core.QUESTIONS_KEY]: [
          { id: Q1, q: 'Signed?', at: '2026-12-09T10:00:00.000Z' },
          { id: Q2, q: 'Boxed?', at: '2026-12-09T11:00:00.000Z' },
        ],
      },
      privateData: { [core.ASKERS_KEY]: { [Q1]: buyer, [Q2]: buyer } },
      users: {
        [buyer]: {
          email: 'buyer@example.com',
          profile: {
            displayName: 'panelpal',
            metadata: { buyerBadges: { 'good-citizen': true, completionist: false } },
          },
        },
      },
    });
    setIntegrationClientForTests(sharetribe);
    const savedBadges = settings.switches.buyerBadges;
    settings.switches.buyerBadges = true;
    try {
      signedIn(newMember());
      const notSeller = await call(askers, { query: { listingId: LISTING } }, NOW.getTime());
      expect(notSeller.statusCode).toBe(403);

      signedIn(SELLER);
      const res = await call(askers, { query: { listingId: LISTING } }, NOW.getTime());
      expect(res.statusCode).toBe(200);
      const person = { id: buyer, name: 'panelpal', buyerBadges: { 'good-citizen': true } };
      expect(res.body.askers).toEqual({ [Q1]: person, [Q2]: person });
      expect(JSON.stringify(res.body)).not.toContain('buyer@example.com');
      // One read for the member who asked twice
      expect(sharetribe.get.mock.calls.filter(([path]) => path === 'users/show')).toHaveLength(1);
    } finally {
      settings.switches.buyerBadges = savedBadges;
    }
  });
});
