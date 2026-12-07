/**
 * CapeSwap AI features: shared pieces for the tests. Fake AI answers only: no test ever calls
 * Anthropic or costs money.
 */
const { buildSetup } = require('./marketplaceSetup');

// The listing setup as it is in Console today (December 2026), trimmed
const SETUP = buildSetup({
  localizationData: { currency: 'USD' },
  fieldsData: {
    listingFields: [
      {
        key: 'universe',
        label: 'Universe',
        scope: 'public',
        schemaType: 'enum',
        enumOptions: [
          { option: 'marvel', label: 'Marvel' },
          { option: 'dc', label: 'DC' },
          { option: 'star-wars', label: 'Star Wars' },
          { option: 'disney', label: 'Disney' },
          { option: 'pixar', label: 'Pixar' },
          { option: 'harry-potter', label: 'Harry Potter' },
          { option: 'other', label: 'Other' },
        ],
        saveConfig: { required: true },
      },
      {
        key: 'condition',
        label: 'Condition',
        scope: 'public',
        schemaType: 'enum',
        enumOptions: [
          { option: 'new-sealed', label: 'New or sealed' },
          { option: 'like-new', label: 'Like new' },
          { option: 'good', label: 'Good' },
          { option: 'graded', label: 'Graded' },
        ],
        saveConfig: { required: true },
      },
      {
        key: 'grade',
        label: 'Grade',
        scope: 'public',
        schemaType: 'enum',
        categoryConfig: { limitToCategoryIds: true, categoryIds: ['comics', 'trading-cards'] },
        enumOptions: [{ option: 'grade-10', label: '10' }],
      },
      {
        key: 'sellerNotes',
        label: 'Notes',
        scope: 'private',
        schemaType: 'text',
      },
    ],
  },
  categoriesData: {
    categories: [
      { id: 'comics', name: 'Comics', subcategories: [] },
      { id: 'action-figures', name: 'Action figures' },
      { id: 'lego-sets', name: 'LEGO sets' },
    ],
  },
  typesData: {
    listingTypes: [
      {
        id: 'sell-new-products',
        label: 'Buy Now',
        unitType: 'item',
        transactionProcess: { name: 'default-purchase', alias: 'default-purchase/release-1' },
      },
    ],
  },
});

/**
 * A fake network: answers every call with the given JSON as Claude's text, and records the
 * requests.
 *
 * @param {Function|Object} answer the answer, or (requestBody) => answer
 * @param {Object?} options { status, stopReason, model }
 */
const fakeClaude = (answer, options = {}) => {
  const calls = [];
  const transport = async (url, request) => {
    const body = JSON.parse(request.body);
    calls.push({ url, headers: request.headers, body });
    const status = options.status || 200;
    const value = typeof answer === 'function' ? answer(body) : answer;
    return {
      ok: status < 400,
      status,
      headers: { get: () => null },
      json: async () => ({
        model: options.model || body.model,
        stop_reason: options.stopReason || 'end_turn',
        usage: { input_tokens: 1000, output_tokens: 200 },
        content: [
          { type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) },
        ],
      }),
    };
  };
  return { transport, calls };
};

module.exports = { SETUP, fakeClaude };
