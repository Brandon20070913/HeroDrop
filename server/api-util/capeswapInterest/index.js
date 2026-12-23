/**
 * CapeSwap (Rival Radar, finding 17): "3 hearts" and "2 people have this in their cart" on the
 * item page.
 *
 * A heart and a cart item are saved on the member's own account (private data "favorites" and
 * "cart"). This server reads those lists itself, from Sharetribe, and keeps the totals in its
 * memory. So:
 * - Nobody can send in a count. A browser can only say "my lists changed"; the server then
 *   reads that member's lists from Sharetribe again.
 * - Each signed-in member counts once per listing. Carts of visitors who aren't signed in stay
 *   in their own browser and don't count.
 * - The seller's own heart or cart doesn't count, nor do banned or deleted accounts.
 * - Taking the heart off, or the item out of the cart, lowers the total.
 * - Only totals leave this file, never who they are.
 *
 * The full read is the one the listing stats already do once an hour (capeswapListingStats):
 * no extra reads, no database, and the same switch (CAPESWAP_LISTING_STATS_ENABLED). Until the
 * first read after a restart is done, there is no answer and the page shows no counts.
 */
const { getIntegrationClient } = require('../capeswapIntegration');
const { UUID_PATTERN } = require('../capeswapListingStats/core');

// Sharetribe's list of all members can be a little behind. A member whose lists were read on
// their own less than this long before a full read keeps those newer lists.
const NEWER_FOR_MS = 2 * 60 * 1000;
// How long the server remembers a listing's seller and whether it is open
const LISTING_CACHE_MS = 10 * 60 * 1000;
const LISTING_CACHE_MAX = 2000;

const idOf = id => {
  const text = id && typeof id === 'object' ? id.uuid : id;
  return typeof text === 'string' && UUID_PATTERN.test(text) ? text.toLowerCase() : null;
};

const listOf = value => (Array.isArray(value) ? [...new Set(value.map(idOf).filter(Boolean))] : []);

/**
 * @param {Object} options
 * @param {Function} options.getClient () => Integration API client or null
 * @param {Function?} options.now
 */
const createInterest = ({ getClient, now = () => Date.now() }) => {
  // member id => { hearts: [listing id], carts: [listing id] }, with { own: true, at } when that
  // member's lists were read on their own
  let people = new Map();
  // listing id => Set of member ids
  let hearts = new Map();
  let carts = new Map();
  let ready = false;
  const listings = new Map(); // listing id => { sellerId, isOpen, at }

  const put = (index, listingIds, userId) =>
    listingIds.forEach(id => {
      const members = index.get(id) || new Set();
      members.add(userId);
      index.set(id, members);
    });
  const take = (index, listingIds, userId) =>
    listingIds.forEach(id => {
      const members = index.get(id);
      if (members) {
        members.delete(userId);
        if (members.size === 0) {
          index.delete(id);
        }
      }
    });

  const personOf = user => {
    const { banned, deleted, profile } = user?.attributes || {};
    const privateData = profile?.privateData || {};
    return banned || deleted
      ? { hearts: [], carts: [] }
      : { hearts: listOf(privateData.favorites), carts: listOf(privateData.cart) };
  };

  /**
   * One member's lists, as Sharetribe has them now.
   *
   * @param {Object} user the member, read from Sharetribe by this server
   */
  const setPerson = user => {
    const userId = idOf(user?.id);
    if (!userId) {
      return;
    }
    const before = people.get(userId);
    if (before) {
      take(hearts, before.hearts, userId);
      take(carts, before.carts, userId);
    }
    const person = { ...personOf(user), own: true, at: now() };
    people.set(userId, person);
    put(hearts, person.hearts, userId);
    put(carts, person.carts, userId);
  };

  /**
   * Everyone's lists, from a full read.
   *
   * @param {Array<Object>} users all members, from the Integration API
   * @param {number} startedAt when that read began
   */
  const setEveryone = (users, startedAt) => {
    const next = new Map();
    (users || []).forEach(user => {
      const userId = idOf(user?.id);
      if (userId) {
        next.set(userId, personOf(user));
      }
    });
    people.forEach((person, userId) => {
      if (person.own && person.at > startedAt - NEWER_FOR_MS) {
        next.set(userId, person);
      }
    });
    people = next;
    hearts = new Map();
    carts = new Map();
    people.forEach((person, userId) => {
      put(hearts, person.hearts, userId);
      put(carts, person.carts, userId);
    });
    ready = true;
  };

  // The seller and the state always come from Sharetribe, never from the browser: a browser
  // that could name "the seller" to leave out could find out who is in a total.
  const listingOf = async listingId => {
    const known = listings.get(listingId);
    if (known && now() - known.at < LISTING_CACHE_MS) {
      return known;
    }
    const client = getClient();
    if (!client) {
      return null;
    }
    let found;
    try {
      const shown = await client.get('listings/show', { id: listingId, include: 'author' });
      const { state, deleted } = shown?.data?.attributes || {};
      const sellerId = idOf(shown?.data?.relationships?.author?.data?.id);
      if (!sellerId) {
        return null;
      }
      found = { sellerId, isOpen: state === 'published' && !deleted, at: now() };
    } catch (e) {
      if (e?.status !== 404) {
        return null;
      }
      found = { sellerId: null, isOpen: false, at: now() };
    }
    if (listings.size >= LISTING_CACHE_MAX) {
      listings.delete(listings.keys().next().value);
    }
    listings.set(listingId, found);
    return found;
  };

  /**
   * The totals of one listing.
   *
   * @param {string} listingId
   * @returns {Promise<{ hearts: number, carts: number }|null>} null: not known now
   */
  const totalsOf = async listingId => {
    const id = idOf(listingId);
    if (!ready || !id) {
      return null;
    }
    if (!hearts.has(id) && !carts.has(id)) {
      // Nothing to leave out, so Sharetribe isn't asked anything
      return { hearts: 0, carts: 0 };
    }
    const listing = await listingOf(id);
    if (!listing) {
      return null;
    }
    const count = index =>
      [...(index.get(id) || [])].filter(userId => userId !== listing.sellerId).length;
    return listing.isOpen
      ? { hearts: count(hearts), carts: count(carts) }
      : { hearts: 0, carts: 0 };
  };

  return { setPerson, setEveryone, totalsOf, isReady: () => ready };
};

let shared = null;

/**
 * The one tally this server uses.
 */
const interest = () => {
  if (!shared) {
    shared = createInterest({ getClient: getIntegrationClient });
  }
  return shared;
};

// Tests only: use another tally (or null to start over)
const setInterestForTests = other => {
  shared = other;
};

module.exports = { createInterest, interest, setInterestForTests };
