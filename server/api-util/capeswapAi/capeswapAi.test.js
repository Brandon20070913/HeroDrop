/**
 * CapeSwap AI features: the shared parts and Snap and list. Fake AI answers only.
 */
const settings = require('./settings');
const { createLimiter, visitorKey } = require('./limits');
const textGuards = require('./textGuards');
const {
  buildSetup,
  cleanFieldValue,
  fieldAppliesTo,
  describeSetupForAi,
} = require('./marketplaceSetup');
const { allowedStatus } = require('./universes');
const claudeClient = require('./claudeClient');
const { checkPhotos, toSuggestion, snapAndList } = require('./snap');
const { SETUP, fakeClaude } = require('./testHelpers');

const KEY = 'fake-key-for-tests';

describe('on/off switches', () => {
  it('are all off without a key, even when switched on', () => {
    const env = {
      AI_SNAP_ENABLED: 'true',
      AI_IMPORT_ENABLED: 'true',
      AI_ASK_ENABLED: 'true',
      AI_PHOTO_MATCH_ENABLED: 'true',
    };
    expect(settings.featureSwitches(env)).toMatchObject({
      snap: false,
      import: false,
      ask: false,
      photoMatch: false,
    });
  });

  it('turn on only with the word true', () => {
    const env = {
      ANTHROPIC_API_KEY: KEY,
      AI_SNAP_ENABLED: ' TRUE ',
      AI_IMPORT_ENABLED: 'yes',
      AI_ASK_ENABLED: '',
      AI_PHOTO_MATCH_ENABLED: 'true',
    };
    expect(settings.featureSwitches(env)).toMatchObject({
      snap: true,
      import: false,
      ask: false,
      photoMatch: true,
    });
    expect(settings.isFeatureOn('snap', env)).toBe(true);
    expect(settings.isFeatureOn('ask', env)).toBe(false);
  });

  it('are off when the variables are missing', () => {
    const switches = settings.featureSwitches({ ANTHROPIC_API_KEY: KEY });
    // The 4 first features, the 20 one-tap features, the price estimate (fix #37) and the
    // collector fact tag suggestions (22 features, 21)
    expect(Object.keys(switches)).toHaveLength(26);
    expect(Object.values(switches).every(on => on === false)).toBe(true);
  });

  it('use one model setting, which AI_MODEL can change', () => {
    expect(settings.model({})).toBe(settings.DEFAULT_MODEL);
    expect(settings.model({ AI_MODEL: ' claude-sonnet-5-5 ' })).toBe('claude-sonnet-5-5');
  });
});

describe('usage limits', () => {
  it('stop at the daily number and start again the next day', () => {
    let now = Date.parse('2026-12-06T10:00:00Z');
    const limiter = createLimiter({ perDay: 2, now: () => now });
    expect(limiter.take('user:a').ok).toBe(true);
    now += 120000;
    expect(limiter.take('user:a').ok).toBe(true);
    now += 120000;
    const third = limiter.take('user:a');
    expect(third).toMatchObject({ ok: false, reason: 'day' });
    expect(third.retryAfterSeconds).toBeGreaterThan(0);
    // Someone else is not affected
    expect(limiter.take('user:b').ok).toBe(true);
    // Next day
    now = Date.parse('2026-12-07T00:00:01Z');
    expect(limiter.take('user:a').ok).toBe(true);
  });

  it('stop at the per-minute number, then allow again a minute later', () => {
    let now = Date.parse('2026-12-06T10:00:00Z');
    const limiter = createLimiter({ perDay: 10, perMinute: 3, now: () => now });
    expect(limiter.take('v').ok).toBe(true);
    expect(limiter.take('v').ok).toBe(true);
    expect(limiter.take('v').ok).toBe(true);
    expect(limiter.take('v')).toMatchObject({ ok: false, reason: 'minute' });
    now += 61000;
    expect(limiter.take('v').ok).toBe(true);
  });

  it('give one back when the AI failed', () => {
    const limiter = createLimiter({ perDay: 1 });
    expect(limiter.take('s').ok).toBe(true);
    limiter.refund('s');
    expect(limiter.take('s').ok).toBe(true);
    expect(limiter.take('s').ok).toBe(false);
  });

  it('can count a saved answer for the minute only, not the day', () => {
    const limiter = createLimiter({ perDay: 1, perMinute: 5 });
    expect(limiter.take('v', { countForDay: false }).ok).toBe(true);
    expect(limiter.take('v', { countForDay: false }).ok).toBe(true);
    expect(limiter.left('v')).toBe(1);
  });

  it('use the same limits as the brief', () => {
    expect(settings.LIMITS).toMatchObject({
      snapPerSellerPerDay: 30,
      importFilesPerSellerPerDay: 3,
      importRowsPerFile: 200,
      askPerVisitorPerDay: 10,
      askPerVisitorPerMinute: 3,
    });
  });

  it('tell visitors apart without keeping their internet address', () => {
    const a = visitorKey({ ip: '203.0.113.7' });
    expect(a).toBe(visitorKey({ ip: '203.0.113.7' }));
    expect(a).not.toBe(visitorKey({ ip: '203.0.113.8' }));
    expect(a).not.toContain('203.0.113.7');
    expect(visitorKey({ ip: '203.0.113.7' }, 'abc')).toBe('user:abc');
  });
});

describe('text checks', () => {
  it('drop sentences about authenticity', () => {
    const text = 'Spider-Man figure on card. This is 100% authentic. Small crease.';
    expect(textGuards.cleanDescription(text)).toBe('Spider-Man figure on card. Small crease.');
    expect(textGuards.mentionsAuthenticity('A genuine Hasbro figure')).toBe(true);
    expect(textGuards.mentionsAuthenticity('Sealed in the original box')).toBe(false);
  });

  it('take out emails, phone numbers, links and outside deals, but keep set numbers and years', () => {
    const text =
      'LEGO 75192 from 1989-2019 collection.\nEmail me at seller@example.com or call 555-123-4567. Pay with PayPal for a discount. See www.example.com';
    const cleaned = textGuards.removeContactDetails(text);
    expect(cleaned).toContain('75192');
    expect(cleaned).toContain('1989-2019');
    expect(cleaned).not.toMatch(/example\.com|555-123-4567|PayPal/i);
    expect(textGuards.mentionsContactOrOffPlatform('Text me on WhatsApp')).toBe(true);
    expect(textGuards.mentionsContactOrOffPlatform('Ships in a sturdy box')).toBe(false);
    expect(textGuards.mentionsContactOrOffPlatform('Call +1 (555) 123-4567')).toBe(true);
  });

  it('drop sentences that invite buyers to get in touch, and keep the rest', () => {
    // From the real run: the AI's description ended with this sentence
    const snap =
      'Heroes Reborn: Doomsday #1 in a clear bag.\n\nPlease check the photos closely and ask if you would like more views of the back or spine.';
    expect(textGuards.cleanDescription(snap)).toBe('Heroes Reborn: Doomsday #1 in a clear bag.');
    [
      'Message me with any questions.',
      'Feel free to reach out.',
      'Happy to send more pictures.',
      'Extra photos available on request.',
      'Let me know if you need anything.',
    ].forEach(sentence => expect(textGuards.invitesContact(sentence)).toBe(true));
    [
      'Small dent on the back cover from contact with the box.',
      'Comes with the original mailer box.',
      'The photos show the front and back.',
      'LEGO Ideas 21309 with all minifigures.',
    ].forEach(sentence => expect(textGuards.invitesContact(sentence)).toBe(false));
  });

  it('keep titles to 60 characters, without authenticity words or a dangling word', () => {
    const title = textGuards.cleanTitle(
      'Hasbro Marvel Legends Spider-Man Retro Card 100% authentic genuine figure in box'
    );
    expect(title.length).toBeLessThanOrEqual(60);
    expect(title).not.toMatch(/authentic|genuine|100%/i);
    expect(title).not.toMatch(/ in$/);
  });
});

describe('listing setup from Console', () => {
  it('keeps public fields only, and categories with their full path', () => {
    const setup = buildSetup({
      fieldsData: {
        listingFields: [
          { key: 'universe', scope: 'public', schemaType: 'enum', enumOptions: [] },
          { key: 'notes', scope: 'private', schemaType: 'text' },
          { key: 'release', scope: 'public', schemaType: 'long' },
        ],
      },
      categoriesData: {
        categories: [
          { id: 'figures', name: 'Figures', subcategories: [{ id: 'legends', name: 'Legends' }] },
        ],
      },
      typesData: { listingTypes: [{ id: 'sell' }] },
    });
    expect(setup.fields.map(f => f.key)).toEqual(['universe', 'release']);
    expect(setup.categories).toEqual([
      { id: 'figures', name: 'Figures', path: ['figures'], label: 'Figures' },
      { id: 'legends', name: 'Legends', path: ['figures', 'legends'], label: 'Figures > Legends' },
    ]);
    expect(setup.listingTypes[0].id).toBe('sell');
  });

  it('accepts only options that exist', () => {
    const condition = SETUP.fields.find(f => f.key === 'condition');
    expect(cleanFieldValue(condition, 'like-new')).toBe('like-new');
    expect(cleanFieldValue(condition, 'Like new')).toBe('like-new');
    expect(cleanFieldValue(condition, 'mint')).toBe(null);
    expect(cleanFieldValue({ schemaType: 'boolean' }, 'yes')).toBe(true);
    expect(
      cleanFieldValue(
        {
          schemaType: 'multi-enum',
          enumOptions: [{ option: 'a', label: 'A' }, { option: 'b', label: 'B' }],
        },
        'a, B, c'
      )
    ).toEqual(['a', 'b']);
  });

  it('knows which fields belong to which category', () => {
    const company = SETUP.fields.find(f => f.key === 'gradingCompany');
    expect(fieldAppliesTo(company, 'comics', 'sell-new-products')).toBe(true);
    expect(fieldAppliesTo(company, 'action-figures', 'sell-new-products')).toBe(false);
    expect(describeSetupForAi(SETUP)).toContain('gradingCompany ("Grading company")');
  });

  it('leaves out the old "Graded" condition and "Grade" field (five grades)', () => {
    expect(SETUP.fields.find(f => f.key === 'grade')).toBeUndefined();
    const condition = SETUP.fields.find(f => f.key === 'condition');
    expect(condition.enumOptions.map(o => o.option)).not.toContain('graded');
    expect(describeSetupForAi(SETUP)).not.toContain('graded (Graded)');
  });
});

describe('allowed items', () => {
  it('takes the six worlds and LEGO of any theme', () => {
    expect(allowedStatus({ franchise: 'star-wars' })).toBe('allowed');
    expect(allowedStatus({ franchise: 'other', isLego: true })).toBe('allowed');
    expect(allowedStatus({ franchise: 'other', isLego: false })).toBe('not-allowed');
    expect(allowedStatus({ franchise: 'unclear' })).toBe('unclear');
  });
});

describe('the Claude caller', () => {
  const env = process.env;
  let logSpy;

  beforeEach(() => {
    process.env = { ...env, ANTHROPIC_API_KEY: KEY };
    claudeClient.resetSiteCounterForTests();
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    process.env = env;
    claudeClient.setTransportForTests(null);
    logSpy.mockRestore();
  });

  const call = () =>
    claudeClient.callClaude({
      feature: 'ask',
      system: 'rules',
      content: [{ type: 'text', text: 'Where is my order? My email is buyer@example.com' }],
      maxTokens: 100,
      timeoutMs: 1000,
    });

  it('refuses to run without a key', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    await expect(call()).rejects.toMatchObject({ code: 'not-configured' });
  });

  it('sends the key only in the header, and logs size and cost but no text', async () => {
    const fake = fakeClaude('Hello');
    claudeClient.setTransportForTests(fake.transport);
    await expect(call()).resolves.toBe('Hello');
    expect(fake.calls[0].headers['x-api-key']).toBe(KEY);
    expect(fake.calls[0].headers['anthropic-version']).toBe(claudeClient.API_VERSION);
    expect(fake.calls[0].body.model).toBe(settings.DEFAULT_MODEL);
    const logged = logSpy.mock.calls.map(args => args.join(' ')).join('\n');
    expect(logged).toContain('"feature":"ask"');
    expect(logged).toContain('estCostUsd');
    expect(logged).not.toContain(KEY);
    expect(logged).not.toContain('buyer@example.com');
    expect(logged).not.toContain('Where is my order');
  });

  it('tries once more when Anthropic is busy', async () => {
    let count = 0;
    claudeClient.setTransportForTests(async () => {
      count += 1;
      if (count === 1) {
        return { ok: false, status: 529, headers: { get: () => '0' }, json: async () => ({}) };
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] }),
      };
    });
    await expect(call()).resolves.toBe('ok');
    expect(count).toBe(2);
  });

  it('reports a refusal, a cut-off answer and a failure as such', async () => {
    claudeClient.setTransportForTests(fakeClaude('x', { stopReason: 'refusal' }).transport);
    await expect(call()).rejects.toMatchObject({ code: 'refused' });
    claudeClient.setTransportForTests(fakeClaude('x', { stopReason: 'max_tokens' }).transport);
    await expect(call()).rejects.toMatchObject({ code: 'bad-output' });
    claudeClient.setTransportForTests(fakeClaude('x', { status: 400 }).transport);
    await expect(call()).rejects.toMatchObject({ code: 'failed' });
  });

  it('gives up after the time limit', async () => {
    claudeClient.setTransportForTests(
      (url, options) =>
        new Promise((resolve, reject) => {
          options.signal.addEventListener('abort', () => reject(new Error('aborted')));
        })
    );
    await expect(
      claudeClient.callClaude({
        feature: 'ask',
        system: 's',
        content: [],
        maxTokens: 10,
        timeoutMs: 20,
      })
    ).rejects.toMatchObject({ code: 'timeout' });
  });

  it('stops at the site-wide daily number', async () => {
    process.env.AI_SITE_DAILY_LIMIT = '1';
    claudeClient.setTransportForTests(fakeClaude('ok').transport);
    await expect(call()).resolves.toBe('ok');
    await expect(call()).rejects.toMatchObject({ code: 'site-limit' });
  });
});

describe('Snap and list', () => {
  const env = process.env;
  const photo = { mediaType: 'image/jpeg', data: Buffer.from('jpeg').toString('base64') };

  const answer = overrides => ({
    showsCollectible: true,
    franchise: 'marvel',
    isLego: false,
    categoryId: { value: 'action-figures', confidence: 'high' },
    title: { value: 'Marvel Legends Spider-Man', confidence: 'high' },
    description: {
      value: 'A Spider-Man figure on its card. Genuine Hasbro.',
      confidence: 'medium',
    },
    identified: {
      brand: { value: 'Hasbro', confidence: 'high' },
      line: null,
      character: { value: 'Spider-Man', confidence: 'high' },
      itemNumber: null,
      edition: null,
      scale: null,
      included: null,
      itemCondition: null,
      boxCondition: { value: 'Verified mint', confidence: 'low' },
    },
    fields: [
      { key: 'universe', value: 'marvel', confidence: 'high', reason: 'Logo on the card' },
      { key: 'condition', value: 'Like new', confidence: 'medium', reason: 'Card looks clean' },
      { key: 'grade', value: 'grade-10', confidence: 'low', reason: 'Not for figures' },
      { key: 'sellerNotes', value: 'private', confidence: 'low', reason: 'Private field' },
      { key: 'madeUp', value: 'x', confidence: 'low', reason: 'Not in Console' },
    ],
    flaws: ['Soft crease on the card'],
    missing: ['The back of the card is not shown'],
    knockoffSigns: [],
    ...overrides,
  });

  beforeEach(() => {
    process.env = { ...env, ANTHROPIC_API_KEY: KEY };
    claudeClient.resetSiteCounterForTests();
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    process.env = env;
    claudeClient.setTransportForTests(null);
    jest.restoreAllMocks();
  });

  it('takes 1 to 8 photos in JPEG, PNG or WebP, each under the size limit', () => {
    expect(checkPhotos([photo])).toHaveLength(1);
    expect(() => checkPhotos([])).toThrow();
    expect(() => checkPhotos(Array(9).fill(photo))).toThrow();
    expect(() => checkPhotos([{ ...photo, mediaType: 'image/gif' }])).toThrow();
    expect(() => checkPhotos([{ ...photo, data: 'not base64!' }])).toThrow();
    const big = 'A'.repeat(Math.ceil((settings.PHOTOS.maxBytesPerPhoto * 4) / 3) + 8);
    expect(() => checkPhotos([{ ...photo, data: big }])).toThrow();
  });

  it('fills only fields that exist in Console, for the chosen category, with real options', () => {
    const suggestion = toSuggestion(answer(), SETUP);
    expect(suggestion.status).toBe('allowed');
    expect(suggestion.category).toEqual({ path: ['action-figures'], confidence: 'high' });
    expect(Object.keys(suggestion.fields)).toEqual(['universe', 'condition']);
    expect(suggestion.fields.condition.value).toBe('like-new');
    expect(suggestion.description.value).toBe('A Spider-Man figure on its card.');
    // "Verified mint" is dropped: no authenticity words anywhere
    expect(suggestion.identified.boxCondition).toBeUndefined();
    expect(suggestion.identified.brand).toEqual({ value: 'Hasbro', confidence: 'high' });
  });

  it('leaves a category it does not know empty', () => {
    const suggestion = toSuggestion(
      answer({ categoryId: { value: 'posters', confidence: 'high' } }),
      SETUP
    );
    expect(suggestion.category).toBe(null);
  });

  it('fills nothing for items CapeSwap does not take', () => {
    const notAllowed = toSuggestion(answer({ franchise: 'other' }), SETUP);
    expect(notAllowed).toEqual({ status: 'not-allowed', knockoffSigns: [] });
    const notAnItem = toSuggestion(answer({ showsCollectible: false }), SETUP);
    expect(notAnItem.status).toBe('not-collectible');
  });

  it('says so when it could not tell the world the item comes from', () => {
    const suggestion = toSuggestion(answer({ franchise: 'unclear' }), SETUP);
    expect(suggestion.status).toBe('unclear');
    expect(suggestion.missing[0]).toMatch(/couldn't tell/);
  });

  it('passes knockoff signs to the seller only as a private note', () => {
    const suggestion = toSuggestion(answer({ knockoffSigns: ['Logo spelled "Marvle"'] }), SETUP);
    expect(suggestion.knockoffSigns).toEqual(['Logo spelled "Marvle"']);
    expect(suggestion.description.value).not.toContain('Marvle');
  });

  it('sends the photos to Claude and returns the checked suggestion', async () => {
    const fake = fakeClaude(answer());
    claudeClient.setTransportForTests(fake.transport);
    const suggestion = await snapAndList({ photos: checkPhotos([photo, photo]), setup: SETUP });
    expect(suggestion.title.value).toBe('Marvel Legends Spider-Man');
    const sent = fake.calls[0].body;
    expect(sent.messages[0].content.filter(b => b.type === 'image')).toHaveLength(2);
    expect(sent.output_config.format.type).toBe('json_schema');
    expect(sent.system[0].text).toContain('Never say or suggest the item is authentic');
    expect(sent.system[0].text).toContain('universe ("Universe")');
  });
});

describe('a whole number field', () => {
  const { cleanFieldValue } = require('./marketplaceSetup');
  const field = { key: 'pieces', schemaType: 'long', enumOptions: [] };
  it('takes only a plain number', () => {
    expect(cleanFieldValue(field, '7,541')).toBe(7541);
    expect(cleanFieldValue(field, '12')).toBe(12);
    expect(cleanFieldValue(field, 'about 12')).toBe(null);
    expect(cleanFieldValue(field, '1.5')).toBe(null);
  });
});
