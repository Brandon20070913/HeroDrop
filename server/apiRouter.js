/**
 * This file contains server side endpoints that can be used to perform backend
 * tasks that can not be handled in the browser.
 *
 * The endpoints should not clash with the application routes. Therefore, the
 * endpoints are prefixed in the main server where this file is used.
 */

const express = require('express');
const bodyParser = require('body-parser');
const { deserialize } = require('./api-util/sdk');

const initiateLoginAs = require('./api/initiate-login-as');
const loginAs = require('./api/login-as');
const transactionLineItems = require('./api/transaction-line-items');
const initiatePrivileged = require('./api/initiate-privileged');
const transitionPrivileged = require('./api/transition-privileged');
const deleteAccount = require('./api/delete-account');
const promoCheck = require('./api/promo-check');
const exchangeRates = require('./api/exchange-rates');
const capeswapAi = require('./api/capeswap-ai');
const oneTapSearch = require('./api/capeswapOneTap/search');
const oneTapEditor = require('./api/capeswapOneTap/editor');
const oneTapBulkEdit = require('./api/capeswapOneTap/bulkEdit');
const oneTapPhotoProof = require('./api/capeswapOneTap/photoProof');
const oneTapAtAGlance = require('./api/capeswapOneTap/atAGlance');
const oneTapClosestMatches = require('./api/capeswapOneTap/closestMatches');
const oneTapTranslate = require('./api/capeswapOneTap/translate');
const oneTapHelp = require('./api/capeswapOneTap/helpAssistant');
const oneTapAltText = require('./api/capeswapOneTap/altText');
const oneTapSeo = require('./api/capeswapOneTap/seo');
const oneTapCheckListing = require('./api/capeswapOneTap/checkListing');
const capeswapCollection = require('./api/capeswap-collection');
const capeswapInterest = require('./api/capeswapInterest');
const capeswapListingStats = require('./api/capeswapListingStats');
const capeswapAway = require('./api/capeswapAway');
const capeswapPriceHelp = require('./api/capeswapPriceHelp');
const capeswapPayoutPreview = require('./api/capeswapPayoutPreview');
const capeswapHallOfFame = require('./api/capeswapHallOfFame');
const capeswapQuestions = require('./api/capeswapQuestions');
const capeswapRecentSales = require('./api/capeswapRecentSales');
const capeswapLeaderboards = require('./api/capeswapLeaderboards');
// CapeSwap search counts (fix #3): menu links and search suggestions that find nothing are hidden
const capeswapSearchCounts = require('./api/capeswapSearchCounts');
// CapeSwap search filters (RR-12): the item counts beside the filters on the search page
const capeswapFilterCounts = require('./api/capeswapFilterCounts');
// CapeSwap report window (fix #19): the buyer says the order arrived; the countdown runs from it
const capeswapReportWindow = require('./api/capeswapReportWindow');
const capeswapOrderTracking = require('./api/capeswapOrderTracking');
const capeswapClaims = require('./api/capeswapClaims');
const capeswapAntiScam = require('./api/capeswapAntiScam');
const capeswapProtection = require('./api/capeswapProtection');
// CapeSwap listing reports (fix #42): "Report this listing" and its queue on /admin/review
const capeswapListingReports = require('./api/capeswapListingReports');
const capeswapReview = require('./api/capeswap-review');
const capeswapSafety = require('./api/capeswapSafety');
const capeswapShelfShots = require('./api/capeswapShelfShots');
const capeswapDeals = require('./api/capeswapDeals');
const capeswapPickup = require('./api/capeswapPickup');
const capeswapEmail = require('./api/capeswapEmail');
const capeswapSellerReliability = require('./api/capeswapSellerReliability');
const capeswapOneMoreDay = require('./api/capeswapOneMoreDay');
const capeswapShipPhoto = require('./api/capeswapShipPhoto');
const capeswapAccountNotice = require('./api/capeswapAccountNotice');
const capeswapSpelling = require('./api/capeswapSpelling');
const capeswapDisputePhotos = require('./api/capeswapDisputePhotos');
const capeswapMembershipBilling = require('./api/capeswapMembershipBilling');
const capeswapBuyerPause = require('./api/capeswapBuyerPause');
const capeswapRewards = require('./api/capeswapRewards');
const capeswapLabels = require('./api/capeswapLabels');
const capeswapCheckoutFast = require('./api/capeswapCheckoutFast');
const capeswapCheckoutWallets = require('./api/capeswapCheckoutWallets');
const capeswapPriceCheck = require('./api/capeswapPriceCheck');
const capeswapOffers = require('./api/capeswapOffers');
const capeswapLaunchMode = require('./api-util/capeswapLaunchMode');
const capeswapKlarna = require('./api/capeswapKlarna');
const capeswapAlerts = require('./api/capeswapAlerts');
const capeswapFollows = require('./api/capeswapFollows');
const capeswapSwitches = require('./api/capeswapSwitches');
const { requireFeature22 } = require('./api-util/capeswapFeatures22/switches');
const firstsPrivatePhotos = require('./api/capeswapFirsts/privatePhotos');
const firstsReview = require('./api/capeswapFirsts/review');
const firstsPhotoRequests = require('./api/capeswapFirsts/photoRequests');
const firstsReceipt = require('./api/capeswapFirsts/receipt');
const firstsReturns = require('./api/capeswapFirsts/returns');
const firstsWeather = require('./api/capeswapFirsts/weatherAlert');
const firstsPacking = require('./api/capeswapFirsts/packingScore');
const firstsHistory = require('./api/capeswapFirsts/history');

const createUserWithIdp = require('./api/auth/createUserWithIdp');

const { authenticateFacebook, authenticateFacebookCallback } = require('./api/auth/facebook');
const { authenticateGoogle, authenticateGoogleCallback } = require('./api/auth/google');

const router = express.Router();

// ================ API router middleware: ================ //

// Parse Transit body first to a string
router.use(
  bodyParser.text({
    type: 'application/transit+json',
  })
);

// Deserialize Transit body string to JS data
router.use((req, res, next) => {
  if (req.get('Content-Type') === 'application/transit+json' && typeof req.body === 'string') {
    try {
      req.body = deserialize(req.body);
    } catch (e) {
      console.error('Failed to parse request body as Transit:');
      console.error(e);
      res.status(400).send('Invalid Transit in request body.');
      return;
    }
  }
  next();
});

// ================ API router endpoints: ================ //

router.get('/initiate-login-as', initiateLoginAs);
router.get('/login-as', loginAs);
router.post('/transaction-line-items', transactionLineItems);
router.post('/initiate-privileged', initiatePrivileged);
router.post('/transition-privileged', transitionPrivileged);
router.post('/delete-account', deleteAccount);
// HeroDrop grand opening offer: may this buyer use this promo code?
router.post('/promo-check', promoCheck);
// HeroDrop display currency: today's exchange rates, for showing price estimates only
router.get('/exchange-rates', exchangeRates);
// CapeSwap AI features (server/api/capeswap-ai.js). Each has its own JSON size limit.
router.get('/ai/features', capeswapAi.features);
router.post('/ai/snap', bodyParser.json({ limit: '12mb' }), capeswapAi.snap);
router.post('/ai/import/read', bodyParser.json({ limit: '6mb' }), capeswapAi.importRead);
router.post('/ai/import/map', bodyParser.json({ limit: '10kb' }), capeswapAi.importMap);
router.post('/ai/ask', bodyParser.json({ limit: '10kb' }), capeswapAi.askAboutItem);
router.post('/ai/photos/start', bodyParser.json({ limit: '10kb' }), capeswapAi.photosStart);
router.post('/ai/photos/match', bodyParser.json({ limit: '2mb' }), capeswapAi.photosMatch);

// CapeSwap one-tap AI features (server/api/capeswapOneTap/)
router.post('/ai/search', bodyParser.json({ limit: '5kb' }), oneTapSearch.search);
router.post('/ai/exact-item', bodyParser.json({ limit: '2kb' }), oneTapSearch.exactItem);
router.post(
  '/ai/listing-better',
  bodyParser.json({ limit: '40kb' }),
  oneTapEditor.makeListingBetter
);
router.post('/ai/condition', bodyParser.json({ limit: '8mb' }), oneTapEditor.conditionTaps);
router.post('/ai/box-contents', bodyParser.json({ limit: '5kb' }), oneTapEditor.whatsInTheBox);
router.post('/ai/category', bodyParser.json({ limit: '5kb' }), oneTapEditor.pickCategory);
// CapeSwap Collector fact tags (22 features, 21): the AI suggests, the seller confirms
router.post(
  '/ai/fact-tags',
  requireFeature22('factTags'),
  bodyParser.json({ limit: '10kb' }),
  oneTapEditor.suggestFactTags
);
router.post('/ai/shop-setup', bodyParser.json({ limit: '5kb' }), oneTapEditor.draftShopBio);
router.post('/ai/shipping-helper', bodyParser.json({ limit: '5kb' }), oneTapEditor.suggestShipping);
router.post('/ai/packing-tips', bodyParser.json({ limit: '5kb' }), oneTapEditor.packingTips);
router.post('/ai/price-estimate', bodyParser.json({ limit: '2kb' }), oneTapEditor.estimatePrice);
router.post('/ai/at-a-glance', bodyParser.json({ limit: '2kb' }), oneTapAtAGlance.wording);
router.get('/ai/closest-matches', oneTapClosestMatches.closest);
router.post('/ai/translate', bodyParser.json({ limit: '2kb' }), oneTapTranslate.translate);
router.post('/ai/help', bodyParser.json({ limit: '2kb' }), oneTapHelp.ask);
router.post('/ai/alt-text', bodyParser.json({ limit: '20kb' }), oneTapAltText.write);
router.post('/ai/seo', bodyParser.json({ limit: '2kb' }), oneTapSeo.write);
router.post('/ai/bulk-edit/preview', bodyParser.json({ limit: '5kb' }), oneTapBulkEdit.preview);
router.post('/ai/bulk-edit/apply', bodyParser.json({ limit: '40kb' }), oneTapBulkEdit.apply);
router.post('/ai/bulk-edit/undo', bodyParser.json({ limit: '2kb' }), oneTapBulkEdit.undo);
router.get('/ai/bulk-edit/last', oneTapBulkEdit.lastRun);
router.post('/ai/photo-proof/start', bodyParser.json({ limit: '5kb' }), oneTapPhotoProof.start);
router.post('/ai/photo-proof/check', bodyParser.json({ limit: '8mb' }), oneTapPhotoProof.check);
router.post('/ai/photo-proof/confirm', bodyParser.json({ limit: '5kb' }), oneTapPhotoProof.confirm);
router.post(
  '/ai/check-listing',
  bodyParser.json({ limit: '5kb' }),
  oneTapCheckListing.checkListing
);
// CapeSwap collection values: the owner's own collection, brought up to date (no body)
router.post('/capeswap/collection/refresh', capeswapCollection.refresh);
// CapeSwap listing stats (fix #33): one item page view; the hearts on the seller's listings
router.post('/capeswap/listing-view', bodyParser.json({ limit: '1kb' }), capeswapListingStats.view);
router.get('/capeswap/listing-stats', capeswapListingStats.stats);

// CapeSwap (Rival Radar, finding 17): "3 hearts" and "2 people have this in their cart"
router.get('/capeswap/interest', capeswapInterest.totals);
router.post('/capeswap/interest/changed', capeswapInterest.changed);
// CapeSwap away mode (fix #34): is it on; turn it on with a date; turn it off
router.get('/capeswap/away', capeswapAway.status);
router.post('/capeswap/away/on', bodyParser.json({ limit: '1kb' }), capeswapAway.turnOn);
router.post('/capeswap/away/off', bodyParser.json({ limit: '1kb' }), capeswapAway.turnOff);
// CapeSwap price help (fix #37): CapeSwap sales of the same item, for the price step
router.get('/capeswap/price-help', capeswapPriceHelp.sales);
// CapeSwap trust rebuild (4-4): "You receive $X" for the seller's own listing at a typed price
router.get('/capeswap/payout-preview', capeswapPayoutPreview.preview);
// CapeSwap trust rebuild (6-3): the Hall of Fame list (Legends), for everyone
router.get('/capeswap/hall-of-fame', capeswapHallOfFame.list);
// CapeSwap trust rebuild (6-4): this month's leaderboards, for everyone. 404 while the
// "leaderboards" or "ranks" switch is off.
router.get('/capeswap/leaderboards', (req, res) => capeswapLeaderboards.leaderboards(req, res));
// CapeSwap trust rebuild (1-6): public questions and answers on a listing. 404 while the
// "publicQuestions" switch is off.
router.post('/capeswap/questions', bodyParser.json({ limit: '4kb' }), (req, res) =>
  capeswapQuestions.ask(req, res)
);
router.post('/capeswap/questions/answer', bodyParser.json({ limit: '6kb' }), (req, res) =>
  capeswapQuestions.answer(req, res)
);
router.get('/capeswap/questions/askers', (req, res) => capeswapQuestions.askers(req, res));
// CapeSwap trust rebuild (1-7): recent sale prices of a listing's item. 404 while the
// "recentSales" switch is off.
router.get('/capeswap/recent-sales', (req, res) => capeswapRecentSales.recentSales(req, res));
router.post(
  '/capeswap/search-counts',
  bodyParser.json({ limit: '96kb' }),
  capeswapSearchCounts.counts
);
// CapeSwap search filters (RR-12): open to everyone, like the search page itself
router.post(
  '/capeswap/filter-counts',
  bodyParser.json({ limit: '96kb' }),
  capeswapFilterCounts.counts
);
// CapeSwap new 12 (5): "Did you mean ...?" for a search that found nothing. 404 while its
// switch (NEW12_SPELLING_HELP_ENABLED) is off.
router.get('/capeswap/spelling', (req, res) => capeswapSpelling.suggest(req, res));
router.post('/capeswap/order-arrived', bodyParser.json({ limit: '1kb' }), (req, res) =>
  capeswapReportWindow.arrived(req, res)
);
// CapeSwap launch basics, Build 5: the seller saves the tracking number of a shipped order.
// 404 while Build 5 is off.
router.post('/capeswap/order-tracking', bodyParser.json({ limit: '1kb' }), (req, res) =>
  capeswapOrderTracking.save(req, res)
);
router.post('/capeswap/listing-report', bodyParser.json({ limit: '1kb' }), (req, res) =>
  capeswapListingReports.report(req, res)
);
router.get('/capeswap/listing-reports', (req, res) => capeswapListingReports.list(req, res));
router.post('/capeswap/listing-reports/decide', bodyParser.json({ limit: '1kb' }), (req, res) =>
  capeswapListingReports.decide(req, res)
);
// CapeSwap review page (/admin/review): only for the emails in ADMIN_EMAILS, checked there
// CapeSwap 20 Firsts (server/api/capeswapFirsts/). Each address answers 404 while its feature is off.
router.post(
  '/firsts/private-photo',
  express.raw({ type: ['image/jpeg', 'image/png'], limit: '10mb' }),
  firstsPrivatePhotos.upload
);
router.get('/firsts/private-photo/link', firstsPrivatePhotos.link);
router.get('/firsts/review', firstsReview.list);
router.post('/firsts/review/decide', bodyParser.json({ limit: '5kb' }), firstsReview.decide);
router.post('/firsts/photo-requests', bodyParser.json({ limit: '2kb' }), (req, res) =>
  firstsPhotoRequests.ask(req, res)
);
router.post('/firsts/photo-requests/answer', bodyParser.json({ limit: '2kb' }), (req, res) =>
  firstsPhotoRequests.answer(req, res)
);
router.post('/firsts/receipt', bodyParser.json({ limit: '2kb' }), (req, res) =>
  firstsReceipt.save(req, res)
);
router.post('/firsts/returns/photos', bodyParser.json({ limit: '2kb' }), (req, res) =>
  firstsReturns.photos(req, res)
);
router.get('/firsts/returns/compare-photos', (req, res) => firstsReturns.comparePhotos(req, res));
router.post('/firsts/returns/compare', bodyParser.json({ limit: '2kb' }), (req, res) =>
  firstsReturns.compare(req, res)
);
// CapeSwap Heat & Rain Alert (14): the seller's forecast check, and their ship-from ZIP
router.get('/firsts/weather', (req, res) => firstsWeather.check(req, res));
router.post('/firsts/weather/ship-from', bodyParser.json({ limit: '1kb' }), (req, res) =>
  firstsWeather.saveShipFrom(req, res)
);
// CapeSwap Packing Score (15): the buyer rates the packing of a delivered order
router.post('/firsts/packing', bodyParser.json({ limit: '1kb' }), (req, res) =>
  firstsPacking.rate(req, res)
);
// CapeSwap History (17): "Sell this on CapeSwap" on a completed order
router.post('/firsts/history/start', bodyParser.json({ limit: '1kb' }), (req, res) =>
  firstsHistory.start(req, res)
);
router.post('/firsts/history/link', bodyParser.json({ limit: '1kb' }), (req, res) =>
  firstsHistory.link(req, res)
);

// CapeSwap 22 features, batch 1: safety (server/api/capeswapSafety.js). Each address answers
// 404 while its feature is off.
const smallJson = bodyParser.json({ limit: '2kb' });
router.get(
  '/capeswap/safety/seller-limits',
  requireFeature22('sellerLimits'),
  capeswapSafety.sellerLimitsStatus
);
router.get('/capeswap/safety/links', requireFeature22('verifiedLinks'), capeswapSafety.linksStatus);
router.post(
  '/capeswap/safety/links/request',
  requireFeature22('verifiedLinks'),
  smallJson,
  capeswapSafety.linksRequest
);
router.post(
  '/capeswap/safety/links/remove',
  requireFeature22('verifiedLinks'),
  smallJson,
  capeswapSafety.linksRemove
);
router.post(
  '/capeswap/safety/report',
  requireFeature22('blockReport'),
  smallJson,
  capeswapSafety.report
);
router.post(
  '/capeswap/safety/block',
  requireFeature22('blockReport'),
  smallJson,
  capeswapSafety.block
);
router.post(
  '/capeswap/safety/unblock',
  requireFeature22('blockReport'),
  smallJson,
  capeswapSafety.unblock
);
router.get('/capeswap/admin/safety', capeswapSafety.adminList);
router.post('/capeswap/admin/safety/decide', smallJson, capeswapSafety.adminDecide);

// CapeSwap Shelf shot reviews (22 features, 22): a buyer adds photos to their review; the
// home page row reads the approved ones. Approving happens through the admin inbox above.
router.post(
  '/capeswap/shelf-shots/submit',
  requireFeature22('shelfShots'),
  smallJson,
  capeswapShelfShots.submit
);
router.get('/capeswap/shelf-shots/fresh', requireFeature22('shelfShots'), capeswapShelfShots.fresh);
router.post(
  '/capeswap/admin/shelf-shots/take-down',
  requireFeature22('shelfShots'),
  smallJson,
  capeswapShelfShots.takeDown
);
router.post('/capeswap/admin/founding-seller', smallJson, capeswapSafety.foundingSeller);

// CapeSwap deals (22 features, Batch 3): the money features' own addresses. Each answers 404
// while its feature is switched off.
// CapeSwap Local pickup with a handoff code (22 features, 9)
router.get('/capeswap/pickup/:id', requireFeature22('localPickup'), capeswapPickup.status);
router.post(
  '/capeswap/pickup/:id/confirm',
  requireFeature22('localPickup'),
  smallJson,
  capeswapPickup.confirm
);
// CapeSwap Cart reminder email (22 features, 11). Unsubscribing and the email settings
// answer even while the feature is off, so a link in an old email never stops working.
router.post('/capeswap/email/unsubscribe', smallJson, capeswapEmail.unsubscribe);
router.post('/capeswap/email/preferences', smallJson, capeswapEmail.preferences);
router.get(
  '/capeswap/admin/cart-reminders',
  requireFeature22('cartReminder'),
  capeswapEmail.adminCartReminders
);
router.post(
  '/capeswap/admin/cart-reminders/preview',
  requireFeature22('cartReminder'),
  smallJson,
  capeswapEmail.adminCartPreview
);
// Sends the admin their own cart's email through the real email service, to see it works
router.post(
  '/capeswap/admin/cart-reminders/test',
  requireFeature22('cartReminder'),
  smallJson,
  capeswapEmail.adminCartTest
);
// CapeSwap seller reliability, Build 2: "Need one more day?" on the seller's order page
router.post('/capeswap/one-more-day', smallJson, capeswapOneMoreDay.save);
// CapeSwap seller reliability, Build 3: the photo taken before shipping an order over $300
router.get('/capeswap/ship-photo', capeswapShipPhoto.status);
router.post(
  '/capeswap/ship-photo',
  express.raw({ type: ['image/jpeg', 'image/png'], limit: '10mb' }),
  capeswapShipPhoto.upload
);
// CapeSwap sealed item protection: claims, returns, box photos and the buyer record
// (server/api/capeswapClaims.js). The step route takes transit like transition-privileged.
router.post('/capeswap/claims/step', (req, res) => capeswapClaims.step(req, res));
router.get('/capeswap/claims/order', (req, res) => capeswapClaims.evidence(req, res));
router.post(
  '/capeswap/claims/file',
  express.raw({ type: ['image/jpeg', 'image/png', 'application/pdf'], limit: '10mb' }),
  (req, res) => capeswapClaims.upload(req, res)
);
router.post('/capeswap/claims/sticker', smallJson, (req, res) => capeswapClaims.sticker(req, res));
router.get('/capeswap/claims/buyer-record', (req, res) => capeswapClaims.buyerRecord(req, res));
router.get('/capeswap/claims/my-record', (req, res) => capeswapClaims.myRecord(req, res));
router.get('/capeswap/admin/claims', (req, res) => capeswapClaims.adminList(req, res));
router.post('/capeswap/admin/claims/decide', smallJson, (req, res) =>
  capeswapClaims.adminDecide(req, res)
);
// Anti-swap round 2 (gap 4): one order's evidence for a chargeback answer (admins)
router.get('/capeswap/admin/evidence-bundle', (req, res) =>
  capeswapClaims.adminEvidenceBundle(req, res)
);
// CapeSwap anti-scam layers (server/api/capeswapAntiScam.js): each answers 404 while its
// layer is off
router.post('/capeswap/anti-scam/weight', smallJson, (req, res) =>
  capeswapAntiScam.weight(req, res)
);
router.post('/capeswap/anti-scam/return-label', smallJson, (req, res) =>
  capeswapAntiScam.returnLabel(req, res)
);
router.post('/capeswap/anti-scam/check-payment', smallJson, (req, res) =>
  capeswapAntiScam.checkPayment(req, res)
);
router.post('/capeswap/anti-scam/id-check/start', smallJson, (req, res) =>
  capeswapAntiScam.idCheckStart(req, res)
);
router.get('/capeswap/admin/anti-scam', (req, res) => capeswapAntiScam.adminStatus(req, res));
router.post('/capeswap/admin/claims/look-now', (req, res) => capeswapClaims.adminLookNow(req, res));
// CapeSwap protection suite (server/api/capeswapProtection.js): the review lists, and the
// evidence pack of a bank dispute. Admins only.
router.get('/capeswap/admin/protection', (req, res) => capeswapProtection.adminReview(req, res));
router.get('/capeswap/admin/protection/dispute', (req, res) =>
  capeswapProtection.disputePack(req, res)
);
router.get('/capeswap/admin/protection/dispute-file', (req, res) =>
  capeswapProtection.disputeFile(req, res)
);
router.post('/capeswap/admin/protection/dispute-send', smallJson, (req, res) =>
  capeswapProtection.disputeSend(req, res)
);
router.post('/capeswap/admin/protection/own-label', smallJson, (req, res) =>
  capeswapProtection.ownLabel(req, res)
);
router.get('/capeswap/admin/protection/bans', (req, res) => capeswapProtection.adminBans(req, res));
router.post('/capeswap/admin/protection/ban', smallJson, (req, res) =>
  capeswapProtection.ban(req, res)
);
router.post('/capeswap/admin/protection/unban', smallJson, (req, res) =>
  capeswapProtection.unban(req, res)
);
router.post('/capeswap/admin/protection/let-through', smallJson, (req, res) =>
  capeswapProtection.letThrough(req, res)
);
// ... and the signature at delivery, asked for by the buyer or the seller of an order
router.post('/capeswap/protection/delivery-lock', smallJson, (req, res) =>
  capeswapProtection.deliveryLock(req, res)
);
// CapeSwap new 12, feature 9: the photos the buyer adds to "Report a problem"
router.get('/capeswap/dispute-photos', capeswapDisputePhotos.status);
router.post(
  '/capeswap/dispute-photos',
  express.raw({ type: ['image/jpeg', 'image/png'], limit: '10mb' }),
  capeswapDisputePhotos.upload
);
// CapeSwap new 12, feature 8: a member's renewal date and past charges, read from Stripe
router.get('/capeswap/membership-billing', (req, res) =>
  capeswapMembershipBilling.billing(req, res)
);
// CapeSwap new 12, feature 10: the buyer pause tools on /admin/review (admins only)
router.get('/capeswap/admin/buyer-pause', (req, res) => capeswapBuyerPause.lookup(req, res));
router.get('/capeswap/admin/buyer-pause/recent', (req, res) => capeswapBuyerPause.recent(req, res));
router.post('/capeswap/admin/buyer-pause/order', smallJson, (req, res) =>
  capeswapBuyerPause.changeOrder(req, res)
);
router.post('/capeswap/admin/buyer-pause/lift', smallJson, (req, res) =>
  capeswapBuyerPause.lift(req, res)
);
// CapeSwap new 12, feature 12: the signed-in member's CapeSwap Rewards balance
router.get('/capeswap/rewards', (req, res) => capeswapRewards.balance(req, res));
// CapeSwap labels (server/api/capeswapLabels.js). Every address answers 404 while
// CAPESWAP_LABELS_ENABLED is off.
router.get('/capeswap/labels/status', (req, res) => capeswapLabels.status(req, res));
router.post('/capeswap/labels/ship-from', smallJson, (req, res) =>
  capeswapLabels.saveShipFrom(req, res)
);
router.post('/capeswap/labels/rates', smallJson, (req, res) => capeswapLabels.rates(req, res));
// Shipping price helper: a CapeSwap label price for a listing's box
router.post('/capeswap/labels/estimate', smallJson, (req, res) =>
  capeswapLabels.estimate(req, res)
);
router.post('/capeswap/labels/buy', smallJson, (req, res) => capeswapLabels.buy(req, res));
router.get('/capeswap/labels/file', (req, res) => capeswapLabels.file(req, res));
router.post('/capeswap/labels/tracking', smallJson, (req, res) =>
  capeswapLabels.checkTracking(req, res)
);
router.post('/capeswap/labels/test-tracking', smallJson, (req, res) =>
  capeswapLabels.testTracking(req, res)
);
// Seller pays: what a seller owes for CapeSwap labels (404 while the payout deduction is off)
router.get('/capeswap/labels/owed', (req, res) => capeswapLabels.owed(req, res));
router.post('/capeswap/labels/cancel', smallJson, (req, res) =>
  capeswapLabels.cancelLabel(req, res)
);
router.post('/capeswap/labels/extra-charge', smallJson, (req, res) =>
  capeswapLabels.extraCharge(req, res)
);

// CapeSwap faster checkout, Build 1 (server/api/capeswapCheckoutFast.js). Answers 404 while
// CHECKOUT_FAST is off.
router.post('/capeswap/checkout/address-check', smallJson, (req, res) =>
  capeswapCheckoutFast.addressCheck(req, res)
);
// CapeSwap Apple Pay and Google Pay, Build 2 (server/api/capeswapCheckoutWallets.js). Answers
// 404 while CHECKOUT_WALLETS is off.
router.post('/capeswap/checkout/wallet-account', smallJson, (req, res) =>
  capeswapCheckoutWallets.walletAccount(req, res)
);
// CapeSwap Price Check, Build 5 (server/api/capeswapPriceCheck.js). Both answer 404 while
// PRICE_CHECK is off.
router.get('/capeswap/price-check', (req, res) => capeswapPriceCheck.priceCheck(req, res));
router.get('/capeswap/price-check/sold', (req, res) => capeswapPriceCheck.sold(req, res));
// Klarna at checkout, CHECKOUT_KLARNA (server/api/capeswapKlarna.js): the buyer of an order
// that waits for its Klarna payment ends the wait. It acts on such an order only.
router.post('/capeswap/klarna/pay-another-way', smallJson, (req, res) =>
  capeswapKlarna.payAnotherWay(req, res)
);
// CapeSwap launch switch (LAUNCH_MODE): while buying is closed, every offer route is refused
// (403 with the day buying opens), whatever OFFERS says.
router.use('/capeswap/offers', (req, res, next) =>
  capeswapLaunchMode.isBuyingClosed() ? capeswapLaunchMode.sendBuyingClosed(res) : next()
);
// CapeSwap offers, Build 6 (server/api/capeswapOffers.js). All answer 404 while OFFERS is off.
router.get('/capeswap/offers/check', (req, res) => capeswapOffers.check(req, res));
router.post('/capeswap/offers/make', smallJson, (req, res) => capeswapOffers.make(req, res));
router.post('/capeswap/offers/answer', smallJson, (req, res) => capeswapOffers.answer(req, res));
router.get('/capeswap/offers/hearts', (req, res) => capeswapOffers.hearts(req, res));
router.post('/capeswap/offers/hearts', smallJson, (req, res) =>
  capeswapOffers.sendHearts(req, res)
);
// CapeSwap alerts, Build 7 (server/api/capeswapAlerts.js). All answer 404 while ALERTS is off.
router.post('/capeswap/alerts/save', smallJson, (req, res) => capeswapAlerts.save(req, res));
router.post('/capeswap/alerts/remove', smallJson, (req, res) => capeswapAlerts.remove(req, res));
router.post('/capeswap/alerts/pause', smallJson, (req, res) => capeswapAlerts.pause(req, res));
// CapeSwap Follow a seller (server/api/capeswapFollows.js). All answer 404 while FOLLOW_SELLERS
// is off.
router.post('/capeswap/follows/follow', smallJson, (req, res) => capeswapFollows.follow(req, res));
router.post('/capeswap/follows/unfollow', smallJson, (req, res) =>
  capeswapFollows.unfollow(req, res)
);
router.get('/capeswap/follows/mine', (req, res) => capeswapFollows.mine(req, res));
// CapeSwap Build 8: the owner's switches page (/admin/switches). Admins only; names and yes/no
// only, never a setting's value.
router.get('/capeswap/admin/switches', (req, res) => capeswapSwitches.adminSwitches(req, res));
// CapeSwap seller reliability, Build 4: the email after a password or email change in Settings
router.post('/capeswap/account-notice', smallJson, capeswapAccountNotice.notice);
// CapeSwap seller reliability, Build 1: the owner's late-shipping tools on /admin
router.get('/capeswap/admin/late-shipping', capeswapSellerReliability.lookup);
router.post(
  '/capeswap/admin/late-shipping/order',
  smallJson,
  capeswapSellerReliability.changeOrder
);
router.post('/capeswap/admin/late-shipping/lift', smallJson, capeswapSellerReliability.lift);
// CapeSwap admin page: referral and creator code numbers, and the creator codes themselves
router.get('/capeswap/admin/growth', capeswapDeals.adminGrowth);
router.post(
  '/capeswap/admin/creator-codes',
  requireFeature22('creatorCodes'),
  smallJson,
  capeswapDeals.creatorCodeCreate
);
router.post(
  '/capeswap/admin/creator-codes/remove',
  requireFeature22('creatorCodes'),
  smallJson,
  capeswapDeals.creatorCodeRemove
);
router.post(
  '/capeswap/invites/claim',
  requireFeature22('sellerInvites'),
  smallJson,
  capeswapDeals.claimInvite
);

router.get('/capeswap/review', capeswapReview.list);
router.post('/capeswap/review/approve', bodyParser.json({ limit: '5kb' }), capeswapReview.approve);
router.post(
  '/capeswap/review/keep-closed',
  bodyParser.json({ limit: '5kb' }),
  capeswapReview.keepClosed
);
// Photo proof photos waiting for review: Approve / Reject photo
router.post(
  '/capeswap/review/proof-approve',
  bodyParser.json({ limit: '5kb' }),
  capeswapReview.approveProof
);
router.post(
  '/capeswap/review/proof-reject',
  bodyParser.json({ limit: '5kb' }),
  capeswapReview.rejectProof
);

// Create user with identity provider (e.g. Facebook or Google)
// This endpoint is called to create a new user after user has confirmed
// they want to continue with the data fetched from IdP (e.g. name and email)
router.post('/auth/create-user-with-idp', createUserWithIdp);

// Facebook authentication endpoints

// This endpoint is called when user wants to initiate authenticaiton with Facebook
router.get('/auth/facebook', authenticateFacebook);

// This is the route for callback URL the user is redirected after authenticating
// with Facebook. In this route a Passport.js custom callback is used for calling
// loginWithIdp endpoint in Sharetribe Auth API to authenticate user to the marketplace
router.get('/auth/facebook/callback', authenticateFacebookCallback);

// Google authentication endpoints

// This endpoint is called when user wants to initiate authenticaiton with Google
router.get('/auth/google', authenticateGoogle);

// This is the route for callback URL the user is redirected after authenticating
// with Google. In this route a Passport.js custom callback is used for calling
// loginWithIdp endpoint in Sharetribe Auth API to authenticate user to the marketplace
router.get('/auth/google/callback', authenticateGoogleCallback);

module.exports = router;
