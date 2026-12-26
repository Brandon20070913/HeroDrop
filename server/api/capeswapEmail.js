/**
 * CapeSwap emails that are not about an order (the cart reminder, 22 features, 11): the
 * server addresses.
 *
 *   POST /api/capeswap/email/unsubscribe    switch a kind of email off with the link from an
 *                                           email (u, l and t in the address or the body).
 *                                           No sign-in: the check code in the link is the
 *                                           proof. Email programs call it for their own
 *                                           "Unsubscribe" button.
 *   POST /api/capeswap/email/preferences    a signed-in member switches a kind of email off
 *                                           or back on: { cart: true|false } for the cart
 *                                           reminders, { alerts: true|false } for alert emails
 *                                           (Build 7)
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
const { oneAtATime } = require('../api-util/capeswapMembership/members');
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
// A real email leaves the server: a few are plenty
const testLimit = createUserLimit({ perMinute: 3, perDay: 30 });

const first = value => (Array.isArray(value) ? value[0] : value);

const setOff = (client, userId, list, off) =>
  oneAtATime(userId, async () => {
    const user = (await client.get('users/show', { id: userId }))?.data;
    if (isOff(user, list) !== off) {
      await client.post('users/update_profile', { id: userId, ...offUpdate(user, list, off) });
    }
  });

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
  // One kind of email in one call: { cart } or { alerts }
  const asked = Object.keys(req.body || {}).filter(key => isList(key));
  const list = asked.length === 1 ? asked[0] : null;
  const wanted = list ? req.body[list] : null;
  if (typeof wanted !== 'boolean') {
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
    await setOff(client, who.userId, list, !wanted);
    return sendOk(res, { [list]: wanted });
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
    // The service's name once it is ready to send; chosen is the service the settings name,
    // ready or not
    service: sender ? sender.label : null,
    chosen: settings.providerLabel,
    practiceRun: !!sender?.dryRun,
    unknownService: settings.unknownProvider,
    keySet: settings.keySet,
    fromSet: !!settings.from,
    postalSet: !!settings.postalAddress,
    lastRun: lastRun && typeof lastRun === 'object' ? lastRun : null,
  });
};

/**
 * The cart reminder email the admin's own cart would get right now, or null when the cart
 * has nothing to remind about.
 */
const emailForOwnCart = async (client, who) => {
  const ids = cartIdsOf(who.user);
  const listings = ids.length > 0 ? await buyableListings(client, ids, who.userId) : [];
  if (listings.length === 0) {
    return null;
  }
  const email = buildCartEmail({
    rootUrl: getRootURL(),
    userId: who.userId,
    firstName: who.user?.attributes?.profile?.firstName,
    listings,
    postalAddress: emailSettings().postalAddress,
  });
  return { email, items: listings.length };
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
  try {
    const made = await emailForOwnCart(client, who);
    return made
      ? sendOk(res, { subject: made.email.subject, text: made.email.text, items: made.items })
      : sendOk(res, { empty: true });
  } catch (e) {
    return sendError(res, 'failed');
  }
};

/**
 * Sends the admin the cart reminder email for their own cart, to their own account's
 * address, through the real email service. It is the way to see that the service is set up
 * right. Nothing is written down: the real reminder still goes out later.
 */
const adminCartTest = async (req, res) => {
  const who = await requireUser(req, res, { admin: true });
  if (!who || !testLimit(res, who.userId)) {
    return null;
  }
  const client = getIntegrationClient();
  const sender = createSender();
  const to = who.user?.attributes?.email;
  if (!client || !sender || sender.dryRun || !to) {
    return sendError(res, 'setup-needed');
  }
  try {
    const made = await emailForOwnCart(client, who);
    if (!made) {
      return sendOk(res, { empty: true });
    }
    const result = await sender.send({ to, ...made.email });
    if (result?.ok) {
      return sendOk(res, { sent: true });
    }
    // What the service said, for the admin's eyes only
    return sendError(res, 'failed', {
      reason: 'refused',
      service: sender.label,
      detail: `${result?.detail || result?.error || ''}`.slice(0, 200),
    });
  } catch (e) {
    return sendError(res, 'failed');
  }
};

module.exports = {
  unsubscribe,
  preferences,
  adminCartReminders,
  adminCartPreview,
  adminCartTest,
};
