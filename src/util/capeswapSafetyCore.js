/**
 * CapeSwap safety (22 features, batch 1): the small rules the website and the server share.
 *
 *   - Verified collector links (2): reading the link a seller typed, and which of a seller's
 *     links are approved.
 *   - New seller limits (3): who counts as a new seller, and which limit a listing breaks.
 *   - Too-good-to-be-true check (4): is a price far below the retail price?
 *
 * It is a plain "module.exports" file with no imports, so the server can read it without a
 * build step. The numbers come from src/config/configFeatures22.js and are passed in.
 */

// ================ Verified collector links (2) ================ //

const LINKS_KEY = 'capeswapLinks';
const LINK_PENDING = 'pending';
const LINK_APPROVED = 'approved';
const LINK_REJECTED = 'rejected';

const trimmed = value =>
  `${value == null ? '' : value}`
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '');

// What each place accepts: the web address forms, and what a name may look like there
const LINK_RULES = {
  instagram: {
    paths: [/^instagram\.com\/([^/]+)$/i],
    name: /^[a-z0-9._]{1,30}$/,
    lower: true,
    url: name => `https://www.instagram.com/${name}/`,
  },
  reddit: {
    paths: [/^(?:old\.)?reddit\.com\/(?:user|u)\/([^/]+)$/i, /^\/?u\/([^/]+)$/i],
    name: /^[A-Za-z0-9_-]{3,20}$/,
    lower: false,
    url: name => `https://www.reddit.com/user/${name}`,
  },
  discord: {
    paths: [/^discord(?:app)?\.com\/users\/(\d{17,20})$/i],
    name: /^(?:[a-z0-9._]{2,32}|\d{17,20})$/,
    lower: true,
    // A Discord name has no page of its own; only a numeric user ID does
    url: name => (/^\d{17,20}$/.test(name) ? `https://discord.com/users/${name}` : null),
  },
  whatnot: {
    paths: [/^whatnot\.com\/user\/([^/]+)$/i],
    name: /^[a-z0-9_.-]{2,30}$/,
    lower: true,
    url: name => `https://www.whatnot.com/user/${name}`,
  },
};

/**
 * Reads what a seller typed for one place: a full link, "@name" or just the name.
 *
 * @param {string} platform 'instagram' | 'reddit' | 'discord' | 'whatnot'
 * @param {string} input
 * @returns {{ handle: string, url: string|null }|null} null when it can't be that place's link
 */
const parseLink = (platform, input) => {
  const rule = LINK_RULES[platform];
  const text = trimmed(input);
  if (!rule || !text || text.length > 200) {
    return null;
  }
  let name = null;
  rule.paths.forEach(path => {
    const match = name ? null : text.match(path);
    if (match) {
      name = match[1];
    }
  });
  if (!name) {
    // Not a link of this place: it has to be a bare name then (no dots-and-slashes address)
    if (/[/\s]/.test(text)) {
      return null;
    }
    name = text.replace(/^@/, '');
  }
  name = name.replace(/^@/, '');
  if (rule.lower) {
    name = name.toLowerCase();
  }
  if (!rule.name.test(name)) {
    return null;
  }
  return { handle: name, url: rule.url(name) };
};

/**
 * Every link saved for a seller, one per place: { instagram: { handle, url, status, ... } }
 *
 * @param {Object} metadata the user's metadata
 */
const linksOf = metadata => {
  const saved = metadata && typeof metadata === 'object' ? metadata[LINKS_KEY] : null;
  if (!saved || typeof saved !== 'object') {
    return {};
  }
  return Object.keys(LINK_RULES).reduce((all, platform) => {
    const link = saved[platform];
    return link && typeof link === 'object' && typeof link.handle === 'string'
      ? { ...all, [platform]: link }
      : all;
  }, {});
};

/**
 * The links a profile may show: only the ones CapeSwap approved.
 *
 * @param {Object} metadata the user's metadata
 * @param {Array<string>?} platforms the order to show them in
 * @returns {Array<{ platform, handle, url }>}
 */
const approvedLinksOf = (metadata, platforms = Object.keys(LINK_RULES)) => {
  const links = linksOf(metadata);
  return platforms
    .filter(platform => links[platform] && links[platform].status === LINK_APPROVED)
    .map(platform => {
      const rule = LINK_RULES[platform];
      const handle = links[platform].handle;
      // The address is built again here, never read from what was saved
      return { platform, handle, url: rule.name.test(handle) ? rule.url(handle) : null };
    });
};

// ================ New seller limits (3) ================ //

const FOUNDING_SELLER_KEY = 'foundingSeller';
const SELLER_LIMIT_KEY = 'capeswapSellerLimit';

const salesOf = metadata => {
  const sales = Number(metadata && metadata.successfulSales);
  return Number.isFinite(sales) && sales > 0 ? Math.floor(sales) : 0;
};

const isFoundingSeller = metadata => !!metadata && metadata[FOUNDING_SELLER_KEY] === true;

/**
 * Do the new seller limits apply to this seller?
 *
 * @param {Object} metadata the seller's user metadata (the server keeps successfulSales there)
 * @param {Object} settings configFeatures22
 */
const isNewSeller = (metadata, settings) =>
  !isFoundingSeller(metadata) && salesOf(metadata) < settings.newSellerSales;

/**
 * Which limit a listing breaks, for a new seller.
 *
 * @param {Object} params
 * @param {number} params.priceCents the listing's price
 * @param {number} params.openListings the seller's open listings, this one included
 * @param {Object} settings configFeatures22
 * @returns {'price'|'count'|null}
 */
const limitProblem = ({ priceCents, openListings }, settings) => {
  if (Number.isFinite(priceCents) && priceCents > settings.newSellerMaxPriceCents) {
    return 'price';
  }
  if (Number.isFinite(openListings) && openListings > settings.newSellerMaxListings) {
    return 'count';
  }
  return null;
};

// ================ Too-good-to-be-true check (4) ================ //

const isCents = value => Number.isInteger(value) && value > 0;

/**
 * Is the price under the given percent of the retail price?
 *
 * @param {number} priceCents
 * @param {number} retailCents the listing's retail price (Retail Check), in cents
 * @param {number} percent e.g. 40
 */
const isFarBelowRetail = (priceCents, retailCents, percent) =>
  isCents(priceCents) &&
  isCents(retailCents) &&
  Number.isFinite(percent) &&
  percent > 0 &&
  priceCents * 100 < retailCents * percent;

module.exports = {
  LINKS_KEY,
  LINK_PENDING,
  LINK_APPROVED,
  LINK_REJECTED,
  LINK_PLATFORMS: Object.keys(LINK_RULES),
  parseLink,
  linksOf,
  approvedLinksOf,
  FOUNDING_SELLER_KEY,
  SELLER_LIMIT_KEY,
  salesOf,
  isFoundingSeller,
  isNewSeller,
  limitProblem,
  isFarBelowRetail,
};
