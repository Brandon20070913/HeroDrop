import configMegaMenu from '../config/configMegaMenu';
import { isSiteLink } from './capeswapHomeSections';
import { getUniverseField, getUniverseTiles } from './capeswapUniverses';

/**
 * CapeSwap shop bar menus: the helpers that read config/configMegaMenu.js. Nothing here talks to
 * the network; the promo photo is loaded in components/MegaMenu/megaMenuPhoto.js.
 */

// A column shows at most this many links, unless the menu says otherwise (maxLinksPerColumn)
const MAX_LINKS_PER_COLUMN = 8;
const KEY_PREFIX = 'HeroDrop.megaMenu';

const sameText = (a, b) =>
  typeof a === 'string' &&
  typeof b === 'string' &&
  a.trim() !== '' &&
  a.trim().toLowerCase() === b.trim().toLowerCase();

const sameAddress = (a, b) =>
  typeof a === 'string' && typeof b === 'string' && a.trim() !== '' && a.trim() === b.trim();

/**
 * The menu a shop bar item opens: the one whose `barLink` has the same text (capitals do not
 * matter), else the one with the same address. The text wins, so a "Universes" item that opens
 * /s gets the Universes menu, not the New listings menu (whose address is also /s).
 *
 * @param {Object?} linkConfig a Top bar link from Console: { text, href, ... }
 * @param {Object?} settings config/configMegaMenu.js
 * @returns {Object|null} the menu, or null for a plain link (and when menus are switched off)
 */
export const findMenuFor = (linkConfig, settings = configMegaMenu) => {
  if (settings?.enabled !== true || !linkConfig) {
    return null;
  }
  const menus = Array.isArray(settings.menus) ? settings.menus : [];
  const barOf = menu => menu?.barLink || {};
  return (
    menus.find(menu => sameText(barOf(menu).text, linkConfig.text)) ||
    menus.find(menu => sameAddress(barOf(menu).address, linkConfig.href)) ||
    null
  );
};

/**
 * An address with one more search parameter. The address is kept as written, so commas in it
 * (pub_box=opened,no-box) stay as they are. A parameter of the same name is replaced.
 *
 * @param {string} link a site address, for example "/s?pub_categoryLevel1=comics"
 * @param {string} name the parameter
 * @param {string} value its value (it is encoded here)
 * @returns {string} the address
 */
export const withSearchParam = (link, name, value) => {
  const [path, query = ''] = link.split('?');
  const kept = query.split('&').filter(part => part && part.split('=')[0] !== name);
  return `${path}?${[...kept, `${name}=${encodeURIComponent(value)}`].join('&')}`;
};

// The menu's own "Shop all" address, or the search page
const shopAllOf = menu => (isSiteLink(menu?.shopAllLink) ? menu.shopAllLink.trim() : '/s');

/**
 * The page a menu link opens: its `link`, with its `keywords` searched inside it. Keywords
 * without a link are searched inside the menu's "Shop all" address (its category).
 *
 * @param {Object?} item a link of configMegaMenu.js: { id, link?, keywords? }
 * @param {Object?} menu the menu it is in
 * @returns {string|null} the address, or null when the link has neither
 */
export const linkOfItem = (item, menu) => {
  const link = isSiteLink(item?.link) ? item.link.trim() : null;
  const keywords = typeof item?.keywords === 'string' ? item.keywords.trim() : '';
  if (keywords) {
    return withSearchParam(link || shopAllOf(menu), 'keywords', keywords);
  }
  return link;
};

/**
 * Is there a text with this key? A link without words in en.json is left out, so a half-added
 * link never shows its key.
 *
 * @param {Object} intl
 * @param {string} id the key
 * @returns {boolean}
 */
const hasText = (intl, id) => !!intl?.messages && typeof intl.messages[id] === 'string';

/**
 * The text keys of a menu.
 *
 * @param {string} menuId
 * @returns {Object} functions that give each key
 */
export const menuKeys = menuId => ({
  shopAll: `${KEY_PREFIX}.${menuId}.shopAll`,
  column: columnId => `${KEY_PREFIX}.${menuId}.${columnId}.title`,
  link: (columnId, linkId) => `${KEY_PREFIX}.${menuId}.${columnId}.${linkId}`,
  promo: (promoId, part) => `${KEY_PREFIX}.${menuId}.${promoId}.${part}`,
});

/**
 * Everything one menu shows, ready to draw: its columns with their links, its universe chips
 * and, for the Universes menu, its tiles. Links without an address or without words are left
 * out, and so are empty columns. A column shows at most 8 links (or the menu's
 * maxLinksPerColumn).
 *
 * Every link shows, also one whose search finds nothing yet: a menu is never emptied because the
 * marketplace has few listings (fix #3 hid those links and left the menus empty; undone
 * 2026-12-11). Never hide, remove or empty a menu or its links without asking the owner first.
 *
 * @param {Object} menu a menu of configMegaMenu.js
 * @param {Object} params
 * @param {Object} params.intl
 * @param {Array<Object>} params.listingFields config.listing.listingFields
 * @returns {Object} { id, shopAllLink, shopAllText, columns, chips, tiles }
 */
export const buildMenu = (menu, { intl, listingFields }) => {
  const keys = menuKeys(menu.id);
  const shopAllLink = shopAllOf(menu);
  const maxLinks = Number.isInteger(menu.maxLinksPerColumn)
    ? menu.maxLinksPerColumn
    : MAX_LINKS_PER_COLUMN;

  const columns = (Array.isArray(menu.columns) ? menu.columns : [])
    .map(column => {
      const links = (Array.isArray(column?.links) ? column.links : [])
        .map(item => {
          const href = linkOfItem(item, menu);
          const textId = keys.link(column.id, item?.id);
          return href && item?.id && hasText(intl, textId)
            ? { key: item.id, href, text: intl.formatMessage({ id: textId }) }
            : null;
        })
        .filter(Boolean)
        .slice(0, maxLinks);
      const titleId = keys.column(column?.id);
      const title = hasText(intl, titleId) ? intl.formatMessage({ id: titleId }) : null;
      return links.length > 0 ? { key: column.id, title, links } : null;
    })
    .filter(Boolean);

  // The chips: the universes of the list that are options of the "Universe" field in Console
  const field = getUniverseField(listingFields);
  const chips = field
    ? (Array.isArray(menu.universes) ? menu.universes : [])
        .map(id => {
          const option = field.options.find(o => o?.option === id);
          return option?.label
            ? { key: id, text: option.label, href: withSearchParam(shopAllLink, field.param, id) }
            : null;
        })
        .filter(Boolean)
    : [];

  // The Universes menu: the home page's universe tiles, then ALL
  const universeTiles = menu.layout === 'universes' ? getUniverseTiles(listingFields) : [];
  const tiles =
    universeTiles.length > 0
      ? [
          ...universeTiles,
          {
            key: 'all',
            label: intl.formatMessage({ id: `${KEY_PREFIX}.allUniverses` }),
            colorKey: 'ALL',
            href: '/s',
          },
        ]
      : [];

  return {
    id: menu.id,
    layout: menu.layout === 'universes' ? 'universes' : 'columns',
    emoji: typeof menu.emoji === 'string' ? menu.emoji : '',
    shopAllLink,
    shopAllText: hasText(intl, keys.shopAll) ? intl.formatMessage({ id: keys.shopAll }) : null,
    columns,
    chips,
    tiles,
  };
};

// ================ Checks: a menu must never open empty ================ //

// The search parameter of a top-level category (Console > Listings > Listing categories)
const CATEGORY_PARAM = 'pub_categoryLevel1';

const decodePart = value => {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch (e) {
    return '';
  }
};

/**
 * How many links a built menu shows in its body: the column links and the universe tiles (not
 * the ALL tile). "Shop all", the promo button and the universe chips are not counted.
 *
 * @param {Object} built what buildMenu returned
 * @returns {number}
 */
export const menuLinkCount = built =>
  (built?.columns || []).reduce((sum, column) => sum + (column?.links?.length || 0), 0) +
  (built?.tiles || []).filter(tile => tile.key !== 'all').length;

/**
 * The category ids a site address searches, for example ["comics"] for
 * "/s?pub_categoryLevel1=comics&sort=createdAt".
 *
 * @param {string} href
 * @returns {Array<string>}
 */
export const categoryIdsOfLink = href => {
  const query = typeof href === 'string' ? href.split('?')[1] || '' : '';
  return query
    .split('&')
    .filter(part => part.split('=')[0] === CATEGORY_PARAM)
    .flatMap(part => decodePart(part.slice(CATEGORY_PARAM.length + 1)).split(','))
    .map(id => id.trim())
    .filter(Boolean);
};

/**
 * Every address a menu of configMegaMenu.js uses: its "Shop all" link (its universe chips
 * search inside it) and the links of its columns.
 *
 * @param {Object} menu
 * @returns {Array<string>}
 */
export const menuAddresses = menu =>
  [
    shopAllOf(menu),
    ...(Array.isArray(menu?.columns) ? menu.columns : []).flatMap(column =>
      (Array.isArray(column?.links) ? column.links : []).map(item => linkOfItem(item, menu))
    ),
  ].filter(Boolean);

// Every category id in Console's list, the subcategories' too
const allCategoryIds = categories =>
  (Array.isArray(categories) ? categories : []).flatMap(category => [
    category?.id,
    ...allCategoryIds(category?.subcategories),
  ]);

/**
 * What is wrong with the menus of the shop bar: a bar item whose menu would open with no links,
 * and a menu link that searches a category id Console does not have (renamed or removed in
 * Console, so the link finds nothing).
 *
 * @param {Object} params
 * @param {Array<Object>} params.barLinks the shop bar's links from Console: { text, href }
 * @param {Object} params.intl
 * @param {Array<Object>?} params.listingFields config.listing.listingFields
 * @param {Array<Object>?} params.categories config.categoryConfiguration.categories. Without
 *   them the category ids are not checked.
 * @param {Object?} params.settings config/configMegaMenu.js
 * @returns {Array<string>} one sentence for each problem
 */
export const menuProblems = params => {
  const { barLinks, intl, listingFields, categories, settings = configMegaMenu } = params;
  const known = new Set(allCategoryIds(categories).filter(Boolean));
  const checkCategories = known.size > 0;

  return (Array.isArray(barLinks) ? barLinks : []).flatMap(barLink => {
    const menu = findMenuFor(barLink, settings);
    if (!menu) {
      return [];
    }
    const name = barLink.text;
    const problems = [];
    if (menuLinkCount(buildMenu(menu, { intl, listingFields })) === 0) {
      problems.push(
        `CapeSwap shop menu "${name}" has no links. Check its columns in ` +
          `src/config/configMegaMenu.js (menu "${menu.id}") and their words in en.json.`
      );
    }
    if (checkCategories) {
      const unknown = [...new Set(menuAddresses(menu).flatMap(categoryIdsOfLink))].filter(
        id => !known.has(id)
      );
      if (unknown.length > 0) {
        problems.push(
          `CapeSwap shop menu "${name}" links to categories that are not in Console: ` +
            `${unknown.join(', ')}. Update src/config/configMegaMenu.js (menu "${menu.id}").`
        );
      }
    }
    return problems;
  });
};

/**
 * In development only: a console warning for each problem menuProblems finds, naming the bar
 * item. Nothing is checked or logged on the live site.
 *
 * @param {Object} params what menuProblems takes
 */
export const warnAboutMenuProblems = params => {
  if (process.env.NODE_ENV !== 'development') {
    return;
  }
  // eslint-disable-next-line no-console
  menuProblems(params).forEach(problem => console.warn(problem));
};

/**
 * The promo card a menu shows now: its `promo`, or `promoWhenOff` while what the promo needs
 * (Premium, the grand opening offer) is off. Null when there is nothing to show.
 *
 * @param {Object} menu a menu of configMegaMenu.js
 * @param {Object} switches { premium: boolean, grandOpening: boolean }
 * @returns {Object|null} the promo settings
 */
export const pickPromo = (menu, switches = {}) => {
  const promo = menu?.promo;
  if (!promo?.id) {
    return null;
  }
  const needs = promo.needs;
  const isOn = !needs || switches[needs] === true;
  if (isOn) {
    return promo;
  }
  return menu.promoWhenOff?.id ? menu.promoWhenOff : null;
};

/**
 * The search for a menu's promo photo: the filters of its "Shop all" address that the
 * Marketplace API reads as they are (the listing fields and keywords). Price and sort are left
 * out: the photo is always the newest listing.
 *
 * @param {Object} menu a menu of configMegaMenu.js
 * @returns {Object} query parameters for sdk.listings.query
 */
export const photoSearchOf = menu => {
  const query = shopAllOf(menu).split('?')[1] || '';
  return query
    .split('&')
    .filter(Boolean)
    .reduce((params, part) => {
      const [name, value = ''] = part.split('=');
      const decoded = (() => {
        try {
          return decodeURIComponent(value.replace(/\+/g, ' '));
        } catch (e) {
          return '';
        }
      })();
      const usable = (name.startsWith('pub_') || name === 'keywords') && decoded;
      return usable ? { ...params, [name]: decoded } : params;
    }, {});
};
