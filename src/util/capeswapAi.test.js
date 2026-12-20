import {
  buildAiFormValues,
  isStillAiValue,
  aiErrorMessageId,
  fetchAiFeatures,
  resetAiFeaturesForTests,
  ebayDraftToFix,
  isEbayDraft,
} from './capeswapAi';

const categories = [
  { id: 'comics', name: 'Comics' },
  {
    id: 'action-figures',
    name: 'Action figures',
    subcategories: [{ id: 'legends', name: 'Legends' }],
  },
];

const listingFields = [
  {
    key: 'universe',
    scope: 'public',
    schemaType: 'enum',
    enumOptions: [{ option: 'marvel', label: 'Marvel' }, { option: 'dc', label: 'DC' }],
  },
  {
    key: 'condition',
    scope: 'public',
    schemaType: 'enum',
    enumOptions: [{ option: 'like-new', label: 'Like new' }],
  },
];

const suggestion = {
  status: 'allowed',
  title: { value: 'Marvel Legends Spider-Man', confidence: 'high' },
  description: { value: 'A figure on its card.', confidence: 'medium' },
  category: { path: ['action-figures', 'legends'], confidence: 'high' },
  fields: {
    universe: { value: 'marvel', confidence: 'high' },
    condition: { value: 'mint', confidence: 'low' },
    unknownField: { value: 'x', confidence: 'low' },
  },
};

describe('buildAiFormValues', () => {
  it('fills empty fields and notes which ones the AI filled', () => {
    const { values, notes } = buildAiFormValues({
      suggestion,
      currentValues: { listingType: 'sell-new-products' },
      categoryKey: 'categoryLevel',
      categories,
      listingFields,
    });
    expect(values).toEqual({
      listingType: 'sell-new-products',
      title: 'Marvel Legends Spider-Man',
      description: 'A figure on its card.',
      categoryLevel1: 'action-figures',
      categoryLevel2: 'legends',
      pub_universe: 'marvel',
    });
    // "mint" is not a condition option, and unknownField is not a field: both left out
    expect(Object.keys(notes).sort()).toEqual(
      ['categoryLevel1', 'categoryLevel2', 'description', 'pub_universe', 'title'].sort()
    );
    expect(notes.title).toEqual({ value: 'Marvel Legends Spider-Man', confidence: 'high' });
  });

  it('never changes what the seller already filled in', () => {
    const { values, notes } = buildAiFormValues({
      suggestion,
      currentValues: { title: 'My own title', categoryLevel1: 'comics', pub_universe: 'dc' },
      categoryKey: 'categoryLevel',
      categories,
      listingFields,
    });
    expect(values.title).toBe('My own title');
    expect(values.categoryLevel1).toBe('comics');
    expect(values.categoryLevel2).toBeUndefined();
    expect(values.pub_universe).toBe('dc');
    expect(notes.title).toBeUndefined();
  });

  it('ignores a category the site does not have', () => {
    const { values } = buildAiFormValues({
      suggestion: { ...suggestion, category: { path: ['posters'], confidence: 'high' } },
      currentValues: {},
      categoryKey: 'categoryLevel',
      categories,
      listingFields,
    });
    expect(values.categoryLevel1).toBeUndefined();
  });
});

describe('buildAiFormValues: the set number printed in the photos', () => {
  // The live listing of Dec 18, 2026: a 76131 guess was already in the form (kept from before
  // a refresh) when Snap and list read "76348" printed on the box
  const legoFields = [
    ...listingFields,
    { key: 'itemNumber', scope: 'public', schemaType: 'text', enumOptions: [] },
  ];
  const kept = {
    title: 'LEGO Marvel Avengers 76131 Avengers Compound Battle',
    description:
      'LEGO Marvel Avengers set 76131, Avengers Compound Battle. The box states 699 pieces.',
    pub_itemNumber: '76131',
  };
  const read = {
    title: { value: 'LEGO Marvel 76348 Epic Battle: Avengers: Doomsday', confidence: 'high' },
    description: {
      value: 'LEGO Marvel set 76348. The box states 846 pieces.',
      confidence: 'medium',
    },
    fields: { itemNumber: { value: '76348', confidence: 'high' } },
    printedNumber: '76348',
    printedNumbers: ['76348'],
  };

  it('replaces a different set number already in the form, and marks what changed', () => {
    const { values, notes } = buildAiFormValues({
      suggestion: read,
      currentValues: kept,
      categoryKey: 'categoryLevel',
      categories,
      listingFields: legoFields,
    });
    expect(values.title).toBe('LEGO Marvel 76348 Epic Battle: Avengers: Doomsday');
    expect(values.description).toBe('LEGO Marvel set 76348. The box states 846 pieces.');
    expect(values.pub_itemNumber).toBe('76348');
    expect(Object.keys(notes).sort()).toEqual(['description', 'pub_itemNumber', 'title']);
    expect(notes.pub_itemNumber).toEqual({ value: '76348', confidence: 'high' });
  });

  it("keeps the seller's own text when it names no other number", () => {
    const { values, notes } = buildAiFormValues({
      suggestion: read,
      currentValues: { title: 'My LEGO set 76348, sealed', description: 'Bought in 2026.' },
      categoryKey: 'categoryLevel',
      categories,
      listingFields: legoFields,
    });
    expect(values.title).toBe('My LEGO set 76348, sealed');
    expect(values.description).toBe('Bought in 2026.');
    expect(values.pub_itemNumber).toBe('76348');
    expect(notes.title).toBeUndefined();
  });

  it('changes nothing filled in when no number is printed', () => {
    const { values } = buildAiFormValues({
      suggestion: { ...read, printedNumber: null, printedNumbers: [], fields: {} },
      currentValues: kept,
      categoryKey: 'categoryLevel',
      categories,
      listingFields: legoFields,
    });
    expect(values).toEqual(kept);
  });
});

describe('AI marks and messages', () => {
  it('show the mark only while the value is the AI one', () => {
    const note = { value: 'marvel', confidence: 'high' };
    expect(isStillAiValue(note, 'marvel')).toBe(true);
    expect(isStillAiValue(note, 'dc')).toBe(false);
    expect(isStillAiValue({ value: ['a', 'b'] }, ['b', 'a'])).toBe(true);
    expect(isStillAiValue(undefined, 'x')).toBe(false);
  });

  it('have a friendly message for every failure', () => {
    expect(aiErrorMessageId('limit-day', 'snap')).toBe('HeroDrop.ai.error.limitDay.snap');
    expect(aiErrorMessageId('bad-request', 'import')).toBe('HeroDrop.ai.error.badRequest.import');
    expect(aiErrorMessageId('timeout')).toBe('HeroDrop.ai.error.timeout');
    expect(aiErrorMessageId('busy')).toBe('HeroDrop.ai.error.failed');
    expect(aiErrorMessageId(undefined)).toBe('HeroDrop.ai.error.failed');
    expect(aiErrorMessageId('bad-file', 'import')).toBe('HeroDrop.ai.error.badFile');
    expect(aiErrorMessageId('expired', 'import')).toBe('HeroDrop.ai.error.expired');
  });
});

describe('an imported eBay draft', () => {
  const draft = overrides => ({
    attributes: {
      state: 'draft',
      title: 'LEGO Star Wars Millennium Falcon 75192',
      description: '',
      price: null,
      publicData: { universe: 'star-wars' },
      privateData: {
        capeswapAi: {
          source: 'ebay',
          needsReview: true,
          toFix: [
            'photos',
            'condition',
            'setPrice',
            'category',
            'field:universe',
            'field:condition',
          ],
        },
      },
      ...overrides,
    },
    images: [],
  });

  it('lists what it still needs, as it is now', () => {
    expect(ebayDraftToFix(draft())).toEqual([
      'photos',
      'condition',
      'setPrice',
      'category',
      'description',
      'field:condition',
    ]);
  });

  it('drops each step the seller has done', () => {
    const done = {
      ...draft({
        description: 'Sealed box.',
        price: { amount: 79999, currency: 'USD' },
        publicData: { universe: 'star-wars', condition: 'new-sealed', categoryLevel1: 'lego-sets' },
      }),
      images: [{ id: { uuid: 'img-1' } }],
    };
    expect(ebayDraftToFix(done)).toEqual(['condition', 'price']);
    done.attributes.privateData.capeswapAi.needsReview = false;
    expect(ebayDraftToFix(done)).toEqual([]);
  });

  it('is told apart from other drafts', () => {
    expect(isEbayDraft(draft())).toBe(true);
    expect(isEbayDraft(draft({ state: 'published' }))).toBe(false);
    expect(isEbayDraft(draft({ privateData: { capeswapAi: { source: 'snap' } } }))).toBe(false);
    expect(isEbayDraft(draft({ privateData: {} }))).toBe(false);
  });
});

describe('fetchAiFeatures', () => {
  const realFetch = window.fetch;
  afterEach(() => {
    window.fetch = realFetch;
    resetAiFeaturesForTests();
  });

  it('treats everything as off when the server cannot be reached', async () => {
    window.fetch = jest.fn(() => Promise.reject(new Error('offline')));
    const features = await fetchAiFeatures();
    // The first four, the 20 one-tap features, the price estimate (fix #37) and the collector
    // fact tag suggestions (22 features, 21)
    expect(Object.keys(features).length).toBe(26);
    expect(Object.values(features).every(on => on === false)).toBe(true);
  });

  it('reads the switches from the server', async () => {
    window.fetch = jest.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({ snap: true, ask: 'yes' }) })
    );
    await expect(fetchAiFeatures()).resolves.toMatchObject({
      snap: true,
      import: false,
      ask: false,
      photoMatch: false,
      sayItSearch: false,
    });
  });
});
