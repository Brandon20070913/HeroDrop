/**
 * CapeSwap private notes on a listing: sealed on the way to Sharetribe, open for the server.
 */
const { createIntegrationClient } = require('../capeswapSellerStats/integrationClient');
const flags = require('../capeswapReview/flags');
const reviewStore = require('../capeswapReview/reviewStore');
const listingReports = require('../capeswapListingReports');
const { PUBLIC_PARTS, openAnswer, publicNotesOf, sealListingUpdate } = require('./listingNotes');
const { expectListingNotesPrivate } = require('./publicTestHelpers');

const env = { SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'test-secret' };
const ID = '6b20727c-0000-4000-8000-00000000000a';
const OTHER = '6b208245-0000-4000-8000-00000000000b';
const SELLER = '6b1260c9-5fc6-4123-ac37-32b8a7061aaa';
const BUYER = '6b126070-7743-46ae-ae02-e562907cb120';
const AT = '2026-12-20T20:00:00.000Z';

const listing = (metadata, id = ID) => ({ id, type: 'listing', attributes: { metadata } });
const sealed = (metadata, id = ID) => sealListingUpdate(env, { id, metadata });
const opened = (metadata, id = ID) =>
  openAnswer(env, { data: listing(metadata, id) }).data.attributes.metadata;

// One of each, with everything the server writes in them
const NOTES = {
  capeswapReports: { open: [{ reason: 'counterfeit', at: AT, by: 'abcd' }], decided: [] },
  capeswapReview: {
    state: 'open',
    flags: [{ kind: 'photo-reuse', reason: 'Looks the same', at: AT, otherListingId: OTHER }],
    closedByReview: true,
    openedAt: AT,
    approvedFlags: [{ kind: 'knockoff', words: ['bootleg'], at: AT }],
  },
  editionReview: {
    status: 'pending',
    otherListingId: OTHER,
    kind: 'duplicate',
    banned: true,
    closedByReview: true,
    at: AT,
  },
  certReview: { status: 'pending', otherListingId: OTHER, key: 'cgc-1', closedByReview: true },
  matureReview: { at: AT, reason: 'Looks grown-up' },
  photoProofPending: { imageId: 'img-1', date: '2026-12-20', at: AT, why: 'unsure', reason: 'No' },
};
const WORDS = [OTHER, AT, 'counterfeit', 'photo-reuse', 'same', 'bootleg', 'banned', 'grown'];

describe('CapeSwap private notes on a listing', () => {
  it('are sealed: everyone can read only what the page needs', () => {
    expect(Object.keys(NOTES).sort()).toEqual(Object.keys(PUBLIC_PARTS).sort());
    const body = sealed(NOTES);
    expectListingNotesPrivate(body, [...WORDS, 'unsure', 'cgc', 'abcd', 'duplicate']);
    expect(body.metadata).toMatchObject({
      capeswapReports: null,
      capeswapReview: { state: 'open', closedByReview: true },
      editionReview: { status: 'pending', closedByReview: true },
      certReview: { status: 'pending', closedByReview: true },
      matureReview: null,
      photoProofPending: { imageId: 'img-1' },
    });
  });

  it('are whole again when the server reads them, wherever the listing is in the answer', () => {
    const { metadata } = sealed({ ...NOTES, photoProof: { imageId: 'img-0' } });
    const whole = { ...NOTES, photoProof: { imageId: 'img-0' } };
    expect(opened(metadata)).toEqual(whole);
    const answer = openAnswer(env, {
      data: [
        { id: 'e1', type: 'event', attributes: { resource: listing(metadata) } },
        { id: 'u1', type: 'user' },
      ],
      included: [listing(metadata)],
      meta: { totalPages: 1 },
    });
    expect(answer.data[0].attributes.resource.attributes.metadata).toEqual(whole);
    expect(answer.included[0].attributes.metadata).toEqual(whole);
    expect(answer.data[1]).toEqual({ id: 'u1', type: 'user' });
    expect(answer.meta).toEqual({ totalPages: 1 });
  });

  it('don’t open on another listing, with another secret, or after a change', () => {
    const { metadata } = sealed(NOTES);
    const publicPart = {
      capeswapReview: { state: 'open', closedByReview: true },
      editionReview: { status: 'pending', closedByReview: true },
      certReview: { status: 'pending', closedByReview: true },
      photoProofPending: { imageId: 'img-1' },
    };
    expect(opened(metadata, OTHER)).toMatchObject(publicPart);
    expect(opened(metadata, OTHER).capeswapReview).toEqual(publicPart.capeswapReview);
    const newSecret = { SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'another' };
    const read = openAnswer(newSecret, { data: listing(metadata) }).data.attributes.metadata;
    expect(read.capeswapReview).toEqual(publicPart.capeswapReview);
    // What is left still keeps the listing closed
    expect(flags.mustStayClosed({ capeswapReview: read.capeswapReview })).toBe(true);
    const changed = Object.keys(metadata).reduce(
      (all, key) => ({
        ...all,
        [key]: typeof metadata[key] === 'string' ? `${metadata[key].slice(0, -8)}AAAAAAA=` : null,
      }),
      {}
    );
    expect(opened(changed).capeswapReports).toBe(null);
  });

  it('look the same whether one person reported the listing or three', () => {
    const report = { reason: 'scam', at: AT, by: 'abcd' };
    const lengthFor = count => {
      const body = sealed({ capeswapReports: { open: Array(count).fill(report), decided: [] } });
      return Object.values(body.metadata).find(Boolean).length;
    };
    expect(lengthFor(1)).toBe(lengthFor(3));
  });

  it('leave nothing in public once the team approved the listing, and go away when cleared', () => {
    const done = sealed({
      capeswapReview: { state: 'approved', flags: [], closedByReview: false, decidedAt: AT },
      editionReview: { status: 'approved', otherListingId: OTHER },
    });
    expect(done.metadata).toMatchObject({ capeswapReview: null, editionReview: null });
    expect(opened(done.metadata).capeswapReview.state).toBe('approved');
    const cleared = sealed({ photoProofPending: null });
    expect(Object.values(cleared.metadata)).toEqual([null, null]);
  });

  it('tell the seller, and only the seller, why the team kept the listing closed', () => {
    const body = sealed({
      editionReview: { status: 'rejected', reason: 'Same photos.', closedByReview: true },
    });
    expect(body.privateData).toEqual({ editionReviewReason: 'Same photos.' });
    expectListingNotesPrivate(body, ['Same photos']);
    expect(sealed({ editionReview: null }).privateData).toEqual({ editionReviewReason: null });
  });

  it('say that a price is far below retail (anyone can see that), and no other kind', () => {
    const review = kind => ({ state: 'open', flags: [{ kind, reason: 'x', at: AT }] });
    expect(sealed({ capeswapReview: review('low-price') }).metadata.capeswapReview.flags).toEqual([
      { kind: 'low-price' },
    ]);
    expect(sealed({ capeswapReview: review('knockoff') }).metadata.capeswapReview).toEqual({
      state: 'open',
      closedByReview: false,
    });
  });

  it('leaves every other change as it is', () => {
    const body = { id: ID, metadata: { photoProof: { imageId: 'a' } } };
    expect(sealListingUpdate(env, body)).toBe(body);
    expect(sealListingUpdate(env, { id: ID, title: 'Ring' })).toEqual({ id: ID, title: 'Ring' });
  });

  it('uses what an older version wrote after the note was sealed', () => {
    const { metadata } = sealed({ capeswapReview: NOTES.capeswapReview });
    const newer = { state: 'kept-closed', closedByReview: true, flags: [], decisionReason: 'No' };
    expect(opened({ ...metadata, capeswapReview: newer }).capeswapReview).toEqual(newer);
  });
});

describe('CapeSwap private notes on a listing from before they were sealed', () => {
  it('are read as they are, and found by the move', () => {
    expect(opened(NOTES)).toEqual(NOTES);
    expect(publicNotesOf(listing({ ...NOTES, photoProof: {} }))).toEqual(NOTES);
    expect(publicNotesOf(listing(sealed(NOTES).metadata))).toBe(null);
    expect(publicNotesOf(listing({ photoProof: {} }))).toBe(null);
  });
});

// The whole way: the real client, the real reports and review code, and a pretend Sharetribe
describe('CapeSwap Integration API client: what Sharetribe gets', () => {
  const setUp = () => {
    const saved = { title: 'Ring', state: 'published', metadata: {}, privateData: {} };
    const sent = [];
    const answer = json => ({ ok: true, status: 200, json: async () => json });
    const resource = () => ({
      id: ID,
      type: 'listing',
      attributes: JSON.parse(JSON.stringify(saved)),
      relationships: { author: { data: { id: SELLER, type: 'user' } } },
    });
    const transport = async (url, { method, body }) => {
      if (url.includes('/auth/token')) {
        return answer({ access_token: 'tok', expires_in: 3600 });
      }
      if (method === 'GET') {
        const isQuery = url.includes('listings/query');
        return answer({ data: isQuery ? [resource()] : resource(), meta: { totalPages: 1 } });
      }
      const change = JSON.parse(body);
      sent.push(change);
      ['metadata', 'privateData'].forEach(place => {
        Object.entries(change[place] || {}).forEach(([key, value]) => {
          if (value === null) {
            delete saved[place][key];
          } else {
            saved[place][key] = value;
          }
        });
      });
      if (url.includes('listings/close')) {
        saved.state = 'closed';
      }
      return answer({ data: { id: ID, type: 'listing' } });
    };
    const client = createIntegrationClient({
      clientId: 'id',
      clientSecret: 'test-secret',
      transport,
      wait: async () => {},
    });
    return { client, saved, sent };
  };

  it('never shows that a listing was reported, or why', async () => {
    const { client, saved, sent } = setUp();
    listingReports.clearCacheForTests();
    const report = { client, listingId: ID, userId: BUYER, reason: 'counterfeit' };
    expect(await listingReports.addReport(report)).toEqual({ ok: true });
    expect(await listingReports.addReport(report)).toEqual({ ok: true, already: true });
    sent.forEach(body => expectListingNotesPrivate(body, ['counterfeit', BUYER]));
    expect(JSON.stringify(saved)).not.toMatch(/counterfeit|capeswapReports/);
    const { items } = await listingReports.listReports(client, { fresh: true });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ count: 1, people: 1, reasons: { counterfeit: 1 } });
    listingReports.clearCacheForTests();
  });

  it('never shows why a listing is being looked at, and the team still sees it', async () => {
    const { client, saved, sent } = setUp();
    reviewStore.clearCacheForTests();
    const flag = { kind: 'knockoff', reason: 'Looks like a bootleg', words: ['bootleg'] };
    await reviewStore.flagListing({ client, listingId: ID, flag, close: true });
    expect(saved.state).toBe('closed');
    expect(saved.metadata.capeswapReview).toEqual({ state: 'open', closedByReview: true });
    sent.forEach(body => expectListingNotesPrivate(body, ['bootleg', 'knockoff']));
    const { items } = await reviewStore.listForReview(client, { fresh: true });
    expect(items[0].review.flags[0]).toMatchObject(flag);
    await reviewStore.keepClosed({ client, listingId: ID, reason: 'Not official' });
    expect(saved.metadata.capeswapReview).toEqual({ state: 'kept-closed', closedByReview: true });
    expect(JSON.stringify(saved)).not.toMatch(/bootleg|knockoff|Not official/);
    // What Sharetribe really has can be read too, for the move
    const raw = await client.getAsSaved('listings/show', { id: ID });
    expect(raw.data.attributes.metadata).toEqual(saved.metadata);
    reviewStore.clearCacheForTests();
  });
});
