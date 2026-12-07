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

// The switches. A feature is on only when its variable says "true" and a key is set.
// Off, or no key: its button is not shown and the site works as before.
// photoMatch is the AI part of "Add all your photos at once" on the eBay import page: when it is
// off, the photo area still works (photos named for a draft still find it), and the seller sorts
// the rest by hand.
const SWITCH_NAMES = {
  snap: 'AI_SNAP_ENABLED',
  import: 'AI_IMPORT_ENABLED',
  ask: 'AI_ASK_ENABLED',
  photoMatch: 'AI_PHOTO_MATCH_ENABLED',
};

// How much each person may use, per day (days start at midnight UTC) and per minute.
const LIMITS = {
  // Snap and list: photo checks per seller per day
  snapPerSellerPerDay: 30,
  // Bring my eBay store: files per seller per day, and rows read from one file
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
};

// Rows of an eBay file sent to Claude in one call
const IMPORT_ROWS_PER_CALL = 20;

// Saved answers to repeat questions about the same listing are kept this long
const ASK_ANSWER_CACHE_HOURS = 24 * 7;

const isTrue = value => typeof value === 'string' && value.trim().toLowerCase() === 'true';

const hasKey = (env = process.env) =>
  typeof env.ANTHROPIC_API_KEY === 'string' && env.ANTHROPIC_API_KEY.trim().length > 0;

/**
 * Which features are on.
 *
 * @param {Object?} env defaults to process.env
 * @returns {{ snap: boolean, import: boolean, ask: boolean, photoMatch: boolean }}
 */
const featureSwitches = (env = process.env) => {
  const keySet = hasKey(env);
  return Object.entries(SWITCH_NAMES).reduce(
    (switches, [feature, variable]) => ({
      ...switches,
      [feature]: keySet && isTrue(env[variable]),
    }),
    {}
  );
};

const isFeatureOn = (feature, env = process.env) => !!featureSwitches(env)[feature];

const model = (env = process.env) => {
  const fromEnv = typeof env.AI_MODEL === 'string' ? env.AI_MODEL.trim() : '';
  return fromEnv || DEFAULT_MODEL;
};

const siteCallsPerDay = (env = process.env) => {
  const n = parseInt(env.AI_SITE_DAILY_LIMIT, 10);
  return Number.isFinite(n) && n >= 0 ? n : LIMITS.siteCallsPerDay;
};

module.exports = {
  DEFAULT_MODEL,
  SWITCH_NAMES,
  LIMITS,
  PHOTOS,
  TIMEOUTS_MS,
  IMPORT_ROWS_PER_CALL,
  ASK_ANSWER_CACHE_HOURS,
  featureSwitches,
  isFeatureOn,
  hasKey,
  model,
  siteCallsPerDay,
};
