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
 * Links that are known to find nothing (fix #3: counted by the server at most once an hour) are
 * left out too, and so are columns left with no links. "Shop all" and the ALL tile always show.
 *
 * @param {Object} menu a menu of configMegaMenu.js
 * @param {Object} params
 * @param {Object} params.intl
 * @param {Array<Object>} params.listingFields config.listing.listingFields
 * @param {Function?} params.findsNothing (href) => true for a link known to find nothing
 * @returns {Object} { id, shopAllLink, shopAllText, columns, chips, tiles }
 */
export const buildMenu = (menu, { intl, listingFields, findsNothing = () => false }) => {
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
          return href && item?.id && hasText(intl, textId) && !findsNothing(href)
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
          const href = withSearchParam(shopAllLink, field.param, id);
          return option?.label && !findsNothing(href)
            ? { key: id, text: option.label, href }
            : null;
        })
        .filter(Boolean)
    : [];

  // The Universes menu: the home page's universe tiles, then ALL
  const universeTiles = menu.layout === 'universes' ? getUniverseTiles(listingFields) : [];
  const tiles =
    universeTiles.length > 0
      ? [
          ...universeTiles.filter(tile => !findsNothing(tile.href)),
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

/**
 * Every search link a built menu shows (its column links, chips and universe tiles, but not
 * "Shop all" or the ALL tile), for counting.
 *
 * @param {Object} built what buildMenu returned
 * @returns {Array<string>} the addresses
 */
export const menuSearchLinks = built => [
  ...(built?.columns || []).flatMap(column => column.links.map(link => link.href)),
  ...(built?.chips || []).map(chip => chip.href),
  ...(built?.tiles || []).filter(tile => tile.key !== 'all').map(tile => tile.href),
];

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
