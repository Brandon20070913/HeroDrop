/**
 * Add all your photos at once: what the AI is sent and how its answer is read. Fake AI answers
 * only: no test calls Anthropic.
 */
const claudeClient = require('./claudeClient');
const { SETUP, fakeClaude } = require('./testHelpers');
const {
  draftsForAi,
  systemPrompt,
  matchSchema,
  checkMatchPhotos,
  matchGroup,
} = require('./photoMatch');
const { detailsLeft } = require('../../../src/util/capeswapPhotoCore');
const { makeJpeg } = require('../../../src/util/capeswapPhotoTestPhotos');

const KEY = 'fake-key-for-tests';

const listing = (uuid, title, extra = {}) => ({
  id: { uuid },
  type: 'ownListing',
  attributes: {
    title,
    state: 'draft',
    price: { amount: 79999, currency: 'USD' },
    publicData: {
      categoryLevel1: 'lego-sets',
      universe: 'star-wars',
      condition: 'new-sealed',
      ...extra,
    },
    privateData: {
      capeswapAi: {
        source: 'ebay',
        ebayItemNumber: '226011223344',
        ebayCustomLabel: 'LEGO-75192',
      },
    },
  },
});

const LISTINGS = [
  listing('draft-1', 'LEGO Star Wars Millennium Falcon 75192'),
  listing('draft-2', 'Hasbro Marvel Legends Spider-Man', {
    categoryLevel1: 'action-figures',
    universe: 'marvel',
  }),
];

const asJpeg = bytes => ({ mediaType: 'image/jpeg', data: Buffer.from(bytes).toString('base64') });
const decode = photo => Uint8Array.from(Buffer.from(photo.data, 'base64'));

describe('the drafts the AI chooses from', () => {
  it('have a short key, the title and the details, and nothing private', () => {
    const drafts = draftsForAi(LISTINGS, SETUP);
    expect(drafts).toEqual([
      {
        key: 'D1',
        id: 'draft-1',
        line: 'D1: LEGO Star Wars Millennium Falcon 75192 (LEGO sets; Universe: Star Wars)',
      },
      {
        key: 'D2',
        id: 'draft-2',
        line: 'D2: Hasbro Marvel Legends Spider-Man (Action figures; Universe: Marvel)',
      },
    ]);
    const sent = systemPrompt(drafts);
    // No price, no eBay numbers, no draft ids
    ['799', '226011223344', 'LEGO-75192', 'draft-1'].forEach(text =>
      expect(sent).not.toContain(text)
    );
  });

  it('let the AI answer only with a draft key or "none"', () => {
    const schema = matchSchema(draftsForAi(LISTINGS, SETUP));
    expect(schema.properties.draft.enum).toEqual(['D1', 'D2', 'none']);
    expect(schema.properties.confidence.enum).toEqual(['high', 'medium', 'low']);
  });
});

describe('the photos sent to the AI', () => {
  it('are one or two small JPEGs', () => {
    const small = asJpeg(makeJpeg({ exif: false }));
    expect(checkMatchPhotos([small])).toHaveLength(1);
    expect(checkMatchPhotos([small, small])).toHaveLength(2);
    expect(() => checkMatchPhotos([])).toThrow('bad-request');
    expect(() => checkMatchPhotos([small, small, small])).toThrow('bad-request');
    expect(() => checkMatchPhotos([{ ...small, mediaType: 'image/png' }])).toThrow('bad-request');
    expect(() => checkMatchPhotos([{ mediaType: 'image/jpeg', data: 'bm90IGEgcGhvdG8=' }])).toThrow(
      'bad-request'
    );
  });

  it('are never full size', () => {
    const big = asJpeg(makeJpeg({ exif: false, width: 4032, height: 3024 }));
    expect(() => checkMatchPhotos([big])).toThrow('bad-request');
    const justRight = asJpeg(makeJpeg({ exif: false, width: 512, height: 384 }));
    expect(checkMatchPhotos([justRight])).toHaveLength(1);
  });

  it('have no location or camera details left, even if the browser missed them', () => {
    const withDetails = makeJpeg({ exif: {}, xmp: true, comment: true, iptc: true });
    expect(detailsLeft(withDetails).length).toBeGreaterThan(0);
    const [checked] = checkMatchPhotos([asJpeg(withDetails)]);
    const bytes = decode(checked);
    expect(detailsLeft(bytes)).toEqual([]);
    const text = Buffer.from(bytes).toString('latin1');
    ['Exif', 'Test Camera 9', 'GPSLatitude', 'Example Street', 'Springfield'].forEach(word =>
      expect(text).not.toContain(word)
    );
  });
});

describe('asking the AI about one group', () => {
  const env = process.env;
  const drafts = draftsForAi(LISTINGS, SETUP);
  const system = systemPrompt(drafts);
  const schema = matchSchema(drafts);
  const photos = checkMatchPhotos([
    asJpeg(makeJpeg({ exif: {} })),
    asJpeg(makeJpeg({ exif: { gps: false } })),
  ]);
  let logSpy;

  beforeEach(() => {
    process.env = { ...env, ANTHROPIC_API_KEY: KEY };
    claudeClient.resetSiteCounterForTests();
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    process.env = env;
    claudeClient.setTransportForTests(null);
    jest.restoreAllMocks();
  });

  it('turns the key it answers into the draft', async () => {
    const fake = fakeClaude({ draft: 'D2', confidence: 'high', sameItem: true });
    claudeClient.setTransportForTests(fake.transport);
    await expect(matchGroup({ photos, drafts, system, schema })).resolves.toEqual({
      draftId: 'draft-2',
      confidence: 'high',
      sameItem: true,
    });

    // One call, two small photos, the drafts in the system part, only a matching question
    expect(fake.calls).toHaveLength(1);
    const { body } = fake.calls[0];
    const blocks = body.messages[0].content;
    expect(blocks.filter(b => b.type === 'image')).toHaveLength(2);
    expect(blocks.find(b => b.type === 'text').text).toBe('Which draft do these two photos show?');
    expect(JSON.stringify(body.system)).toContain('D2: Hasbro Marvel Legends Spider-Man');
    blocks
      .filter(b => b.type === 'image')
      .forEach(b => {
        const bytes = Uint8Array.from(Buffer.from(b.source.data, 'base64'));
        expect(detailsLeft(bytes)).toEqual([]);
      });
  });

  it('logs the size of the call and nothing about the seller or the drafts', async () => {
    claudeClient.setTransportForTests(
      fakeClaude({ draft: 'D1', confidence: 'medium', sameItem: true }).transport
    );
    await matchGroup({ photos, drafts, system, schema });
    const logged = logSpy.mock.calls.map(args => args.join(' ')).join('\n');
    expect(logged).toContain('[capeswap-ai]');
    expect(logged).toContain('"feature":"photo-match"');
    expect(logged).toContain('"images":2');
    expect(logged).toContain('"requestKB"');
    ['Millennium', 'Spider-Man', 'draft-1', 'draft-2', KEY].forEach(text =>
      expect(logged).not.toContain(text)
    );
  });

  it('reads "none" as no draft', async () => {
    claudeClient.setTransportForTests(
      fakeClaude({ draft: 'none', confidence: 'high', sameItem: true }).transport
    );
    await expect(matchGroup({ photos, drafts, system, schema })).resolves.toEqual({
      draftId: null,
      confidence: null,
      sameItem: true,
    });
  });

  it('says when the two photos show different items', async () => {
    claudeClient.setTransportForTests(
      fakeClaude({ draft: 'D1', confidence: 'low', sameItem: false }).transport
    );
    const answer = await matchGroup({ photos, drafts, system, schema });
    expect(answer).toMatchObject({ draftId: 'draft-1', confidence: 'low', sameItem: false });
  });

  it('passes on a failure, so the photos go to Unsorted', async () => {
    claudeClient.setTransportForTests(fakeClaude('x', { status: 500 }).transport);
    await expect(matchGroup({ photos, drafts, system, schema })).rejects.toBeInstanceOf(
      claudeClient.AiError
    );
  });
});
