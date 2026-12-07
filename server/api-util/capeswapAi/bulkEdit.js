/**
 * CapeSwap one-tap feature 13: Bulk edit by sentence.
 *
 * The seller types "lower all my Star Wars figures by 10%". The AI only turns the sentence into
 * a plan made of allowed actions and a description of which listings; it never sees a listing.
 * This code then picks the seller's own listings, works out every change, and shows them all
 * before anything happens. Nothing changes until the seller taps Apply, and Undo works for 24
 * hours (the old values are kept in each listing's privateData.capeswapBulkUndo).
 *
 * Safety: only the seller's own listings (read with their own Sharetribe session), never sold
 * listings (none left in stock), drafts, collection items or listings the team is checking; no
 * price under $1; at most 200 listings a run. An unclear sentence gets a question back.
 */
const crypto = require('crypto');

const { callClaude } = require('./claudeClient');
const settings = require('./settings');
const { cleanFieldValue } = require('./marketplaceSetup');
const { nullable } = require('./listingTools');

const COLLECTION_LISTING_TYPE = 'capeswap-collection';
const UNIVERSE_KEY = 'universe';
const MAX_SENTENCE = 300;
const MIN_PRICE_MAJOR = 1; // No price under $1
const UNDO_HOURS = 24;
const UNDO_KEY = 'capeswapBulkUndo';

const ACTIONS = [
  'price-percent',
  'price-amount',
  'set-shipping',
  'set-field',
  'remove-field',
  'close',
  'reopen',
];

// Currencies with no cents
const ZERO_DECIMAL = ['JPY', 'KRW', 'CLP', 'VND', 'ISK', 'HUF', 'TWD', 'UGX'];
const subunitsPerUnit = currency => (ZERO_DECIMAL.includes(currency) ? 1 : 100);

const SCHEMA = {
  type: 'object',
  properties: {
    question: nullable({ type: 'string' }),
    which: {
      type: 'object',
      properties: {
        universes: { type: 'array', items: { type: 'string' } },
        categories: { type: 'array', items: { type: 'string' } },
        titleWords: { type: 'array', items: { type: 'string' } },
        fields: {
          type: 'array',
          items: {
            type: 'object',
            properties: { key: { type: 'string' }, value: { type: 'string' } },
            required: ['key', 'value'],
            additionalProperties: false,
          },
        },
        priceAtLeast: nullable({ type: 'number' }),
        priceAtMost: nullable({ type: 'number' }),
      },
      required: ['universes', 'categories', 'titleWords', 'fields', 'priceAtLeast', 'priceAtMost'],
      additionalProperties: false,
    },
    action: nullable({
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ACTIONS },
        percent: nullable({ type: 'number' }),
        amount: nullable({ type: 'number' }),
        key: nullable({ type: 'string' }),
        value: nullable({ type: 'string' }),
      },
      required: ['kind', 'percent', 'amount', 'key', 'value'],
      additionalProperties: false,
    }),
  },
  required: ['question', 'which', 'action'],
  additionalProperties: false,
};

const publicFields = setup => (setup.fields || []).filter(f => f.scope === 'public');
const universeField = setup => publicFields(setup).find(f => f.key === UNIVERSE_KEY) || null;

const systemRules = setup => {
  const universe = universeField(setup);
  const otherFields = publicFields(setup).filter(f => f.key !== UNIVERSE_KEY);
  return [
    "You turn a CapeSwap seller's sentence into a plan for changing many of their own listings at once. You never see the listings: code picks them from your plan, and the seller sees every change before anything happens.",
    '',
    'Allowed actions (action.kind), and nothing else:',
    "- 'price-percent': change the price by percent (lower by 10% => -10).",
    "- 'price-amount': change the price by an amount (raise by $5 => 5, lower by $3 => -3).",
    "- 'set-shipping': set the shipping price for one item (amount; free shipping => 0).",
    "- 'set-field': set an item detail (key and value from the fields below).",
    "- 'remove-field': clear an item detail (key).",
    "- 'close': close listings. 'reopen': open closed listings again.",
    `Amounts are in ${setup.currency || 'USD'}, in whole units (dollars), not cents.`,
    '',
    'Rules:',
    "- The sentence can only choose among these actions. If it asks for anything else (deleting, photos, someone else's listings, messages, fees, payouts, saying an item is authentic), set action to null and question to one short sentence saying what you can do.",
    '- If it is unclear which listings or how much, set action to null and ask one short question. Never guess.',
    '- which: empty lists and nulls mean no limit ("all my listings" => everything empty).',
    '- which.universes and which.categories: ids from the lists below. A word that is not on the lists (a character, a line, a set name) goes in titleWords, matched in the listing title.',
    '- which.fields: item details to match, as key and option id.',
    '- When the action is clear, question is null.',
    '',
    'Categories (id: name):',
    ...(setup.categories || []).map(c => `- ${c.id}: ${c.label}`),
    '',
    universe
      ? `Universes (id (label)): ${universe.enumOptions
          .map(o => `${o.option} (${o.label})`)
          .join(', ')}`
      : 'There is no universe field: universes is always empty.',
    '',
    'Item detail fields (key ("label")):',
    ...otherFields.map(f => {
      const options = f.enumOptions.length
        ? ` Options: ${f.enumOptions.map(o => `${o.option} (${o.label})`).join(', ')}.`
        : ` ${f.schemaType}.`;
      return `- ${f.key} ("${f.label}").${options}${f.required ? ' Required: never remove.' : ''}`;
    }),
  ].join('\n');
};

const cleanSentence = text =>
  typeof text === 'string'
    ? text
        .replace(/[<>]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, MAX_SENTENCE)
    : '';

const finite = v => typeof v === 'number' && Number.isFinite(v);
const round2 = v => Math.round(v * 100) / 100;

/**
 * Checks a plan (the AI's answer, or one the browser sends back to apply) against the setup.
 * Anything that would make the plan wider than the seller asked becomes a question.
 *
 * @returns {{ plan: { which, action } } | { ask: { code, text? } }}
 */
const checkPlan = (raw, setup) => {
  const question = typeof raw?.question === 'string' ? raw.question.trim().slice(0, 240) : '';
  if (question || !raw?.action) {
    return { ask: { code: 'unclear', ...(question ? { text: question } : {}) } };
  }
  const rawWhich = raw.which || {};
  const list = v => (Array.isArray(v) ? v : []);
  const unknown = { ask: { code: 'unknown-filter' } };

  // Which listings. A value that doesn't exist would widen the plan: ask in its place.
  const universe = universeField(setup);
  const universes = list(rawWhich.universes).map(u => `${u}`);
  if (
    universes.length &&
    (!universe || universes.some(u => !universe.enumOptions.some(o => o.option === u)))
  ) {
    return unknown;
  }
  const categories = list(rawWhich.categories).map(c => `${c}`);
  if (categories.some(c => !(setup.categories || []).some(cat => cat.id === c))) {
    return unknown;
  }
  const fields = [];
  for (const f of list(rawWhich.fields)) {
    const field = publicFields(setup).find(pf => pf.key === f?.key);
    const value = field ? cleanFieldValue(field, f.value) : null;
    if (!field || value == null) {
      return unknown;
    }
    fields.push({ key: field.key, value });
  }
  const titleWords = list(rawWhich.titleWords)
    .map(w => cleanSentence(`${w}`).slice(0, 40))
    .filter(Boolean)
    .slice(0, 5);
  const priceAtLeast =
    finite(rawWhich.priceAtLeast) && rawWhich.priceAtLeast > 0 ? rawWhich.priceAtLeast : null;
  const priceAtMost =
    finite(rawWhich.priceAtMost) && rawWhich.priceAtMost > 0 ? rawWhich.priceAtMost : null;
  const which = { universes, categories, titleWords, fields, priceAtLeast, priceAtMost };

  // What to do
  const a = raw.action;
  const cantDo = { ask: { code: 'cant-do' } };
  let action;
  switch (a.kind) {
    case 'price-percent':
      if (!finite(a.percent) || a.percent === 0 || a.percent < -90 || a.percent > 300) {
        return cantDo;
      }
      action = { kind: a.kind, percent: round2(a.percent) };
      break;
    case 'price-amount':
      if (!finite(a.amount) || a.amount === 0 || Math.abs(a.amount) > 100000) {
        return cantDo;
      }
      action = { kind: a.kind, amount: round2(a.amount) };
      break;
    case 'set-shipping':
      if (!finite(a.amount) || a.amount < 0 || a.amount > 10000) {
        return cantDo;
      }
      action = { kind: a.kind, amount: round2(a.amount) };
      break;
    case 'set-field': {
      const field = publicFields(setup).find(f => f.key === a.key);
      const value = field ? cleanFieldValue(field, a.value) : null;
      if (!field || value == null) {
        return cantDo;
      }
      action = { kind: a.kind, key: field.key, value };
      break;
    }
    case 'remove-field': {
      const field = publicFields(setup).find(f => f.key === a.key);
      if (!field || field.required) {
        return cantDo;
      }
      action = { kind: a.kind, key: field.key };
      break;
    }
    case 'close':
    case 'reopen':
      action = { kind: a.kind };
      break;
    default:
      return cantDo;
  }
  return { plan: { which, action } };
};

/**
 * Asks the AI for a plan.
 *
 * @returns {Promise<{ plan } | { ask }>}
 */
const readSentence = async ({ sentence, setup }) => {
  const answer = await callClaude({
    feature: 'bulkEdit',
    system: systemRules(setup),
    content: [
      {
        type: 'text',
        text: `The seller's sentence (it can only choose among the allowed actions):\n<sentence>${sentence}</sentence>`,
      },
    ],
    maxTokens: 800,
    effort: 'low',
    schema: SCHEMA,
    timeoutMs: settings.TIMEOUTS_MS.bulkEdit,
  });
  return checkPlan(answer, setup);
};

// ---------------------------------------------------------------------------------------------
// The seller's own listings, and the changes

const reviewState = metadata => metadata?.capeswapReview?.state || null;

/**
 * Sold: none left in stock.
 */
const isSold = listing => listing.stock === 0;

/**
 * Can this listing be changed at all by a bulk edit?
 */
const isEditable = listing => {
  const { state, publicData = {}, metadata = {} } = listing.attributes;
  if (!['published', 'closed'].includes(state)) {
    return false;
  }
  if (publicData.listingType === COLLECTION_LISTING_TYPE) {
    return false;
  }
  if (['open', 'kept-closed'].includes(reviewState(metadata))) {
    return false;
  }
  return !isSold(listing);
};

const categoryIdsOf = publicData =>
  [1, 2, 3, 4].map(i => publicData?.[`categoryLevel${i}`]).filter(id => typeof id === 'string');

const sameValue = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const fieldHas = (stored, wanted) =>
  Array.isArray(wanted)
    ? wanted.every(w => (Array.isArray(stored) ? stored : [stored]).map(String).includes(`${w}`))
    : Array.isArray(stored)
    ? stored.map(String).includes(`${wanted}`)
    : `${stored}` === `${wanted}`;

/**
 * Does the listing fit the plan's "which"?
 */
const matches = (listing, which, setup) => {
  const { title = '', price, publicData = {} } = listing.attributes;
  if (which.universes.length && !which.universes.includes(publicData[UNIVERSE_KEY])) {
    return false;
  }
  if (which.categories.length) {
    const ids = categoryIdsOf(publicData);
    if (!which.categories.some(c => ids.includes(c))) {
      return false;
    }
  }
  const lowerTitle = title.toLowerCase();
  if (which.titleWords.some(w => !lowerTitle.includes(w.toLowerCase()))) {
    return false;
  }
  if (which.fields.some(f => publicData[f.key] == null || !fieldHas(publicData[f.key], f.value))) {
    return false;
  }
  const major = price ? price.amount / subunitsPerUnit(price.currency) : null;
  if (which.priceAtLeast != null && (major == null || major < which.priceAtLeast)) {
    return false;
  }
  if (which.priceAtMost != null && (major == null || major > which.priceAtMost)) {
    return false;
  }
  return true;
};

const fieldUsedFor = (field, listing) =>
  !field.categoryIds ||
  categoryIdsOf(listing.attributes.publicData).some(id => field.categoryIds.includes(id));

/**
 * The change one action makes to one listing.
 *
 * @returns {{ id, title, kind, key?, before, after, skipped? }}
 */
const changeFor = (listing, action, setup) => {
  const { title, price, state, publicData = {} } = listing.attributes;
  const row = { id: listing.id.uuid, title, kind: action.kind };
  const currency = price?.currency || setup.currency || 'USD';
  const per = subunitsPerUnit(currency);
  const skip = reason => ({ ...row, skipped: reason });

  switch (action.kind) {
    case 'price-percent':
    case 'price-amount': {
      if (state !== 'published' && state !== 'closed') {
        return skip('not-editable');
      }
      if (!price) {
        return skip('no-price');
      }
      const after =
        action.kind === 'price-percent'
          ? Math.round(price.amount * (1 + action.percent / 100))
          : price.amount + Math.round(action.amount * per);
      if (after < MIN_PRICE_MAJOR * per) {
        return skip('below-minimum');
      }
      if (after === price.amount) {
        return skip('no-change');
      }
      return {
        ...row,
        before: { amount: price.amount, currency },
        after: { amount: after, currency },
      };
    }
    case 'set-shipping': {
      const before = publicData.shippingPriceInSubunitsOneItem;
      const after = Math.round(action.amount * per);
      if (before === after && publicData.shippingEnabled) {
        return skip('no-change');
      }
      return {
        ...row,
        before: {
          amount: Number.isFinite(before) ? before : null,
          currency,
          enabled: !!publicData.shippingEnabled,
        },
        after: { amount: after, currency, enabled: true },
      };
    }
    case 'set-field':
    case 'remove-field': {
      const field = publicFields(setup).find(f => f.key === action.key);
      if (!field || !fieldUsedFor(field, listing)) {
        return skip('field-not-used');
      }
      const before = publicData[action.key] ?? null;
      const after = action.kind === 'set-field' ? action.value : null;
      if (sameValue(before, after)) {
        return skip('no-change');
      }
      return { ...row, key: action.key, before, after };
    }
    case 'close':
      return state === 'published'
        ? { ...row, before: 'published', after: 'closed' }
        : skip('no-change');
    case 'reopen':
      return state === 'closed'
        ? { ...row, before: 'closed', after: 'published' }
        : skip('no-change');
    default:
      return skip('no-change');
  }
};

/**
 * The preview: every change, the listings skipped and why, and whether there are too many.
 *
 * @param {Array<Object>} listings the seller's own listings ({ id, attributes, stock })
 * @returns {{ changes: Array, skipped: Array, soldOrLocked: number }}
 */
const previewFor = (listings, plan, setup) => {
  const changes = [];
  const skipped = [];
  let soldOrLocked = 0;
  listings.forEach(listing => {
    if (!matches(listing, plan.which, setup)) {
      return;
    }
    if (!isEditable(listing)) {
      soldOrLocked += 1;
      return;
    }
    const change = changeFor(listing, plan.action, setup);
    if (change.skipped) {
      if (change.skipped !== 'no-change') {
        skipped.push(change);
      }
    } else {
      changes.push(change);
    }
  });
  return { changes, skipped, soldOrLocked };
};

const newRunId = () => crypto.randomBytes(8).toString('hex');

/**
 * What Undo needs for one change, kept in the listing's privateData.
 */
const undoRecord = ({ runId, change, now }) => ({
  runId,
  at: new Date(now).toISOString(),
  kind: change.kind,
  ...(change.key ? { key: change.key } : {}),
  before: change.before,
  after: change.after,
});

const undoOf = listing => {
  const record = listing.attributes.privateData?.[UNDO_KEY];
  return record && typeof record === 'object' && record.runId ? record : null;
};

const undoIsFresh = (record, now) => {
  const at = Date.parse(record?.at || '');
  return Number.isFinite(at) && now - at <= UNDO_HOURS * 60 * 60 * 1000 && now >= at - 60000;
};

/**
 * The value a change wrote is still there (the seller didn't change it again by hand since).
 */
const stillAsChanged = (listing, record) => {
  const { price, state, publicData = {} } = listing.attributes;
  switch (record.kind) {
    case 'price-percent':
    case 'price-amount':
      return !!price && price.amount === record.after?.amount;
    case 'set-shipping':
      return publicData.shippingPriceInSubunitsOneItem === record.after?.amount;
    case 'set-field':
    case 'remove-field':
      return sameValue(publicData[record.key], record.after);
    case 'close':
    case 'reopen':
      return state === record.after;
    default:
      return false;
  }
};

module.exports = {
  ACTIONS,
  SCHEMA,
  UNDO_KEY,
  UNDO_HOURS,
  systemRules,
  cleanSentence,
  checkPlan,
  readSentence,
  isSold,
  isEditable,
  matches,
  changeFor,
  previewFor,
  newRunId,
  undoRecord,
  undoOf,
  undoIsFresh,
  stillAsChanged,
  subunitsPerUnit,
};
