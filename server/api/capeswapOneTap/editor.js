/**
 * CapeSwap one-tap seller tools in the listing editor.
 *
 * POST /api/ai/listing-better   feature 4, Make my listing better
 * POST /api/ai/condition        feature 5, Condition in 3 taps
 * POST /api/ai/box-contents     feature 6, What's in the box
 * POST /api/ai/category         feature 3, Smart category picker
 * POST /api/ai/shop-setup       feature 17, Shop set up in 1 minute (the bio)
 * POST /api/ai/shipping-helper  feature 10, Shipping price helper
 * POST /api/ai/packing-tips     feature 11, How to pack this (the AI tips)
 * POST /api/ai/price-estimate   price help on the price step (fix #37), the AI's price range
 *
 * Each needs a signed-in seller and has its own daily count per seller. When the AI is off or
 * fails, the editor simply stays as it is: the seller fills things in by hand.
 */
const marketplaceSetup = require('../../api-util/capeswapAi/marketplaceSetup');
const listingBetter = require('../../api-util/capeswapAi/listingBetter');
const conditionLine = require('../../api-util/capeswapAi/conditionLine');
const boxContents = require('../../api-util/capeswapAi/boxContents');
const categoryPicker = require('../../api-util/capeswapAi/categoryPicker');
const factTags = require('../../api-util/capeswapAi/factTags');
const shopSetup = require('../../api-util/capeswapAi/shopSetup');
const shippingHelper = require('../../api-util/capeswapAi/shippingHelper');
const packingGuide = require('../../api-util/capeswapAi/packingGuide');
const priceEstimate = require('../../api-util/capeswapAi/priceEstimate');
const packingCore = require('../../../src/util/capeswapPackingCore');
const budget = require('../../api-util/capeswapAi/budget');
const { getIntegrationClient } = require('../../api-util/capeswapIntegration');
const { createAnswerCache, cacheKey, DAY_MS } = require('../../api-util/capeswapAi/answerCache');
const { readFormValues, ownListingPhotos } = require('../../api-util/capeswapAi/listingTools');
const { createVisitorLimiter } = require('../../api-util/capeswapAi/visitorLimits');
const { getSdk, settings, sendError, sendOk, userIdOrNull, runLimited } = require('./common');

const { LIMITS } = settings;
const perSeller = perDay => createVisitorLimiter({ perDay, perMinute: LIMITS.perMinute });

const limiters = {
  listingBetter: perSeller(LIMITS.listingBetterPerSellerPerDay),
  condition: perSeller(LIMITS.conditionPerSellerPerDay),
  boxContents: perSeller(LIMITS.boxContentsPerSellerPerDay),
  categoryPicker: perSeller(LIMITS.categoryPickerPerSellerPerDay),
  factTags: perSeller(LIMITS.factTagsPerSellerPerDay),
  shopSetup: perSeller(LIMITS.shopSetupPerSellerPerDay),
  shippingHelper: perSeller(LIMITS.shippingHelperPerSellerPerDay),
  packingGuide: perSeller(LIMITS.packingGuidePerSellerPerDay),
  priceEstimate: perSeller(LIMITS.priceEstimatePerSellerPerDay),
};

// The same item in the same condition gets the same range: kept a week
const priceAnswers = createAnswerCache({ ttlMs: 7 * DAY_MS });

// Packing tips by category and item type: kept a month
const packingAnswers = createAnswerCache({ ttlMs: 30 * DAY_MS });

// The same kind of item gets the same box: kept a week
const shippingAnswers = createAnswerCache({ ttlMs: 7 * DAY_MS });

// The same title gets the same categories: kept a week
const categoryAnswers = createAnswerCache({ ttlMs: 7 * DAY_MS });

// The AI's guess for an item is the same for everyone selling it: kept a week
const boxGuesses = createAnswerCache({ ttlMs: 7 * DAY_MS });

/**
 * Checks the switch and that a seller is signed in, and loads the listing setup.
 *
 * @returns {Promise<{ sdk, userId, setup }|null>} null when an error was already sent
 */
const startSellerTool = async (req, res, feature) => {
  if (!settings.isFeatureOn(feature)) {
    sendError(res, 'off');
    return null;
  }
  const sdk = getSdk(req, res);
  const userId = await userIdOrNull(sdk);
  if (!userId) {
    sendError(res, 'login');
    return null;
  }
  try {
    const setup = await marketplaceSetup.loadSetup(sdk);
    return { sdk, userId, setup };
  } catch (e) {
    sendError(res, 'failed');
    return null;
  }
};

/**
 * POST /api/ai/listing-better with { listingId?, values }
 * Answers { ok, suggestion: { title, description, fields }, left }
 */
const makeListingBetter = async (req, res) => {
  const ctx = await startSellerTool(req, res, 'listingBetter');
  if (!ctx) {
    return;
  }
  const values = readFormValues(req.body?.values, ctx.setup);
  if (!values.title.trim() && !values.description.trim()) {
    return sendError(res, 'bad-request');
  }
  const photos = await ownListingPhotos(ctx.sdk, req.body?.listingId, 4);
  if (!photos.found) {
    return sendError(res, 'not-found');
  }
  const result = await runLimited({
    req,
    res,
    userId: ctx.userId,
    limiter: limiters.listingBetter,
    feature: 'listingBetter',
    compute: () => listingBetter.suggest({ values, photoUrls: photos.photoUrls, setup: ctx.setup }),
  });
  if (!result) {
    return;
  }
  return sendOk(res, { suggestion: result.value, left: result.left });
};

/**
 * POST /api/ai/condition with { answers: { box, contents, flaws }, note?, photos?, title? }
 * Answers { ok, line, left }. When it fails, the editor writes a plain line from the answers.
 */
const conditionTaps = async (req, res) => {
  const ctx = await startSellerTool(req, res, 'condition');
  if (!ctx) {
    return;
  }
  const answers = conditionLine.readAnswers(req.body?.answers);
  if (!answers) {
    return sendError(res, 'bad-request');
  }
  const note = conditionLine.readNote(req.body?.note);
  const photos = conditionLine.readPhotos(req.body?.photos);
  const title = typeof req.body?.title === 'string' ? req.body.title : '';
  const result = await runLimited({
    req,
    res,
    userId: ctx.userId,
    limiter: limiters.condition,
    feature: 'condition',
    compute: () => conditionLine.writeLine({ answers, note, photos, title }),
  });
  if (!result) {
    return;
  }
  return sendOk(res, { line: result.value.line, left: result.left });
};

/**
 * POST /api/ai/box-contents with { identity: { brand, line, itemNumber, edition, title } }
 * Answers { ok, itemKey, source: 'sellers'|'ai'|'none', items, sellers?, left? }.
 * Lists earlier sellers confirmed come first and cost nothing.
 */
const whatsInTheBox = async (req, res) => {
  const ctx = await startSellerTool(req, res, 'boxContents');
  if (!ctx) {
    return;
  }
  const identity = boxContents.readIdentity(req.body?.identity);
  const itemKey = boxContents.itemKeyOf(identity);
  if (!itemKey) {
    return sendError(res, 'bad-request');
  }

  try {
    const byKey = await boxContents.loadConfirmedLists({
      client: getIntegrationClient(),
      sdk: ctx.sdk,
    });
    const confirmed = boxContents.confirmedFor(byKey, itemKey);
    if (confirmed) {
      return sendOk(res, { itemKey, source: 'sellers', ...confirmed });
    }
  } catch (e) {
    // Reading the saved lists failed: the AI's guess still helps
  }

  const result = await runLimited({
    req,
    res,
    userId: ctx.userId,
    limiter: limiters.boxContents,
    cache: boxGuesses,
    feature: 'boxContents',
    key: itemKey,
    compute: () => boxContents.guessContents(identity),
  });
  if (!result) {
    return;
  }
  const items = result.value;
  return sendOk(res, {
    itemKey,
    source: items.length > 0 ? 'ai' : 'none',
    items,
    left: result.left,
  });
};

/**
 * POST /api/ai/category with { title }
 * Answers { ok, sure, choices: [{ categoryPath, categoryLabel, universe, universeLabel }] }
 */
const pickCategory = async (req, res) => {
  const ctx = await startSellerTool(req, res, 'categoryPicker');
  if (!ctx) {
    return;
  }
  const title = categoryPicker.cleanTitle(req.body?.title);
  if (title.length < 3) {
    return sendError(res, 'bad-request');
  }
  const result = await runLimited({
    req,
    res,
    userId: ctx.userId,
    limiter: limiters.categoryPicker,
    cache: categoryAnswers,
    feature: 'categoryPicker',
    key: cacheKey('categoryPicker', title.toLowerCase(), JSON.stringify(ctx.setup)),
    compute: () => categoryPicker.pick({ title, setup: ctx.setup }),
  });
  if (!result) {
    return;
  }
  return sendOk(res, { ...result.value, left: result.left });
};

/**
 * CapeSwap Collector fact tags (22 features, 21).
 * POST /api/ai/fact-tags with { listingId?, title, description? }
 * Answers { ok, tags: [{ tag, reason }], keyIssueNote, left }. Suggestions only: the seller
 * ticks the ones that are true, and the form saves them.
 */
const suggestFactTags = async (req, res) => {
  const ctx = await startSellerTool(req, res, 'factTags');
  if (!ctx) {
    return;
  }
  const words = factTags.readListingWords(req.body);
  if (words.title.length < 3) {
    return sendError(res, 'bad-request');
  }
  const photos = await ownListingPhotos(ctx.sdk, req.body?.listingId, factTags.MAX_PHOTOS);
  if (!photos.found) {
    return sendError(res, 'not-found');
  }
  const result = await runLimited({
    req,
    res,
    userId: ctx.userId,
    limiter: limiters.factTags,
    feature: 'factTags',
    compute: () => factTags.suggest({ ...words, photoUrls: photos.photoUrls }),
  });
  if (!result) {
    return;
  }
  return sendOk(res, { ...result.value, left: result.left });
};

/**
 * POST /api/ai/shop-setup with { answers: { universes, categories, shipDays, returns, sentence } }
 * Answers { ok, bio, left }. The page saves nothing itself: the seller confirms first.
 */
const draftShopBio = async (req, res) => {
  const ctx = await startSellerTool(req, res, 'shopSetup');
  if (!ctx) {
    return;
  }
  const answers = shopSetup.readAnswers(req.body?.answers, ctx.setup);
  if (!answers) {
    return sendError(res, 'bad-request');
  }
  const result = await runLimited({
    req,
    res,
    userId: ctx.userId,
    limiter: limiters.shopSetup,
    feature: 'shopSetup',
    compute: () => shopSetup.draftBio(answers),
  });
  if (!result) {
    return;
  }
  return sendOk(res, { bio: result.value, left: result.left });
};

/**
 * POST /api/ai/shipping-helper with { listingId }
 * Answers { ok, box, weightPounds, why, estimate: { cents, signatureAndInsurance }, left }
 */
const suggestShipping = async (req, res) => {
  const ctx = await startSellerTool(req, res, 'shippingHelper');
  if (!ctx) {
    return;
  }
  const { found, photoUrls, listing } = await ownListingPhotos(ctx.sdk, req.body?.listingId, 1);
  if (!found || !listing) {
    return sendError(res, 'not-found');
  }
  const about = shippingHelper.describeListing(listing, ctx.setup);
  const result = await runLimited({
    req,
    res,
    userId: ctx.userId,
    limiter: limiters.shippingHelper,
    cache: shippingAnswers,
    feature: 'shippingHelper',
    key: cacheKey(
      'shippingHelper',
      about.title.toLowerCase(),
      about.category || '',
      JSON.stringify(about.details)
    ),
    compute: () => shippingHelper.suggestBox({ listing, setup: ctx.setup, photoUrls }),
  });
  if (!result) {
    return;
  }
  const { box, weightPounds, why } = result.value;
  const estimate = shippingHelper.estimateFor({
    box,
    weightPounds,
    price: listing.attributes?.price,
  });
  return sendOk(res, { box, weightPounds, why, estimate, left: result.left });
};

/**
 * POST /api/ai/price-estimate with { listingId } (the seller's own listing)
 * Answers { ok, estimate: { lowCents, highCents } | null, left }. Null: the AI wasn't sure.
 */
const estimatePrice = async (req, res) => {
  const ctx = await startSellerTool(req, res, 'priceEstimate');
  if (!ctx) {
    return;
  }
  const { found, listing } = await ownListingPhotos(ctx.sdk, req.body?.listingId, 1);
  if (!found || !listing) {
    return sendError(res, 'not-found');
  }
  const about = priceEstimate.aboutListing(listing, ctx.setup);
  if (!about.title.trim()) {
    return sendError(res, 'bad-request');
  }
  const result = await runLimited({
    req,
    res,
    userId: ctx.userId,
    limiter: limiters.priceEstimate,
    cache: priceAnswers,
    feature: 'priceEstimate',
    key: cacheKey(
      'priceEstimate',
      about.title.toLowerCase(),
      about.category || '',
      JSON.stringify(about.details),
      about.description.toLowerCase()
    ),
    compute: () => priceEstimate.estimateRange({ listing, setup: ctx.setup }),
  });
  if (!result) {
    return;
  }
  return sendOk(res, { estimate: result.value || null, left: result.left });
};

/**
 * POST /api/ai/packing-tips with { listingId } (the seller's own listing: in the editor, or
 * the item of one of their sales)
 * Answers { ok, tips: [] , left }. The steps themselves need no AI and are not sent here.
 */
const packingTips = async (req, res) => {
  // The steps work with the switch alone; the tips also need the AI and today's budget
  if (
    !settings.isFeatureOn('packingGuide') ||
    !settings.canUseAi('packingGuide') ||
    budget.isReached()
  ) {
    return sendError(res, 'off');
  }
  const ctx = await startSellerTool(req, res, 'packingGuide');
  if (!ctx) {
    return;
  }
  const { found, listing } = await ownListingPhotos(ctx.sdk, req.body?.listingId, 1);
  if (!found || !listing) {
    return sendError(res, 'not-found');
  }
  const { title = '', publicData = {} } = listing.attributes || {};
  const kind = packingCore.packingKind(publicData, title);
  const categoryId = [3, 2, 1].map(i => publicData[`categoryLevel${i}`]).find(Boolean) || '';
  const result = await runLimited({
    req,
    res,
    userId: ctx.userId,
    limiter: limiters.packingGuide,
    cache: packingAnswers,
    feature: 'packingGuide',
    key: cacheKey('packingGuide', categoryId, packingGuide.itemTypeOf(listing, kind)),
    compute: () => packingGuide.tipsFor({ listing, setup: ctx.setup }),
  });
  if (!result) {
    return;
  }
  return sendOk(res, { tips: result.value, left: result.left });
};

module.exports = {
  suggestFactTags,
  estimatePrice,
  packingTips,
  packingAnswers,
  suggestShipping,
  shippingAnswers,
  draftShopBio,
  pickCategory,
  categoryAnswers,
  makeListingBetter,
  conditionTaps,
  whatsInTheBox,
  startSellerTool,
  limiters,
  boxGuesses,
};
