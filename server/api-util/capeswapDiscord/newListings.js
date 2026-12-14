/**
 * CapeSwap Discord new-listing feed (22 features, 30).
 *
 * When a listing goes live and has passed the checks, the server posts it once to a Discord
 * channel: its first photo, title, price and a link. The channel is the one whose webhook
 * address is in DISCORD_NEW_LISTINGS_WEBHOOK.
 *
 * It is one more handler of the event watcher (capeswapEvents/), placed after the listing
 * checks, so by the time it looks at a listing the checks have already run on it.
 *
 * What gets posted
 * - Only a listing that is published, has something in stock and is for sale (not a
 *   collection item).
 * - Never a mature listing (the seller said so, or the team's mature check holds or confirmed
 *   it), and never one that is still in review or held back (a review flag, the edition check,
 *   the new seller limits, the in-hand check).
 * - Only a listing that went live after this feature was switched on: an edit to an older
 *   listing posts nothing.
 *
 * Once, never twice
 * The listing itself remembers (metadata.capeswapDiscord):
 *   { state: 'waiting' }  it went live but can't be posted yet (in review, held back, mature)
 *   { state: 'posted' }   it was posted
 * "posted" is written BEFORE the post is sent. Should Discord then refuse it, the note goes
 * back to "waiting" and the watcher tries again. A post can be lost that way when everything
 * fails at once, but it can never repeat.
 *
 * The webhook address is a secret (anyone who has it can post in the channel): it is never
 * logged and never sent to the browser.
 */
const messages = require('../../../src/translations/en.json');
const { getRootURL } = require('../rootURL');
const { isFeature22On } = require('../capeswapFeatures22/switches');
const flags = require('../capeswapReview/flags');
const { SELLER_LIMIT_KEY } = require('../../../src/util/capeswapSafetyCore');

const DISCORD_KEY = 'capeswapDiscord';
const STATE_WAITING = 'waiting';
const STATE_POSTED = 'posted';
const LISTING_EVENT_TYPES = ['listing/created', 'listing/updated'];
const COLLECTION_TYPE = 'capeswap-collection';
const MATURE_HIDDEN_FLAGS = ['pending', 'confirmed'];
const PHOTO_VARIANT = 'scaled-medium';
const SEND_TIMEOUT_MS = 8000;
const PAUSE_BETWEEN_POSTS_MS = 1200;
const MAX_RETRY_WAIT_MS = 5000;
const MAX_TITLE = 256;

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid : ref) || null;

/**
 * The webhook address, when it is a real Discord webhook address.
 *
 * @param {Object?} env
 * @returns {string|null}
 */
const webhookOf = (env = process.env) => {
  const raw = `${env.DISCORD_NEW_LISTINGS_WEBHOOK || ''}`.trim();
  if (!raw) {
    return null;
  }
  try {
    const url = new URL(raw);
    const okHost = ['discord.com', 'discordapp.com', 'canary.discord.com', 'ptb.discord.com'];
    const okPath = /^\/api(\/v\d+)?\/webhooks\/\d+\/[A-Za-z0-9_-]+\/?$/.test(url.pathname);
    return url.protocol === 'https:' && okHost.includes(url.hostname) && okPath ? raw : null;
  } catch (e) {
    return null;
  }
};

/**
 * Should the feed run? (The switch is on and the webhook address is set and looks right.)
 */
const discordFeedWanted = (env = process.env) =>
  isFeature22On('discordFeed', env) && !!webhookOf(env);

/**
 * The listings that went live in a batch of events, each once: created as published, or
 * changed from a draft or "waiting for approval" to published. Changes made by this server
 * count too (an approval by the team is one).
 *
 * Also the listings an event shows as "waiting": they went live earlier but could not be
 * posted yet, so any later change (an approval, an edit) is a reason to look again.
 *
 * @param {Array} events from events/query
 * @returns {{ wentLive: Array<string>, waitingIds: Array<string> }} listing IDs
 */
const listingsIn = events => {
  const wentLive = new Set();
  const waitingIds = new Set();
  (events || []).forEach(event => {
    const { eventType, resourceId, resource, previousValues } = event?.attributes || {};
    const id = idOf(resourceId);
    if (!id) {
      return;
    }
    if (resource?.attributes?.metadata?.[DISCORD_KEY]?.state === STATE_WAITING) {
      waitingIds.add(id);
    }
    const state = resource?.attributes?.state;
    const before = previousValues?.attributes?.state;
    const isNewAndLive = eventType === 'listing/created' && state === 'published';
    const becameLive =
      eventType === 'listing/updated' &&
      state === 'published' &&
      (before === 'draft' || before === 'pendingApproval');
    if (isNewAndLive || becameLive) {
      wentLive.add(id);
    }
  });
  return { wentLive: Array.from(wentLive), waitingIds: Array.from(waitingIds) };
};

const isMature = (publicData, metadata) =>
  publicData?.mature === true || MATURE_HIDDEN_FLAGS.includes(metadata?.matureFlag);

/**
 * May this listing be posted now? Says why not, for the log line (a word, never the listing).
 *
 * @param {Object} listing { attributes, stock } as read from the Integration API
 * @returns {{ ok: boolean, why: string|null }}
 */
const postable = listing => {
  const attributes = listing?.attributes || {};
  const publicData = attributes.publicData || {};
  const metadata = attributes.metadata || {};
  if (attributes.deleted || publicData.listingType === COLLECTION_TYPE) {
    return { ok: false, why: 'not-for-sale' };
  }
  if (isMature(publicData, metadata)) {
    return { ok: false, why: 'mature' };
  }
  if (attributes.state !== 'published') {
    return { ok: false, why: 'not-live' };
  }
  // Waiting for the team: an edition duplicate, or (launch basics, Build 2) a duplicate
  // certificate
  const heldPending =
    metadata.editionReview?.status === 'pending' || metadata.certReview?.status === 'pending';
  if (
    flags.isOpenReview(metadata) ||
    flags.mustStayClosed(metadata) ||
    heldPending ||
    !!metadata[SELLER_LIMIT_KEY] ||
    !!metadata.inHandBlock
  ) {
    return { ok: false, why: 'in-review' };
  }
  if (typeof listing.stock === 'number' && listing.stock <= 0) {
    return { ok: false, why: 'sold-out' };
  }
  if (!attributes.title || !attributes.price) {
    return { ok: false, why: 'no-price' };
  }
  return { ok: true, why: null };
};

/**
 * "$120.00" for US dollars; other currencies the way English writes them.
 */
const formatPrice = price => {
  const amount = price?.amount;
  const currency = price?.currency;
  if (!Number.isFinite(amount) || typeof currency !== 'string') {
    return '';
  }
  try {
    const format = new Intl.NumberFormat('en-US', { style: 'currency', currency });
    const digits = format.resolvedOptions().maximumFractionDigits;
    return format.format(amount / 10 ** digits);
  } catch (e) {
    return '';
  }
};

// The two fixed texts of a post come from the site's text file, like every other text
const SITE_NAME = messages['HeroDrop.discord.name'] || 'CapeSwap';
const NEW_LISTING_LABEL = messages['HeroDrop.discord.newListing'] || 'New on CapeSwap';

/**
 * What is sent to Discord for one listing.
 *
 * @param {Object} listing { id, attributes, photoUrl }
 * @param {Object} options { rootUrl }
 * @returns {Object} the webhook body
 */
const postFor = (listing, { rootUrl }) => {
  const { title, price } = listing.attributes;
  const cleanTitle = `${title}`.replace(/\s+/g, ' ').trim();
  return {
    username: SITE_NAME,
    // A title can't ping anyone: no @everyone, no roles, no people
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: Array.from(cleanTitle)
          .slice(0, MAX_TITLE)
          .join(''),
        url: `${rootUrl}/l/${listing.id}`,
        description: formatPrice(price),
        ...(listing.photoUrl ? { image: { url: listing.photoUrl } } : {}),
        footer: { text: NEW_LISTING_LABEL },
      },
    ],
  };
};

/**
 * Reads one listing with its first photo and its stock.
 */
const readListing = async (client, listingId) => {
  const res = await client.get('listings/show', {
    id: listingId,
    include: 'images,currentStock',
    'fields.image': `variants.${PHOTO_VARIANT}`,
    'limit.images': 1,
  });
  const data = res?.data;
  if (!data?.attributes) {
    return null;
  }
  const included = res?.included || [];
  const imageId = idOf(data.relationships?.images?.data?.[0]?.id);
  const image = included.find(i => i?.type === 'image' && idOf(i.id) === imageId);
  const url = image?.attributes?.variants?.[PHOTO_VARIANT]?.url;
  const stockId = idOf(data.relationships?.currentStock?.data?.id);
  const stock = included.find(i => i?.type === 'stock' && idOf(i.id) === stockId);
  return {
    id: listingId,
    attributes: data.attributes,
    photoUrl: typeof url === 'string' && /^https:\/\//.test(url) ? url : null,
    stock: Number.isFinite(stock?.attributes?.quantity) ? stock.attributes.quantity : null,
  };
};

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Sends one post. Waits once when Discord says "slow down".
 *
 * @returns {Promise<boolean>} true when Discord took it
 */
const sendToDiscord = async ({ webhook, body, transport, pause = wait }) => {
  const send = () =>
    transport(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
  let res = await send();
  if (res?.status === 429) {
    const seconds = Number(res.headers?.get?.('retry-after'));
    await pause(Math.min(MAX_RETRY_WAIT_MS, Number.isFinite(seconds) ? seconds * 1000 : 2000));
    res = await send();
  }
  return !!res && res.status >= 200 && res.status < 300;
};

/**
 * @param {Object} options
 * @param {Object} options.client the Integration API client
 * @param {Object?} options.env the environment (tests)
 * @param {Function?} options.transport fetch (tests)
 * @param {Function?} options.pause ms => Promise (tests)
 * @param {Function?} options.now () => milliseconds (tests)
 * @param {Function?} options.log entry => void
 * @param {Function?} options.uncheckedIds () => the listings whose checks could not run in
 *   this batch (they are not posted; the watcher tries the batch again)
 * @returns {{ name, eventTypes, handle }} a handler for the event watcher
 */
const createDiscordHandler = ({
  client,
  env = process.env,
  uncheckedIds = () => [],
  transport = fetch,
  pause = wait,
  now = () => Date.now(),
  log = () => {},
}) => {
  const mark = (listingId, state) =>
    client.post('listings/update', {
      id: listingId,
      metadata: { [DISCORD_KEY]: { state, at: new Date(now()).toISOString() } },
    });

  const handleOne = async (listingId, wentLive) => {
    const listing = await readListing(client, listingId);
    if (!listing) {
      return 'gone';
    }
    const saved = listing.attributes.metadata?.[DISCORD_KEY]?.state || null;
    // Posted already, or an older listing that never went live under this feature
    if (saved === STATE_POSTED || (!saved && !wentLive)) {
      return 'skipped';
    }
    const { ok } = postable(listing);
    if (!ok) {
      if (!saved) {
        await mark(listingId, STATE_WAITING);
      }
      return 'waiting';
    }
    const webhook = webhookOf(env);
    if (!webhook) {
      return 'skipped';
    }
    // The note first, the post second: a post can never go out twice
    await mark(listingId, STATE_POSTED);
    let sent = false;
    try {
      sent = await sendToDiscord({
        webhook,
        body: postFor(listing, { rootUrl: getRootURL() }),
        transport,
        pause,
      });
    } catch (e) {
      sent = false;
    }
    if (!sent) {
      await mark(listingId, STATE_WAITING);
      throw new Error('discord-refused');
    }
    return 'posted';
  };

  return {
    name: 'discord',
    eventTypes: LISTING_EVENT_TYPES,
    handle: async events => {
      if (!discordFeedWanted(env)) {
        return { posted: 0, failed: 0 };
      }
      const { wentLive, waitingIds } = listingsIn(events);
      const unchecked = uncheckedIds() || [];
      // Only listings that went live in this batch, or that are waiting for their turn
      const candidates = Array.from(new Set([...wentLive, ...waitingIds]));
      let posted = 0;
      let waiting = 0;
      let failed = 0;
      for (const listingId of candidates) {
        if (unchecked.includes(listingId)) {
          failed += 1;
          continue;
        }
        try {
          const result = await handleOne(listingId, wentLive.includes(listingId));
          if (result === 'posted') {
            posted += 1;
            await pause(PAUSE_BETWEEN_POSTS_MS);
          } else if (result === 'waiting') {
            waiting += 1;
          }
        } catch (e) {
          failed += 1;
        }
      }
      if (posted || waiting || failed) {
        log({ event: 'discord', posted, waiting, failed });
      }
      return { posted, waiting, failed };
    },
  };
};

module.exports = {
  DISCORD_KEY,
  createDiscordHandler,
  discordFeedWanted,
  formatPrice,
  listingsIn,
  postFor,
  postable,
  webhookOf,
};
