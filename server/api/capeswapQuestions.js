/**
 * CapeSwap trust rebuild (1-6): public questions and answers on a listing.
 *
 *   POST /api/capeswap/questions          { listingId, question }   a signed-in member asks
 *   POST /api/capeswap/questions/answer   { listingId, questionId, answer }   the seller answers
 *   GET  /api/capeswap/questions/askers?listingId=   the seller: who asked, with buyer badges
 *
 * Everything is written here, through the Integration API, into the listing's metadata (the
 * public list) and private data (who asked). Nobody can write either from the browser, so only
 * the seller's answer is ever saved as an answer, and nobody can change what someone else wrote.
 * Contact details are hidden before anything is saved (src/util/capeswapQuestionsCore.js), with
 * the same checks the off-site deal blocker uses in chat.
 *
 * Each listing's questions are changed one request at a time on this server, so two questions
 * asked at the same moment don't overwrite each other.
 *
 * Answers 404 while the "publicQuestions" switch is off.
 */
const crypto = require('crypto');

const settings = require('../../src/config/configCapeSwapTrust');
const configFeatures22 = require('../../src/config/configFeatures22');
const core = require('../../src/util/capeswapQuestionsCore');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const { getRootURL } = require('../api-util/rootURL');
const { createSender } = require('../api-util/capeswapEmail/sender');
const { hasBlocked, listOf, BLOCKED_KEY } = require('../api-util/capeswapSafety/blocks');
const {
  createUserLimit,
  isUuid,
  requireUser,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');

const rules = () => settings.questions || {};
const isOn = () => core.isPublicQuestionsOn();
const isBuyerBadgesOn = () => settings.switches?.buyerBadges === true;

const askLimit = createUserLimit({
  perMinute: rules().askPerMinute || 3,
  perDay: rules().askPerDay || 20,
});
const answerLimit = createUserLimit({
  perMinute: rules().answerPerMinute || 10,
  perDay: rules().answerPerDay || 200,
});
const lookLimit = createUserLimit({ perMinute: 20, perDay: 500 });

const log = entry => {
  // What happened only. Never a person, an address or the words.
  console.log(`[capeswap-questions] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

// ================ One change at a time per listing ================ //

const queues = new Map();

const oneAtATime = (key, work) => {
  const before = queues.get(key) || Promise.resolve();
  const run = before.then(work, work);
  const tail = run.then(() => null, () => null);
  queues.set(key, tail);
  tail.then(() => {
    if (queues.get(key) === tail) {
      queues.delete(key);
    }
  });
  return run;
};

// ================ Helpers ================ //

const newQuestionId = () => `q${crypto.randomBytes(6).toString('hex')}`;

const readListing = async (client, listingId) => {
  const shown = await client.get('listings/show', { id: listingId, include: 'author' });
  const listing = shown?.data || null;
  return listing
    ? { listing, sellerId: idOf(listing.relationships?.author?.data?.id) }
    : { listing: null, sellerId: null };
};

const saveList = (client, listingId, list, askers) =>
  client.post('listings/update', {
    id: listingId,
    metadata: { [core.QUESTIONS_KEY]: list },
    ...(askers ? { privateData: { [core.ASKERS_KEY]: askers } } : {}),
  });

/**
 * The words as they are saved: tidied, cut to the length, contact details hidden.
 * Answers null when nothing is left once the contact details are hidden.
 */
const prepareText = (text, maxLength) => {
  const cleaned = core.cleanText(text, maxLength);
  const result = core.hideContactDetails(cleaned, {
    allowedLinkHosts: configFeatures22.allowedLinkHosts || [],
  });
  // At least two letters or digits of the person's own words left
  const left = result.text.split(core.HIDDEN).join('').match(/[\p{L}\p{N}]/gu) || [];
  return left.length < 2 ? null : result;
};

const listingUrl = (listing, listingId) => {
  const title = listing?.attributes?.title || '';
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'item';
  return `${getRootURL()}/l/${slug}/${listingId}#questions`;
};

/**
 * Tell the seller about a new question by email, once an email service is set up. A practice
 * run (CAPESWAP_EMAIL_PROVIDER=log) only writes counts to the server log.
 */
const emailSeller = async ({ client, sellerId, listing, listingId, questionId, question }) => {
  if (!rules().emailSeller) {
    return 'off';
  }
  const sender = createSender();
  if (!sender) {
    return 'no-email-service';
  }
  try {
    const shown = await client.get('users/show', { id: sellerId });
    const to = shown?.data?.attributes?.email;
    if (!to) {
      return 'no-address';
    }
    const title = listing?.attributes?.title || 'your listing';
    const url = listingUrl(listing, listingId);
    const text = [
      `Someone asked a question about "${title}":`,
      '',
      question,
      '',
      `Answer it on the listing page, where everyone can read it: ${url}`,
      '',
      'Phone numbers, emails and links are hidden automatically. Deals made outside CapeSwap are not covered by the Guarantee.',
    ].join('\n');
    const escape = value =>
      `${value}`
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const html = `<p>Someone asked a question about &quot;${escape(title)}&quot;:</p>
<blockquote>${escape(question)}</blockquote>
<p><a href="${escape(url)}">Answer it on the listing page</a>, where everyone can read it.</p>
<p style="color:#5b5566;font-size:13px">Phone numbers, emails and links are hidden automatically. Deals made outside CapeSwap are not covered by the Guarantee.</p>`;
    const sent = await sender.send({
      to,
      subject: `New question about "${title}"`,
      text,
      html,
      idempotencyKey: `capeswap-question-${questionId}`,
    });
    return sent?.ok ? 'sent' : 'not-sent';
  } catch (e) {
    return 'failed';
  }
};

// ================ Ask ================ //

const ask = async (req, res, { now = new Date() } = {}) => {
  if (!isOn()) {
    return sendError(res, 'not-found');
  }
  const { listingId, question } = req.body || {};
  const max = rules().questionMaxLength || 300;
  if (!isUuid(listingId) || typeof question !== 'string') {
    return sendError(res, 'bad-request');
  }
  const textError = core.textError(question, max);
  if (textError) {
    return sendError(res, 'bad-request', { reason: textError });
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendError(res, 'setup-needed');
  }
  const who = await requireUser(req, res);
  if (!who) {
    return null;
  }
  if (!askLimit(res, who.userId)) {
    return null;
  }
  const prepared = prepareText(question, max);
  if (!prepared) {
    return sendError(res, 'bad-request', { reason: 'only-contact' });
  }

  try {
    const outcome = await oneAtATime(listingId, async () => {
      const { listing, sellerId } = await readListing(client, listingId);
      if (!listing) {
        return { error: 'not-found' };
      }
      if (sellerId === who.userId) {
        return { error: 'not-allowed', reason: 'own-listing' };
      }
      if (listing.attributes?.state !== 'published') {
        return { error: 'conflict', reason: 'not-open' };
      }
      // A block either way: the seller blocked this member, or this member blocked the seller
      const ownBlocked = listOf(who.user?.attributes?.profile?.privateData, BLOCKED_KEY);
      if (
        ownBlocked.includes(sellerId) ||
        (await hasBlocked({ client, blockerId: sellerId, otherId: who.userId }))
      ) {
        return { error: 'not-allowed', reason: 'blocked' };
      }
      const id = newQuestionId();
      const result = core.addQuestion({
        list: core.savedQuestionsOf(listing.attributes?.metadata),
        askers: core.askersOf(listing.attributes?.privateData),
        askerId: who.userId,
        id,
        question: prepared.text,
        at: now.toISOString(),
      });
      if (!result.ok) {
        return { error: 'conflict', reason: result.error };
      }
      await saveList(client, listingId, result.list, result.askers);
      return { ok: true, id, list: result.list, listing, sellerId };
    });

    if (outcome.error) {
      log({ event: 'ask-refused', reason: outcome.reason || outcome.error });
      return sendError(res, outcome.error, outcome.reason ? { reason: outcome.reason } : {});
    }
    const emailed = await emailSeller({
      client,
      sellerId: outcome.sellerId,
      listing: outcome.listing,
      listingId,
      questionId: outcome.id,
      question: prepared.text,
    });
    log({ event: 'asked', hidden: prepared.hidden, count: outcome.list.length, emailed });
    return sendOk(res, {
      id: outcome.id,
      hidden: prepared.hidden,
      questions: core.questionsOf({ [core.QUESTIONS_KEY]: outcome.list }),
    });
  } catch (e) {
    log({ event: 'ask-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

// ================ Answer ================ //

const answer = async (req, res, { now = new Date() } = {}) => {
  if (!isOn()) {
    return sendError(res, 'not-found');
  }
  const { listingId, questionId, answer: text } = req.body || {};
  const max = rules().answerMaxLength || 600;
  if (
    !isUuid(listingId) ||
    typeof questionId !== 'string' ||
    !core.QUESTION_ID.test(questionId) ||
    typeof text !== 'string'
  ) {
    return sendError(res, 'bad-request');
  }
  const textError = core.textError(text, max, 1);
  if (textError) {
    return sendError(res, 'bad-request', { reason: textError });
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendError(res, 'setup-needed');
  }
  const who = await requireUser(req, res);
  if (!who) {
    return null;
  }
  if (!answerLimit(res, who.userId)) {
    return null;
  }
  const prepared = prepareText(text, max);
  if (!prepared) {
    return sendError(res, 'bad-request', { reason: 'only-contact' });
  }

  try {
    const outcome = await oneAtATime(listingId, async () => {
      const { listing, sellerId } = await readListing(client, listingId);
      if (!listing) {
        return { error: 'not-found' };
      }
      // Only the seller answers
      if (sellerId !== who.userId) {
        return { error: 'not-allowed', reason: 'not-seller' };
      }
      if (!['published', 'closed'].includes(listing.attributes?.state)) {
        return { error: 'conflict', reason: 'not-open' };
      }
      const result = core.answerQuestion({
        list: core.savedQuestionsOf(listing.attributes?.metadata),
        id: questionId,
        answer: prepared.text,
        at: now.toISOString(),
      });
      if (!result.ok) {
        return result.error === 'not-found'
          ? { error: 'not-found' }
          : { error: 'conflict', reason: result.error };
      }
      await saveList(client, listingId, result.list, null);
      return { ok: true, list: result.list };
    });

    if (outcome.error) {
      log({ event: 'answer-refused', reason: outcome.reason || outcome.error });
      return sendError(res, outcome.error, outcome.reason ? { reason: outcome.reason } : {});
    }
    log({ event: 'answered', hidden: prepared.hidden });
    return sendOk(res, {
      hidden: prepared.hidden,
      questions: core.questionsOf({ [core.QUESTIONS_KEY]: outcome.list }),
    });
  } catch (e) {
    log({ event: 'answer-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

// ================ Who asked (the seller only) ================ //

const ASKER_CACHE_MS = 5 * 60 * 1000;
const askerCache = new Map();

const askerOf = async (client, userId, now) => {
  const saved = askerCache.get(userId);
  if (saved && now - saved.at < ASKER_CACHE_MS) {
    return saved.asker;
  }
  let asker = { id: userId, name: null, buyerBadges: {} };
  try {
    const shown = await client.get('users/show', { id: userId });
    const attributes = shown?.data?.attributes || {};
    const gone = attributes.banned || attributes.deleted;
    const badges = attributes.profile?.metadata?.buyerBadges;
    asker = {
      id: userId,
      name: gone ? null : attributes.profile?.displayName || null,
      // Only whether each badge is held, as saved by the daily job
      buyerBadges:
        !gone && isBuyerBadgesOn() && badges && typeof badges === 'object'
          ? Object.keys(badges)
              .filter(key => badges[key] === true)
              .reduce((acc, key) => ({ ...acc, [key]: true }), {})
          : {},
    };
  } catch (e) {
    return asker;
  }
  if (askerCache.size > 2000) {
    askerCache.clear();
  }
  askerCache.set(userId, { at: now, asker });
  return asker;
};

const askers = async (req, res, { now = Date.now() } = {}) => {
  if (!isOn()) {
    return sendError(res, 'not-found');
  }
  const { listingId } = req.query || {};
  if (!isUuid(listingId)) {
    return sendError(res, 'bad-request');
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendError(res, 'setup-needed');
  }
  const who = await requireUser(req, res);
  if (!who) {
    return null;
  }
  if (!lookLimit(res, who.userId)) {
    return null;
  }
  try {
    const { listing, sellerId } = await readListing(client, listingId);
    if (!listing) {
      return sendError(res, 'not-found');
    }
    if (sellerId !== who.userId) {
      return sendError(res, 'not-allowed');
    }
    const list = core.savedQuestionsOf(listing.attributes?.metadata);
    const byQuestion = core.askersOf(listing.attributes?.privateData);
    const ids = [...new Set(list.map(item => byQuestion[item.id]).filter(Boolean))];
    const people = await Promise.all(ids.map(id => askerOf(client, id, now)));
    const byId = people.reduce((acc, person) => ({ ...acc, [person.id]: person }), {});
    const result = list.reduce(
      (acc, item) =>
        byQuestion[item.id] && byId[byQuestion[item.id]]
          ? { ...acc, [item.id]: byId[byQuestion[item.id]] }
          : acc,
      {}
    );
    return sendOk(res, { askers: result });
  } catch (e) {
    log({ event: 'askers-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

const clearForTests = () => {
  queues.clear();
  askerCache.clear();
};

module.exports = { ask, answer, askers, emailSeller, prepareText, oneAtATime, clearForTests };
