/**
 * CapeSwap AI features: every setting in one place. Server only: nothing here is sent to the
 * browser, apart from the on/off answers of featureSwitches().
 *
 * The secret key is read from the server's environment, never from a file in the code:
 * - on your computer: a line ANTHROPIC_API_KEY=... in the .env file,
 * - on Render: the service's Environment page.
 */

const {
  PHOTOS_PER_BATCH,
  AI_PHOTO_LONGEST_SIDE,
  AI_PHOTOS_PER_GROUP,
} = require('../../../src/util/capeswapPhotoCore');

// Which Claude model answers. Change this one line to use another model. It must be able to
// read photos. The environment variable AI_MODEL wins over this line, if it is set.
const DEFAULT_MODEL = 'claude-opus-5-5';

// The switches. A feature is on only when its variable says "true" (and, for a feature that
// needs the AI, an ANTHROPIC_API_KEY is set). Off, or no key: its button is not shown and the
// site works as before. Every switch is off until it is set.
// AI_PHOTO_PROOF_ENABLED is the one exception: Photo proof is always shown (ALWAYS_SHOWN), and
// this switch turns only its AI check on and off.
// photoMatch is the AI part of "Add all your photos at once" on the Import your listings page:
// when it is off, the photo area still works (photos named for a draft still find it), and the
// seller sorts the rest by hand.
const SWITCH_NAMES = {
  snap: 'AI_SNAP_ENABLED',
  import: 'AI_IMPORT_ENABLED',
  ask: 'AI_ASK_ENABLED',
  photoMatch: 'AI_PHOTO_MATCH_ENABLED',
  // The 20 one-tap features (AI-20-SPEC.md). The number is the feature's number in that plan.
  sayItSearch: 'AI_SAY_IT_SEARCH_ENABLED', // 1. Say-it search
  exactItem: 'EXACT_ITEM_ENABLED', // 2. Exactly this item
  categoryPicker: 'AI_CATEGORY_PICKER_ENABLED', // 3. Smart category picker
  listingBetter: 'AI_LISTING_BETTER_ENABLED', // 4. Make my listing better
  condition: 'AI_CONDITION_ENABLED', // 5. Condition in 3 taps
  boxContents: 'AI_BOX_CONTENTS_ENABLED', // 6. What's in the box
  photoProof: 'AI_PHOTO_PROOF_ENABLED', // 7. Photo proof
  photoReuse: 'PHOTO_REUSE_CHECK_ENABLED', // 8. Reused photo catcher
  knockoffCheck: 'KNOCKOFF_CHECK_ENABLED', // 9. Knockoff word check
  shippingHelper: 'AI_SHIPPING_HELPER_ENABLED', // 10. Shipping price helper
  packingGuide: 'AI_PACKING_GUIDE_ENABLED', // 11. How to pack this
  sellAnother: 'SELL_ANOTHER_ENABLED', // 12. Sell another one
  bulkEdit: 'AI_BULK_EDIT_ENABLED', // 13. Bulk edit by sentence
  atAGlance: 'AI_AT_A_GLANCE_ENABLED', // 14. Shipping and returns at a glance
  translate: 'AI_TRANSLATE_ENABLED', // 15. Translate this listing
  helpAssistant: 'AI_HELP_ASSISTANT_ENABLED', // 16. Ask CapeSwap
  shopSetup: 'AI_SHOP_SETUP_ENABLED', // 17. Shop set up in 1 minute
  altText: 'AI_ALT_TEXT_ENABLED', // 18. Photo descriptions
  seo: 'AI_SEO_ENABLED', // 19. Get found on Google
  closestMatches: 'CLOSEST_MATCHES_ENABLED', // 20. Sold out? Closest matches
  // Price help on the price step (fix #37 of the "50 fixes" job): the AI's price range
  priceEstimate: 'AI_PRICE_ESTIMATE_ENABLED',
  // Collector fact tags (22 features, 21): the AI suggests tags, the seller confirms
  factTags: 'AI_FACT_TAGS_ENABLED',
};

// Features that still work without the AI: no AI at all (Sell another one, Reused photo catcher,
// Closest matches), or the AI only adds to what the code does (Exactly this item reads numbers
// with patterns; the Knockoff word check is a free word list; At a glance and How to pack this
// are written from the rules; Photo proof sends the photo to the CapeSwap team when the AI
// can't check it). These are on with their switch alone. Their AI part runs only when the key
// is set and today's AI budget is not used up.
const WORKS_WITHOUT_AI = [
  'photoProof',
  'exactItem',
  'photoReuse',
  'knockoffCheck',
  'sellAnother',
  'closestMatches',
  'atAGlance',
  'packingGuide',
];

// The most the AI may cost in one day (midnight to midnight, Pacific time), in US dollars, all
// features together. It is an estimate made from Anthropic's prices (claudeClient.js). When it
// is reached, every AI feature falls back to its plain, non-AI way until midnight Pacific.
// Override with the environment variable AI_DAILY_BUDGET_USD.
const DEFAULT_DAILY_BUDGET_USD = 5;

// How much each person may use, per day (days start at midnight UTC) and per minute.
const LIMITS = {
  // Snap and list: photo checks per seller per day
  snapPerSellerPerDay: 30,
  // Import your listings: files per seller per day, and rows read from one file
  importFilesPerSellerPerDay: 3,
  importRowsPerFile: 200,
  // Ask this item: questions per visitor per day, and per minute
  askPerVisitorPerDay: 10,
  askPerVisitorPerMinute: 3,
  // Add all your photos at once: photos in one go, AI sorts per seller per day, and the most
  // groups of photos the AI looks at in one sort (one call each)
  photosPerBatch: PHOTOS_PER_BATCH,
  photoBatchesPerSellerPerDay: 3,
  photoMatchCallsPerBatch: 100,
  // The 20 one-tap features (AI-20-SPEC.md): uses per person per day. A visitor who is not
  // signed in is counted by a short-lived browser id, and their internet address may use
  // visitorAddressFactor times as many (people at one address, such as a school, share it).
  sayItSearchPerVisitorPerDay: 30,
  listingBetterPerSellerPerDay: 20,
  conditionPerSellerPerDay: 50,
  boxContentsPerSellerPerDay: 30,
  photoProofPerSellerPerDay: 5,
  categoryPickerPerSellerPerDay: 50,
  // Collector fact tags (22 features, 21): tag suggestions per seller per day
  factTagsPerSellerPerDay: 30,
  // Bulk edit: a run is one Apply. Previews (one AI answer each, the same sentence again is
  // free) have their own count.
  bulkEditRunsPerSellerPerDay: 10,
  bulkEditPreviewsPerSellerPerDay: 30,
  bulkEditMaxListings: 200,
  shopSetupPerSellerPerDay: 10,
  shippingHelperPerSellerPerDay: 50,
  packingGuidePerSellerPerDay: 30,
  // Shipping and returns at a glance: new wordings per visitor per day. Wording already made
  // for the same settings is shared by every listing and does not count.
  atAGlancePerVisitorPerDay: 30,
  translatePerVisitorPerDay: 30,
  helpQuestionsPerVisitorPerDay: 20,
  exactItemAiPerVisitorPerDay: 30,
  // Sold out? Closest matches (no AI): new lookups per visitor per day. A listing's matches
  // are kept for an hour and shared by everyone, and those don't count.
  closestMatchesPerVisitorPerDay: 200,
  // Photo descriptions: AI runs per seller per day. A run describes up to 8 new photos; photos
  // already described are never sent again.
  altTextRunsPerSellerPerDay: 40,
  // Get found on Google: new page titles and descriptions per seller per day. A listing whose
  // words haven't changed is not written again and does not count.
  seoRunsPerSellerPerDay: 60,
  // Price help (fix #37): AI price ranges per seller per day. The same item and condition
  // again is answered from memory for a week and does not count.
  priceEstimatePerSellerPerDay: 30,
  // The listing checks a seller asks for right after saving (POST /api/ai/check-listing),
  // which may ask the AI for a knockoff second opinion: asks per seller per day. The listing
  // watcher checks every listing anyway, so a refused ask loses nothing.
  checkListingPerSellerPerDay: 300,
  // A short burst limit for every one-tap feature: uses per person in any 60 seconds
  perMinute: 10,
  visitorAddressFactor: 3,
  // A safety net for the whole site: calls to Claude per day, all features together.
  // Override with the environment variable AI_SITE_DAILY_LIMIT.
  siteCallsPerDay: 1000,
};

// Photos: the browser shrinks each photo to this many pixels on its longest side before it
// sends it (a shrunk photo is usually 100 to 300 KB), and the server refuses anything bigger
// than this many bytes per photo.
const PHOTOS = {
  maxPerSnap: 8,
  longestSidePx: 1024,
  maxBytesPerPhoto: 1024 * 1024,
  // Add all your photos at once: the AI sees at most 2 photos of a group, each at most 512
  // pixels on its longest side and 200 KB. A request carries at most 3 groups.
  matchLongestSidePx: AI_PHOTO_LONGEST_SIDE,
  matchPhotosPerGroup: AI_PHOTOS_PER_GROUP,
  matchMaxBytesPerPhoto: 200 * 1024,
  matchGroupsPerRequest: 3,
};

// How long Claude may take before the site gives up and lets the seller fill in by hand.
const TIMEOUTS_MS = {
  snap: 60 * 1000,
  importBatch: 90 * 1000,
  ask: 30 * 1000,
  photoMatch: 30 * 1000,
  // The one-tap features. A shopper waits for the first few, so they give up sooner.
  sayItSearch: 15 * 1000,
  exactItem: 20 * 1000,
  categoryPicker: 15 * 1000,
  listingBetter: 45 * 1000,
  condition: 45 * 1000,
  boxContents: 45 * 1000,
  photoProof: 30 * 1000,
  knockoffCheck: 30 * 1000,
  bulkEdit: 30 * 1000,
  shopSetup: 30 * 1000,
  shippingHelper: 20 * 1000,
  packingGuide: 20 * 1000,
  atAGlance: 15 * 1000,
  translate: 20 * 1000,
  helpAssistant: 30 * 1000,
  altText: 30 * 1000,
  seo: 30 * 1000,
  priceEstimate: 20 * 1000,
  factTags: 30 * 1000,
};

// Rows of an imported listings file sent to Claude in one call
const IMPORT_ROWS_PER_CALL = 20;

// Saved answers to repeat questions about the same listing are kept this long
const ASK_ANSWER_CACHE_HOURS = 24 * 7;

const isTrue = value => typeof value === 'string' && value.trim().toLowerCase() === 'true';

const hasKey = (env = process.env) =>
  typeof env.ANTHROPIC_API_KEY === 'string' && env.ANTHROPIC_API_KEY.trim().length > 0;

const dailyBudgetUsd = (env = process.env) => {
  const n = parseFloat(env.AI_DAILY_BUDGET_USD);
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_DAILY_BUDGET_USD;
};

/**
 * Which features are on.
 *
 * @param {Object?} env defaults to process.env
 * @param {Object?} options
 * @param {boolean?} options.budgetReached true when today's AI budget is used up: then the
 *   features that need the AI are off until midnight Pacific
 * @returns {Object<string, boolean>} feature => on
 */
// Features that write to listings the seller can't change themselves (the photo proof badge,
// review flags), through the Integration API. They stay off until its keys are set
// (SHARETRIBE_INTEGRATION_CLIENT_ID and SHARETRIBE_INTEGRATION_CLIENT_SECRET).
const NEEDS_INTEGRATION = ['photoProof', 'photoReuse', 'knockoffCheck'];

// Features that are always shown (Brandon, Dec 15, 2026: "keep it on all the time"). Their
// switch turns only their AI check on and off: Photo proof with AI_PHOTO_PROOF_ENABLED off still
// shows its card, and every photo goes to the CapeSwap team for review.
const ALWAYS_SHOWN = ['photoProof'];

const featureSwitches = (env = process.env, { budgetReached = false } = {}) => {
  const aiAvailable = hasKey(env) && !budgetReached;
  // Read here, not at the top, to keep this file free of other server files
  const { hasIntegrationKeys } = require('../capeswapIntegration');
  const integration = hasIntegrationKeys(env);
  return Object.entries(SWITCH_NAMES).reduce((switches, [feature, variable]) => {
    const shown = isTrue(env[variable]) || ALWAYS_SHOWN.includes(feature);
    const switchOn = shown && (integration || !NEEDS_INTEGRATION.includes(feature));
    const on = switchOn && (WORKS_WITHOUT_AI.includes(feature) || aiAvailable);
    return { ...switches, [feature]: on };
  }, {});
};

/**
 * May this feature use the AI right now? (Its switch is on, the key is set; the budget is
 * checked again on every call in claudeClient.js.)
 */
const canUseAi = (feature, env = process.env) => isTrue(env[SWITCH_NAMES[feature]]) && hasKey(env);

/**
 * Is this feature's switch on? (Whether or not the AI can be used right now.) For the parts of
 * a feature that need no AI, such as saving the seller's own changes.
 */
const isSwitchOn = (feature, env = process.env) => isTrue(env[SWITCH_NAMES[feature]]);

const isFeatureOn = (feature, env = process.env) => {
  // Read here, not at the top: budget.js reads this file too
  const budget = require('./budget');
  return !!featureSwitches(env, { budgetReached: budget.isReached(env) })[feature];
};

const model = (env = process.env) => {
  const fromEnv = typeof env.AI_MODEL === 'string' ? env.AI_MODEL.trim() : '';
  return fromEnv || DEFAULT_MODEL;
};

const siteCallsPerDay = (env = process.env) => {
  const n = parseInt(env.AI_SITE_DAILY_LIMIT, 10);
  return Number.isFinite(n) && n >= 0 ? n : LIMITS.siteCallsPerDay;
};

module.exports = {
  NEEDS_INTEGRATION,
  ALWAYS_SHOWN,
  DEFAULT_MODEL,
  SWITCH_NAMES,
  WORKS_WITHOUT_AI,
  DEFAULT_DAILY_BUDGET_USD,
  dailyBudgetUsd,
  canUseAi,
  LIMITS,
  PHOTOS,
  TIMEOUTS_MS,
  IMPORT_ROWS_PER_CALL,
  ASK_ANSWER_CACHE_HOURS,
  featureSwitches,
  isFeatureOn,
  isSwitchOn,
  hasKey,
  model,
  siteCallsPerDay,
};
