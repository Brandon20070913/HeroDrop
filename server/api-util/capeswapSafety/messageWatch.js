/**
 * CapeSwap: the server's own check of every chat message, from Sharetribe's events (the event
 * watcher hands "message/created" events to this). The website already stops an off-site
 * message before it is sent; this catches one that was sent some other way, so the check
 * can't be skipped.
 *
 *   - Off-site deal blocker (1): a message with a phone number, an email, a handle, a link or
 *     payment words like Zelle goes to the admin inbox with what was found and a short piece
 *     of its text.
 *   - Block (5): a message sent to someone who blocked the sender goes there too.
 *
 * The message itself is not removed (Sharetribe's API can't take a message back). The owner
 * sees it on /admin and decides what to do.
 */
const configFeatures22 = require('../../../src/config/configFeatures22');
const { findOffsite } = require('../../../src/util/capeswapDealBlockerCore');
const { isFeature22On } = require('../capeswapFeatures22/switches');
const blocks = require('./blocks');
const inbox = require('./inbox');

const EXCERPT_LENGTH = 120;

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

const log = entry => {
  // Counts and kinds only. Never the text or who wrote it.
  console.log(`[capeswap-messages] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const excerptOf = content =>
  `${content || ''}`
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, EXCERPT_LENGTH);

/**
 * The two people of an order: the sender's display name and the other person's ID.
 */
const peopleOf = async (client, transactionId, senderId) => {
  const res = await client.get('transactions/show', {
    id: transactionId,
    include: 'customer,provider',
  });
  const customerId = idOf(res?.data?.relationships?.customer?.data?.id);
  const providerId = idOf(res?.data?.relationships?.provider?.data?.id);
  const otherId =
    senderId === customerId ? providerId : senderId === providerId ? customerId : null;
  const sender = (res?.included || []).find(i => idOf(i.id) === senderId);
  return { otherId, senderName: inbox.nameOf(sender) };
};

/**
 * @param {Object} options
 * @param {Object} options.client the Integration API client
 * @param {Object|null} options.keeper the private notebook (null: found messages are only counted)
 * @returns {{ name, eventTypes, handle }} a handler for the event watcher
 */
const createMessageHandler = ({ client, keeper }) => ({
  name: 'messages',
  eventTypes: ['message/created'],
  handle: async events => {
    let flagged = 0;
    for (const event of events) {
      const message = event?.attributes?.resource;
      const messageId = idOf(message?.id) || idOf(event?.attributes?.resourceId);
      const content = message?.attributes?.content;
      const senderId = idOf(message?.relationships?.sender?.data?.id);
      const transactionId = idOf(message?.relationships?.transaction?.data?.id);
      if (!messageId || typeof content !== 'string') {
        continue;
      }
      const kinds = isFeature22On('dealBlocker')
        ? findOffsite(content, { allowedLinkHosts: configFeatures22.allowedLinkHosts }).kinds
        : [];
      const blockOn = isFeature22On('blockReport');
      if (kinds.length === 0 && !blockOn) {
        continue;
      }
      let toBlocker = false;
      let senderName = '';
      if (senderId && transactionId) {
        const people = await peopleOf(client, transactionId, senderId);
        senderName = people.senderName;
        toBlocker =
          blockOn && people.otherId
            ? await blocks.hasBlocked({ client, blockerId: people.otherId, otherId: senderId })
            : false;
      }
      if (kinds.length === 0 && !toBlocker) {
        continue;
      }
      flagged += 1;
      if (keeper) {
        await inbox.addEntry(keeper, {
          id: inbox.entryId('message', messageId),
          k: 'message',
          tx: transactionId,
          sender: senderId,
          name: senderName,
          kinds,
          ...(toBlocker ? { toBlocker: true } : {}),
          text: excerptOf(content),
          at:
            message?.attributes?.createdAt ||
            event?.attributes?.createdAt ||
            new Date().toISOString(),
        });
      }
    }
    if (flagged > 0) {
      log({ event: 'flagged', count: flagged, saved: !!keeper });
    }
    return { flagged };
  },
});

const messageWatchWanted = (env = process.env) =>
  isFeature22On('dealBlocker', env) || isFeature22On('blockReport', env);

module.exports = { createMessageHandler, messageWatchWanted };
