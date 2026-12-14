// Launch basics, Build 2: the "Certificate duplicates" queue on /admin/review and the rule that
// keeps a held listing closed (capeswapFirsts/reviewQueues.js, capeswapReview/flags.js)
const queues = require('../capeswapFirsts/reviewQueues');
const flags = require('../capeswapReview/flags');

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';

const listing = (id, metadata, extra = {}) => ({
  id: { uuid: id },
  type: 'listing',
  attributes: {
    title: `Listing ${id}`,
    state: 'closed',
    metadata,
    publicData: { gradingCompany: 'cgc', gradeScore: '9.8', certNumber: '4363925001' },
    ...extra,
  },
  relationships: { images: { data: [] }, author: { data: { id: { uuid: 'u1' } } } },
});

const fakeClient = listings => {
  const posts = [];
  return {
    posts,
    get: jest.fn(async (path, query) => {
      if (path === 'listings/query') {
        return { data: listings, included: [], meta: { totalPages: 1 } };
      }
      if (path === 'listings/show') {
        return { data: listings.find(l => l.id.uuid === query.id) };
      }
      return { data: [], included: [], meta: { totalPages: 1 } };
    }),
    post: jest.fn(async (path, body) => {
      posts.push({ path, body });
      return { data: {} };
    }),
  };
};

const pending = otherListingId => ({
  certReview: {
    status: 'pending',
    otherListingId,
    key: 'cgc:4363925001',
    closedByReview: true,
    at: '2026-12-13T10:00:00.000Z',
  },
});

describe('Launch basics, Build 2: Certificate duplicates', () => {
  const saved = process.env.LAUNCH_CERT_CHECK_ENABLED;
  afterEach(() => {
    if (saved === undefined) {
      delete process.env.LAUNCH_CERT_CHECK_ENABLED;
    } else {
      process.env.LAUNCH_CERT_CHECK_ENABLED = saved;
    }
    queues.clearCacheForTests();
  });

  it('is off, and lists nothing, while Build 2 is off', async () => {
    delete process.env.LAUNCH_CERT_CHECK_ENABLED;
    expect(queues.queueOn('certs')).toBe(false);
    const value = await queues.listQueues(fakeClient([listing(A, pending(B))]));
    expect(value.on).not.toContain('certs');
    expect(value.certs).toEqual([]);
  });

  it('lists each held listing next to the other one, with the company and number', async () => {
    process.env.LAUNCH_CERT_CHECK_ENABLED = 'true';
    expect(queues.queueOn('certs')).toBe(true);
    const value = await queues.listQueues(
      fakeClient([listing(A, pending(B)), listing(B, pending(A))])
    );
    expect(value.on).toContain('certs');
    expect(value.certs.map(row => [row.id, row.other.id]).sort()).toEqual([[A, B], [B, A]]);
    expect(value.certs[0].listing).toMatchObject({
      gradingCompany: 'cgc',
      certNumber: '4363925001',
    });
  });

  it('opens a listing again on approve, keeps it closed with a reason on reject', async () => {
    process.env.LAUNCH_CERT_CHECK_ENABLED = 'true';
    const client = fakeClient([listing(A, pending(B))]);
    const now = new Date('2026-12-14T09:00:00.000Z');
    expect(await queues.decide({ client, queue: 'certs', id: A, action: 'approve', now })).toEqual({
      ok: true,
    });
    expect(client.posts.map(p => p.path)).toEqual(['listings/update', 'listings/open']);
    expect(client.posts[0].body.metadata.certReview).toMatchObject({
      status: 'approved',
      otherListingId: B,
      decidedAt: '2026-12-14T09:00:00.000Z',
    });

    const client2 = fakeClient([listing(A, pending(B))]);
    await queues.decide({
      client: client2,
      queue: 'certs',
      id: A,
      action: 'reject',
      reason: 'The same slab as the other listing',
      now,
    });
    expect(client2.posts.map(p => p.path)).toEqual(['listings/update']);
    expect(client2.posts[0].body.metadata.certReview).toMatchObject({
      status: 'rejected',
      reason: 'The same slab as the other listing',
    });
  });

  it('refuses a listing that is not waiting', async () => {
    process.env.LAUNCH_CERT_CHECK_ENABLED = 'true';
    const client = fakeClient([listing(A, {})]);
    expect(await queues.decide({ client, queue: 'certs', id: A, action: 'approve' })).toEqual({
      ok: false,
      error: 'nothing-to-review',
    });
    expect(client.posts).toEqual([]);
  });

  it('keeps a held listing closed while it waits and after a reject, only while Build 2 is on', () => {
    process.env.LAUNCH_CERT_CHECK_ENABLED = 'true';
    expect(flags.mustStayClosed(pending(B))).toBe(true);
    expect(flags.mustStayClosed({ certReview: { status: 'rejected', closedByReview: true } })).toBe(
      true
    );
    expect(flags.mustStayClosed({ certReview: { status: 'approved', closedByReview: true } })).toBe(
      false
    );
    // Held while waiting for approval: it was never closed by the check
    expect(flags.mustStayClosed({ certReview: { status: 'pending', closedByReview: false } })).toBe(
      false
    );
    delete process.env.LAUNCH_CERT_CHECK_ENABLED;
    expect(flags.mustStayClosed(pending(B))).toBe(false);
  });
});
