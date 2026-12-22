/**
 * CapeSwap search filters (RR-12): how many items each option of a filter finds, with the other
 * filters of the search on. For the numbers beside Category, Universe, Condition, Grading
 * company and Maker on the search page.
 *
 * The browser sends groups: a filter's key, its options, and the search without that filter.
 * For each different search:
 *
 *   - One small question to Sharetribe: the search's totalItems, with only the five filter
 *     fields of its listings. When it finds 100 items or fewer (configSearchFilters.counts.
 *     countFromOneAnswer), that one answer holds every listing, and the options are counted
 *     from it.
 *   - When it finds more, each option is asked on its own, with one listing per page, and its
 *     totalItems is the count.
 *
 * Most searches are the same for all the groups, so a page asks one or two questions instead
 * of about 40. That matters on the test environment, where the whole site may ask 60 a minute.
 *
 * Every answer is kept for 5 minutes. A count that can't be found (too many requests, no
 * answer) is null: the page then shows its filters without numbers.
 *
 * Counting uses a signed-out connection: it sees what any visitor's search sees. Nothing about
 * the visitor is sent or kept.
 */
const settings = require('../../../src/config/configSearchFilters').counts;
const { cleanQuery, signedOutSdk } = require('../capeswapSearchCounts');

const MINUTE_MS = 60 * 1000;
// One request may ask about this much
const MAX_GROUPS = 20;
const MAX_OPTIONS = 100;
const OPTION = /^[A-Za-z0-9_-]{1,80}$/;
// Room for the answers
const MAX_SAVED = 3000;
// How many options are asked at the same time, for a search with many items
const AT_ONCE = 4;
// A visitor waits no longer than this; what comes later is kept for the next question
const ANSWER_MS = 8 * 1000;

const keyOf = value => JSON.stringify(value, Object.keys(value).sort());

/**
 * The groups of a request, checked, or null when it asks for anything else.
 *
 * @param {Array<{ key: string, options: Array<string>, query: Object }>} groups
 */
const cleanGroups = groups => {
  if (!Array.isArray(groups) || groups.length === 0 || groups.length > MAX_GROUPS) {
    return null;
  }
  const clean = groups.map(group => {
    const query = cleanQuery(group?.query);
    const options = group?.options;
    const isOk =
      settings.keys.includes(group?.key) &&
      query &&
      Array.isArray(options) &&
      options.length > 0 &&
      options.length <= MAX_OPTIONS &&
      options.every(option => typeof option === 'string' && OPTION.test(option));
    return isOk ? { key: group.key, options, query } : null;
  });
  return clean.every(Boolean) ? clean : null;
};

/**
 * @param {Object?} options (for tests)
 * @param {Function?} options.getSdk gives the SDK used for counting
 * @param {Function?} options.now the time in milliseconds
 * @param {number?} options.countFromOneAnswer see configSearchFilters
 * @param {number?} options.perMinute
 * @param {number?} options.answerMs
 * @returns {{ countsFor: Function }}
 */
const createFilterCounts = (options = {}) => {
  const {
    getSdk = signedOutSdk,
    now = () => Date.now(),
    countFromOneAnswer = settings.countFromOneAnswer,
    perMinute = settings.perMinute,
    answerMs = ANSWER_MS,
  } = options;
  let sdk = null;
  const saved = new Map();
  const asking = new Map();
  let askedAt = [];
  let restUntil = 0;

  const mayAsk = () => {
    askedAt = askedAt.filter(at => now() - at < MINUTE_MS);
    if (now() < restUntil || askedAt.length >= perMinute) {
      return false;
    }
    askedAt.push(now());
    return true;
  };

  // An answer of Sharetribe, kept for 5 minutes. Two visitors asking the same at the same time
  // share one question. null when there is no answer now.
  const ask = (name, params, read) => {
    const hit = saved.get(name);
    if (hit && now() - hit.at < settings.cacheMinutes * MINUTE_MS) {
      return Promise.resolve(hit.value);
    }
    if (asking.has(name)) {
      return asking.get(name);
    }
    if (!mayAsk()) {
      return Promise.resolve(null);
    }
    const question = (async () => {
      try {
        sdk = sdk || getSdk();
        const value = read(await sdk.listings.query(params));
        if (value != null) {
          saved.delete(name);
          saved.set(name, { value, at: now() });
          while (saved.size > MAX_SAVED) {
            saved.delete(saved.keys().next().value);
          }
        }
        return value;
      } catch (e) {
        if (e?.status === 429) {
          // Shoppers' own searches need the room more than the numbers do
          restUntil = now() + settings.restSeconds * 1000;
        }
        return null;
      } finally {
        asking.delete(name);
      }
    })();
    asking.set(name, question);
    return question;
  };

  const totalOf = response => {
    const total = response?.data?.meta?.totalItems;
    return Number.isInteger(total) && total >= 0 ? total : null;
  };

  // { total, counts: { universe: { marvel: 3 } } }; counts is null for a search with more items
  // than one answer holds
  const askSearch = query =>
    ask(
      `search ${keyOf(query)}`,
      {
        ...query,
        page: 1,
        perPage: Math.max(1, Math.min(100, countFromOneAnswer)),
        'fields.listing': settings.keys.map(key => `publicData.${key}`),
      },
      response => {
        const total = totalOf(response);
        const listings = response?.data?.data;
        if (total == null || !Array.isArray(listings)) {
          return null;
        }
        if (total > countFromOneAnswer || listings.length < total) {
          return { total, counts: null };
        }
        const counts = {};
        listings.forEach(listing => {
          const publicData = listing?.attributes?.publicData || {};
          settings.keys.forEach(key => {
            const value = publicData[key];
            if (typeof value === 'string') {
              counts[key] = counts[key] || {};
              counts[key][value] = (counts[key][value] || 0) + 1;
            }
          });
        });
        return { total, counts };
      }
    );

  const askOption = (query, key, option) => {
    const params = { ...query, [`pub_${key}`]: option };
    return ask(
      `option ${keyOf(params)}`,
      { ...params, page: 1, perPage: 1, 'fields.listing': ['title'] },
      totalOf
    );
  };

  const countGroup = async ({ key, options: ids, query }, found) => {
    const search = await askSearch(query);
    if (!search) {
      return;
    }
    if (search.total === 0 || search.counts) {
      ids.forEach(id => {
        found[id] = search.counts?.[key]?.[id] || 0;
      });
      return;
    }
    const waiting = [...ids];
    const work = async () => {
      while (waiting.length > 0) {
        const id = waiting.shift();
        found[id] = await askOption(query, key, id);
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, work));
  };

  /**
   * The counts of each group, in the order of the groups: [{ marvel: 3, dc: 0, ... }, ...].
   * null for a count that isn't known now.
   *
   * @param {Array<Object>} groups from cleanGroups
   * @returns {Promise<Array<Object>>}
   */
  const countsFor = async groups => {
    const found = groups.map(group =>
      group.options.reduce((all, id) => ({ ...all, [id]: null }), {})
    );
    const work = (async () => {
      for (let i = 0; i < groups.length; i += 1) {
        await countGroup(groups[i], found[i]);
      }
    })();
    let timer = null;
    const enough = new Promise(resolve => {
      timer = setTimeout(resolve, answerMs);
    });
    await Promise.race([work, enough]);
    clearTimeout(timer);
    return found.map(counts => ({ ...counts }));
  };

  return { countsFor };
};

let shared = null;
const filterCounts = () => {
  shared = shared || createFilterCounts();
  return shared;
};

module.exports = { createFilterCounts, filterCounts, cleanGroups };
