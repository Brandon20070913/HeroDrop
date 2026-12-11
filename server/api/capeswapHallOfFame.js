/**
 * CapeSwap trust rebuild (6-3): the Hall of Fame list, for everyone (no sign-in).
 *
 *   GET /api/capeswap/hall-of-fame
 *     { ok, available, sellers: [member], buyers: [member] }
 *     member: { id, name, initials, image: { <variant>: { url, width, height } } | null }
 *
 * Legend sellers are listed. Legend buyers only when they turned on "Show my name" in their
 * profile settings (publicData "showNameOnBoards"). Each member gives only their public name and
 * profile photo: never an email, a count, a % or an amount.
 *
 * The list is read with the Integration API (every member's saved "rank") and kept for an hour
 * (configCapeSwapTrust.js, ranks.hallOfFameCacheMinutes). Without the Integration API keys it
 * answers { available: false }. With the "ranks" switch off: 404.
 */
const trust = require('../../src/config/configCapeSwapTrust');
const { RANK_KEY, LEGEND } = require('../../src/util/capeswapRanksCore');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');

const SHOW_NAME_KEY = 'showNameOnBoards';
const PER_PAGE = 100;
// A safety stop: 100 pages of 100 members
const MAX_PAGES = 100;
// The most members shown in each list
const MAX_LISTED = 200;
const IMAGE_VARIANTS = ['square-small', 'square-small2x'];

const ranksOn = () => trust.switches?.ranks === true;
const cacheMs = () => (trust.ranks?.hallOfFameCacheMinutes || 60) * 60 * 1000;

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

/**
 * One member as the page shows them: public name and photo only
 */
const memberOf = (user, imagesById) => {
  const profile = user?.attributes?.profile || {};
  const imageId = idOf(user?.relationships?.profileImage?.data?.id);
  const variants = imageId ? imagesById[imageId]?.attributes?.variants : null;
  const image = variants
    ? IMAGE_VARIANTS.reduce((acc, name) => {
        const v = variants[name];
        return v?.url ? { ...acc, [name]: { url: v.url, width: v.width, height: v.height } } : acc;
      }, {})
    : null;
  return {
    id: idOf(user.id),
    name: typeof profile.displayName === 'string' ? profile.displayName : '',
    initials: typeof profile.abbreviatedName === 'string' ? profile.abbreviatedName : '',
    image: image && Object.keys(image).length > 0 ? image : null,
  };
};

/**
 * Who goes on the list, from users/query pages
 *
 * @param {Array<Object>} users
 * @param {Array<Object>} included the profile images
 * @returns {{ sellers: Array<Object>, buyers: Array<Object> }}
 */
const hallOfFameFrom = (users, included) => {
  const imagesById = (included || [])
    .filter(r => r?.type === 'image')
    .reduce((acc, r) => ({ ...acc, [idOf(r.id)]: r }), {});
  const sellers = [];
  const buyers = [];
  (users || []).forEach(user => {
    const a = user?.attributes || {};
    const rank = a.profile?.metadata?.[RANK_KEY];
    if (a.banned || a.deleted || !rank || rank.level !== LEGEND) {
      return;
    }
    if (rank.seller === LEGEND) {
      sellers.push(memberOf(user, imagesById));
    } else if (rank.buyer === LEGEND && a.profile?.publicData?.[SHOW_NAME_KEY] === true) {
      buyers.push(memberOf(user, imagesById));
    }
  });
  const byName = (x, y) => x.name.localeCompare(y.name);
  return {
    sellers: sellers.sort(byName).slice(0, MAX_LISTED),
    buyers: buyers.sort(byName).slice(0, MAX_LISTED),
  };
};

const readAll = async client => {
  const users = [];
  const included = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await client.get('users/query', {
      include: 'profileImage',
      'fields.image': IMAGE_VARIANTS.map(v => `variants.${v}`),
      perPage: PER_PAGE,
      page,
    });
    (res?.data || []).forEach(u => users.push(u));
    (res?.included || []).forEach(r => included.push(r));
    const totalPages = res?.meta?.totalPages || 1;
    const lastPage = res?.meta?.paginationLimit
      ? Math.min(totalPages, res.meta.paginationLimit)
      : totalPages;
    if (page >= lastPage) {
      break;
    }
  }
  return hallOfFameFrom(users, included);
};

let cache = null;
let reading = null;

/**
 * The list, read again when older than the cache time. One read at a time.
 */
const currentList = async (client, now = Date.now()) => {
  if (cache && now - cache.at < cacheMs()) {
    return cache.list;
  }
  if (!reading) {
    reading = readAll(client)
      .then(list => {
        cache = { at: Date.now(), list };
        return list;
      })
      .finally(() => {
        reading = null;
      });
  }
  return reading;
};

const list = async (req, res) => {
  if (!ranksOn()) {
    return res.status(404).json({ ok: false, error: 'off' });
  }
  const client = getIntegrationClient();
  if (!client) {
    return res.status(200).json({ ok: true, available: false, sellers: [], buyers: [] });
  }
  try {
    const found = await currentList(client);
    res.set('Cache-Control', 'public, max-age=300');
    return res.status(200).json({ ok: true, available: true, ...found });
  } catch (e) {
    return res.status(502).json({ ok: false, error: 'failed' });
  }
};

// Tests only
const clearCacheForTests = () => {
  cache = null;
  reading = null;
};

module.exports = { list, hallOfFameFrom, clearCacheForTests, SHOW_NAME_KEY };
