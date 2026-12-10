/**
 * CapeSwap emails that are not about an order (the cart reminder, 22 features, 11): the
 * server addresses.
 *
 *   POST /api/capeswap/email/unsubscribe    switch a kind of email off with the link from an
 *                                           email (u, l and t in the address or the body).
 *                                           No sign-in: the check code in the link is the
 *                                           proof. Email programs call it for their own
 *                                           "Unsubscribe" button.
 *   POST /api/capeswap/email/preferences    a signed-in member switches cart reminder emails
 *                                           off or back on: { cart: true|false }
 *   GET  /api/capeswap/admin/cart-reminders        admin: is the email service set, and the
 *                                                  counts of the last look at the carts
 *   POST /api/capeswap/admin/cart-reminders/preview   admin: the email their own cart would
 *                                                  get right now. Nothing is sent or saved.
 *
 * Unsubscribing and the preferences work even while the feature is switched off, so a link
 * in an old email never stops working.
 */
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const { getKeeper } = require('../api-util/capeswapSafety/keeper');
const { isFeature22On } = require('../api-util/capeswapFeatures22/switches');
const { getRootURL } = require('../api-util/rootURL');
const {
  createUserLimit,
  requireUser,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');
const { createSender, emailSettings } = require('../api-util/capeswapEmail/sender');
const { isList, isOff, isValidToken, offUpdate } = require('../api-util/capeswapEmail/unsubscribe');
const { cartIdsOf } = require('../api-util/capeswapCartReminder/plan');
const { buildCartEmail } = require('../api-util/capeswapCartReminder/email');
const {
  RUN_KEY,
  buyableListings,
  notReadyReason,
} = require('../api-util/capeswapCartReminder/job');

const linkLimit = createUserLimit({ perMinute: 20, perDay: 300 });
const memberLimit = createUserLimit({ perMinute: 10, perDay: 100 });
const adminLimit = createUserLimit({ perMinute: 20, perDay: 500 });

const first = value => (Array.isArray(value) ? value[0] : value);

const setOff = async (client, userId, list, off) => {
  const user = (await client.get('users/show', { id: userId }))?.data;
  const metadata = user?.attributes?.profile?.metadata;
  if (isOff(metadata, list) !== off) {
    await client.post('users/update_profile', {
      id: userId,
      metadata: offUpdate(metadata, list, off),
    });
  }
};

const unsubscribe = async (req, res) => {
  const from = key => first(req.query?.[key]) || first(req.body?.[key]);
  const userId = from('u');
  const list = from('l');
  const token = from('t');
  if (!linkLimit(res, `ip:${req.ip || 'unknown'}`)) {
    return null;
  }
  if (!isValidToken(userId, list, token)) {
    return sendError(res, 'bad-request');
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendError(res, 'setup-needed');
  }
  try {
    await setOff(client, userId.toLowerCase(), list, true);
    return sendOk(res, { list });
  } catch (e) {
    return sendError(res, 'failed');
  }
};

const preferences = async (req, res) => {
  const { cart } = req.body || {};
  if (typeof cart !== 'boolean' || !isList('cart')) {
    return sendError(res, 'bad-request');
  }
  const who = await requireUser(req, res);
  if (!who || !memberLimit(res, who.userId)) {
    return null;
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendError(res, 'setup-needed');
  }
  try {
    await setOff(client, who.userId, 'cart', !cart);
    return sendOk(res, { cart });
  } catch (e) {
    return sendError(res, 'failed');
  }
};

const adminCartReminders = async (req, res) => {
  const who = await requireUser(req, res, { admin: true });
  if (!who || !adminLimit(res, who.userId)) {
    return null;
  }
  const settings = emailSettings();
  const sender = createSender();
  const keeper = getKeeper();
  let lastRun = null;
  try {
    lastRun = keeper ? await keeper.read(RUN_KEY) : null;
  } catch (e) {
    lastRun = null;
  }
  return sendOk(res, {
    on: isFeature22On('cartReminder'),
    // null when the hourly look is running; otherwise why it is not
    notRunning: notReadyReason(),
    service: sender ? sender.name : null,
    practiceRun: !!sender?.dryRun,
    unknownService: settings.unknownProvider,
    fromSet: !!settings.from,
    postalSet: !!settings.postalAddress,
    lastRun: lastRun && typeof lastRun === 'object' ? lastRun : null,
  });
};

const adminCartPreview = async (req, res) => {
  const who = await requireUser(req, res, { admin: true });
  if (!who || !adminLimit(res, who.userId)) {
    return null;
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendError(res, 'setup-needed');
  }
  const ids = cartIdsOf(who.user);
  if (ids.length === 0) {
    return sendOk(res, { empty: true });
  }
  try {
    const listings = await buyableListings(client, ids, who.userId);
    if (listings.length === 0) {
      return sendOk(res, { empty: true });
    }
    const email = buildCartEmail({
      rootUrl: getRootURL(),
      userId: who.userId,
      firstName: who.user?.attributes?.profile?.firstName,
      listings,
      postalAddress: emailSettings().postalAddress,
    });
    return sendOk(res, { subject: email.subject, text: email.text, items: listings.length });
  } catch (e) {
    return sendError(res, 'failed');
  }
};

module.exports = { unsubscribe, preferences, adminCartReminders, adminCartPreview };
