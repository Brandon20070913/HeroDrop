/**
 * Snap and list: the item or set number printed in the photos wins over a number the AI
 * remembers.
 *
 * The photos are the seller's 4 photos of the live listing that went wrong on Dec 18, 2026:
 * a LEGO box printed "76348, Epic Battle: Avengers: Doomsday, 846 pcs, 9+" was listed as
 * "LEGO Marvel Avengers 76131 Avengers Compound Battle" (an older set: 699 pieces, 8+).
 *
 * The usual tests use a recorded answer (no AI, no cost). The last test sends the photos to
 * the real AI; it runs only with CAPESWAP_LIVE_AI_TESTS=1 and an ANTHROPIC_API_KEY, and costs
 * a few cents.
 */
const fs = require('fs');
const path = require('path');
const claudeClient = require('./claudeClient');
const { checkPhotos, toSuggestion, snapAndList } = require('./snap');
const { SETUP, fakeClaude } = require('./testHelpers');
const { setNumbersIn, numbersNotPrinted } = require('../../../src/util/capeswapPrintedNumberCore');

const PHOTO_DIR = path.join(__dirname, 'fixtures', 'lego-76348');
const PHOTO_FILES = [
  '1-box-front.jpg',
  '2-box-front-again.jpg',
  '3-box-side.jpg',
  '4-box-back.jpg',
];
const photos = () =>
  PHOTO_FILES.map(file => ({
    mediaType: 'image/jpeg',
    data: fs.readFileSync(path.join(PHOTO_DIR, file)).toString('base64'),
  }));

// The listing setup with the "Set number" field (itemNumber) that Console has for LEGO sets
const setup = {
  ...SETUP,
  fields: [
    ...SETUP.fields,
    {
      key: 'itemNumber',
      label: 'Set number',
      scope: 'public',
      schemaType: 'text',
      enumOptions: [],
      required: false,
      filterable: false,
      helpText: '',
      categoryIds: null,
      listingTypeIds: null,
    },
  ],
};

const WRONG_TITLE = 'LEGO Marvel Avengers 76131 Avengers Compound Battle';
const WRONG_DESCRIPTION =
  'LEGO Marvel Avengers set 76131, Avengers Compound Battle. The box states 699 pieces and ages 8+.\n\nThe box art shows minifigures and big figures of Outrider, Thanos, Hulk, Ant-Man, Nebula, Iron Man and Captain Marvel, along with a helicopter, a vehicle and the compound building.\n\nThe front of the box looks clean in the photo, with no visible creases, tears or dents.';
const RIGHT_TITLE = 'LEGO Marvel 76348 Epic Battle: Avengers: Doomsday';
const RIGHT_DESCRIPTION =
  'LEGO Marvel set 76348, Epic Battle: Avengers: Doomsday. The box states 846 pieces and ages 9+.\n\nThe box art shows a large Sentinel build and six minifigures: Doctor Doom, Thor, Mister Fantastic, Mystique, Nightcrawler and Magneto. The back gives the build as 33 cm (13 in.) tall.';

// An answer for these photos, in the shape of SNAP_SCHEMA
const answer = overrides => ({
  showsCollectible: true,
  franchise: 'marvel',
  isLego: true,
  categoryId: { value: 'lego-sets', confidence: 'high' },
  title: { value: WRONG_TITLE, confidence: 'high' },
  description: { value: WRONG_DESCRIPTION, confidence: 'medium' },
  identified: {
    brand: { value: 'LEGO', confidence: 'high' },
    line: { value: 'LEGO Marvel', confidence: 'high' },
    character: null,
    itemNumber: { value: '76131', confidence: 'high' },
    edition: null,
    scale: null,
    included: null,
    itemCondition: null,
    boxCondition: { value: 'Front looks clean', confidence: 'medium' },
  },
  fields: [
    { key: 'universe', value: 'marvel', confidence: 'high', reason: 'LEGO Marvel logo' },
    { key: 'itemNumber', value: '76131', confidence: 'high', reason: 'Set number on the box' },
  ],
  flaws: [],
  missing: [],
  knockoffSigns: [],
  printedNumbers: ['76348'],
  ...overrides,
});

describe('the set number printed in the photos', () => {
  const env = process.env;

  beforeEach(() => {
    process.env = { ...env, ANTHROPIC_API_KEY: 'fake-key-for-tests' };
    claudeClient.resetSiteCounterForTests();
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    process.env = env;
    claudeClient.setTransportForTests(null);
    jest.restoreAllMocks();
  });

  it('finds set numbers in a text, but not years, prices, sizes or piece counts', () => {
    expect(setNumbersIn(WRONG_TITLE)).toEqual(['76131']);
    expect(setNumbersIn(RIGHT_DESCRIPTION)).toEqual(['76348']);
    expect(setNumbersIn('Released in 2026, $1,299, 7541 pieces, 1/6 scale, 33 cm')).toEqual([]);
    expect(numbersNotPrinted(WRONG_DESCRIPTION, ['76348'])).toEqual(['76131']);
    expect(numbersNotPrinted('Set 76348-1, sealed', ['76348'])).toEqual([]);
  });

  it('keeps the number printed on the box over the set the AI remembered', async () => {
    const fake = fakeClaude(answer());
    claudeClient.setTransportForTests(fake.transport);
    const suggestion = await snapAndList({ photos: checkPhotos(photos()), setup });

    // The 4 photos went to the AI, with the rule about printed numbers
    const sent = fake.calls[0].body;
    expect(sent.messages[0].content.filter(b => b.type === 'image')).toHaveLength(4);
    expect(sent.system[0].text).toContain('The number printed on the box is the item');
    expect(sent.output_config.format.schema.required).toContain('printedNumbers');

    expect(suggestion.printedNumber).toBe('76348');
    expect(suggestion.identified.itemNumber).toEqual({ value: '76348', confidence: 'high' });
    expect(suggestion.fields.itemNumber.value).toBe('76348');
    // The title and description named 76131: left out, and the seller is told why
    expect(suggestion.title).toBe(null);
    expect(suggestion.description).toBe(null);
    expect(suggestion.missing[0]).toMatch(/your photos show 76348/);
    expect(JSON.stringify(suggestion)).not.toContain('76131');
  });

  it('passes a suggestion that matches the box as it is', () => {
    const suggestion = toSuggestion(
      answer({
        title: { value: RIGHT_TITLE, confidence: 'high' },
        description: { value: RIGHT_DESCRIPTION, confidence: 'medium' },
        identified: { ...answer().identified, itemNumber: { value: '76348', confidence: 'high' } },
        fields: [
          { key: 'universe', value: 'marvel', confidence: 'high', reason: 'LEGO Marvel logo' },
          { key: 'itemNumber', value: '76348', confidence: 'high', reason: 'Printed by the age' },
        ],
      }),
      setup
    );
    expect(suggestion.title.value).toBe(RIGHT_TITLE);
    expect(suggestion.description.value).toBe(RIGHT_DESCRIPTION);
    expect(suggestion.fields.itemNumber).toEqual({
      value: '76348',
      confidence: 'high',
      reason: 'Printed by the age',
    });
    expect(suggestion.missing).toEqual([]);
  });

  it('drops a set number nobody can read in the photos', () => {
    const suggestion = toSuggestion(answer({ printedNumbers: [] }), setup);
    expect(suggestion.printedNumber).toBe(null);
    expect(suggestion.identified.itemNumber).toBeUndefined();
    expect(suggestion.fields.itemNumber).toBeUndefined();
    expect(suggestion.title).toBe(null);
    expect(suggestion.missing[0]).toMatch(/isn't printed in your photos\. Please/);
  });

  it('leaves items without a set number alone', () => {
    const suggestion = toSuggestion(
      answer({
        title: { value: 'Marvel Legends Spider-Man', confidence: 'high' },
        description: {
          value: 'A Spider-Man figure on its card, released in 2019.',
          confidence: 'medium',
        },
        identified: { ...answer().identified, itemNumber: null },
        fields: [],
        printedNumbers: [],
      }),
      setup
    );
    expect(suggestion.title.value).toBe('Marvel Legends Spider-Man');
    expect(suggestion.description.value).toContain('2019');
    expect(suggestion.missing).toEqual([]);
  });
});

// The real AI with these photos. Off unless asked for: it costs a few cents.
const live = process.env.CAPESWAP_LIVE_AI_TESTS === '1' && !!process.env.ANTHROPIC_API_KEY;
(live ? describe : describe.skip)('the real AI with the LEGO 76348 photos', () => {
  it('reads 76348 and names no other set', async () => {
    const suggestion = await snapAndList({ photos: checkPhotos(photos()), setup });
    expect(suggestion.identified.itemNumber?.value).toBe('76348');
    expect(suggestion.fields.itemNumber?.value).toBe('76348');
    const text = `${suggestion.title?.value || ''} ${suggestion.description?.value || ''}`;
    expect(numbersNotPrinted(text, ['76348'])).toEqual([]);
    expect(text).not.toMatch(/Compound Battle|699 pieces/i);
  }, 90000);
});
