import configHeroDropFooter from '../../../../config/configHeroDropFooter';
import { sanitizeUrl } from '../../../../util/sanitize';
import { constructQueryParamName } from '../../../../util/search';

import { exposeSocialMediaProps } from '../../Field/Field.helpers';
import { getPlatformIcon, getPlatformName } from '../../Primitives/Link/SocialMediaLink';

import { discordIcon } from './discordIcon';
import { redditIcon } from './redditIcon';

// ================ Copyright ================ //

// "© 2026", "(c) 2026" or "Copyright 2026": the sign or word, then a year
const COPYRIGHT_YEAR = /(©|\(c\)|copyright)(\s*)(19|20)\d{2}\b/gi;

/**
 * The copyright line from Console, with its year changed to this year, so "© 2026 CapeSwap"
 * never goes out of date. A line without a year after © is left as it is.
 *
 * @param {string?} text the copyright line as typed in Console
 * @param {number} year this year
 * @returns {string?} the line with this year
 */
export const withCurrentYear = (text, year) =>
  typeof text === 'string' && Number.isInteger(year)
    ? text.replace(COPYRIGHT_YEAR, (_, sign, space) => `${sign}${space}${year}`)
    : text;

// ================ Addresses ================ //

/**
 * An address typed into configHeroDrop counts only when it is a full web address
 * (it starts with https:// or http://). Anything else is treated as "not set",
 * so the footer never shows a link that leads nowhere.
 *
 * @param {string?} value the address as typed
 * @returns {string|null} the address, or null
 */
export const getOutsideUrl = value => {
  const url = typeof value === 'string' ? value.trim() : '';
  if (!/^https?:\/\/\S+$/i.test(url)) {
    return null;
  }
  const cleanUrl = sanitizeUrl(url);
  return cleanUrl === 'about:blank' ? null : cleanUrl;
};

// An address in a Console footer block: a page of this site ("/..."), a full web address,
// or an email address ("mailto:..."). Anything else is not a link the footer can stand behind.
const getBlockLinkHref = value => {
  const href = typeof value === 'string' ? value.trim() : '';
  if (/^\/(?!\/)/.test(href)) {
    return href;
  }
  if (/^(https?:\/\/|mailto:)\S+$/i.test(href)) {
    const cleanUrl = sanitizeUrl(href);
    return cleanUrl === 'about:blank' ? null : cleanUrl;
  }
  return null;
};

// ================ Social links ================ //

/**
 * A social link setting counts only when it is a full https:// address. Anything else (empty,
 * http://, a bare name) is treated as "not set", so the icon stays hidden.
 *
 * @param {string?} value the address as set
 * @returns {string|null} the address, or null
 */
export const getSecureUrl = value => {
  const url = typeof value === 'string' ? value.trim() : '';
  if (!/^https:\/\/[^\s/?#]+\S*$/i.test(url)) {
    return null;
  }
  const cleanUrl = sanitizeUrl(url);
  return cleanUrl === 'about:blank' ? null : cleanUrl;
};

// The networks whose address comes from a setting (configHeroDrop.socialUrls), never from
// Console, in the order their icons come after Console's links. TikTok and YouTube are in
// Console too, but their Console links are not used.
const SETTING_NETWORKS = [
  { id: 'tiktok', name: getPlatformName('tiktok'), Icon: getPlatformIcon('tiktok') },
  { id: 'youtube', name: getPlatformName('youtube'), Icon: getPlatformIcon('youtube') },
  { id: 'reddit', name: 'Reddit', Icon: redditIcon },
  { id: 'discord', name: 'Discord', Icon: discordIcon },
];
const isSettingNetwork = platform => SETTING_NETWORKS.some(n => n.id === platform);

/**
 * The footer's social icons.
 *
 * - First, one icon per social link from Console, in Console order, with the template's own
 *   icons (today: Instagram). A link with a network the site does not know, or without a
 *   usable address, is left out.
 * - TikTok and YouTube links from Console are always left out.
 * - Then TikTok, YouTube, Reddit and Discord, each only when its setting is a full https://
 *   address, linking to that address.
 *
 * @param {Array<Object>?} socialMediaLinks the social links saved in Console
 * @param {Object?} socialUrls the settings: { tiktok, youtube, reddit, discord }
 * @returns {Array<{ name: string, Icon: Function, href: string }>} links in the order shown
 */
export const getSocialLinks = (socialMediaLinks, socialUrls) => {
  const links = Array.isArray(socialMediaLinks) ? socialMediaLinks : [];
  const fromConsole = links
    .map(sml => exposeSocialMediaProps(sml?.link || {}))
    .filter(({ platform }) => !isSettingNetwork(platform))
    .map(({ platform, href }) => ({
      name: getPlatformName(platform),
      Icon: getPlatformIcon(platform),
      href,
    }))
    .filter(({ name, Icon, href }) => name && Icon && href && href !== 'about:blank');

  const settings = socialUrls && typeof socialUrls === 'object' ? socialUrls : {};
  const fromSettings = SETTING_NETWORKS.map(({ id, name, Icon }) => ({
    name,
    Icon,
    href: getSecureUrl(settings[id]),
  })).filter(({ href }) => !!href);

  return [...fromConsole, ...fromSettings];
};

// ================ Row 1: link groups written in Console ================ //

// "## About", or "**About**" on a line of its own
const HEADING_LINE = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/;
const BOLD_LINE = /^\s*(\*\*|__)\s*(.+?)\s*\1\s*$/;
// "[Shipping](/p/shipping)"
const MARKDOWN_LINK = /\[([^\]]+)\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/g;

const getHeading = line => {
  const fromHeading = line.match(HEADING_LINE);
  const text = fromHeading ? fromHeading[1] : line;
  const fromBold = text.match(BOLD_LINE);
  if (!fromHeading && !fromBold) {
    return null;
  }
  const heading = (fromBold ? fromBold[2] : text).trim();
  return heading.length > 0 ? heading : null;
};

/**
 * The link groups the owner wrote in Console > Content > Footer.
 *
 * A footer content block becomes a group when its first line is a heading ("## About" or
 * "**About**") and it has at least one link under it ("- [Shipping](/p/shipping)").
 * A block without a heading, or without a link, is not a group.
 *
 * @param {Array<Object>?} blocks the footer's content blocks from Console
 * @returns {Array<{ id: string, title: string, links: Array<{ key: string, label: string, href: string }> }>}
 */
export const getConsoleGroups = blocks =>
  (Array.isArray(blocks) ? blocks : [])
    .map((block, index) => {
      const content = typeof block?.text?.content === 'string' ? block.text.content : '';
      const lines = content.split(/\r?\n/);
      const firstLineIndex = lines.findIndex(line => line.trim().length > 0);
      const title = firstLineIndex > -1 ? getHeading(lines[firstLineIndex]) : null;
      if (!title) {
        return null;
      }

      const body = lines.slice(firstLineIndex + 1).join('\n');
      const links = [...body.matchAll(MARKDOWN_LINK)]
        .map(([, label, address], linkIndex) => ({
          key: `link-${linkIndex}`,
          label: label.replace(/\*\*|__/g, '').trim(),
          href: getBlockLinkHref(address),
        }))
        .filter(link => link.label && link.href);

      return links.length > 0 ? { id: `console-${index}`, title, links } : null;
    })
    .filter(group => !!group);

// ================ Row 2: link groups built from the listing settings ================ //

// One link per option of a "select one" listing field, when shoppers can filter by that field
const getFieldLinks = (listingFields, fieldKey) => {
  const field = (listingFields || []).find(f => f?.key === fieldKey);
  const canFilter = field?.schemaType === 'enum' && field?.filterConfig?.indexForSearch === true;
  if (!canFilter) {
    return [];
  }
  const param = constructQueryParamName(field.key, field.scope || 'public');
  return (field.enumOptions || [])
    .filter(o => o?.option != null && o?.label)
    .map(o => ({
      key: `${o.option}`,
      label: o.label,
      search: `?${param}=${encodeURIComponent(o.option)}`,
    }));
};

// One link per top category, when the browse page has its category filter switched on
const getCategoryLinks = config => {
  const categoryFilter = (config?.search?.defaultFilters || []).find(
    f => f?.schemaType === 'category'
  );
  const levelKey = categoryFilter?.nestedParams?.[0];
  if (!levelKey) {
    return [];
  }
  const param = constructQueryParamName(levelKey, categoryFilter.scope || 'public');
  return (config?.categoryConfiguration?.categories || [])
    .filter(c => c?.id && c?.name)
    .map(c => ({
      key: c.id,
      label: c.name,
      search: `?${param}=${encodeURIComponent(c.id)}`,
    }));
};

/**
 * The three groups the site builds from the listing settings in Console: Universes, Categories
 * and Condition. Every link opens the browse page with that one filter on, and the groups follow
 * the settings by themselves.
 *
 * A group whose setting is missing, or is not a filter on the browse page, is left out: its
 * links would not filter anything. "allLabel" is the text key of a last link that opens the
 * whole browse page.
 *
 * @param {Object} config the app configuration (useConfiguration)
 * @param {Object?} fieldKeys the IDs of the two listing fields. Defaults to configHeroDropFooter.js
 * @returns {Array<{ id: string, title: string, allLabel: string?, links: Array<{ key: string, label: string, search: string }> }>}
 */
export const getFilterGroups = (config, fieldKeys = configHeroDropFooter) => {
  const listingFields = config?.listing?.listingFields;
  const groups = [
    {
      id: 'universes',
      title: 'HeroDrop.footer.group.universes',
      allLabel: 'HeroDrop.footer.link.allUniverses',
      links: getFieldLinks(listingFields, fieldKeys.universeFieldKey),
    },
    {
      id: 'categories',
      title: 'HeroDrop.footer.group.categories',
      allLabel: 'HeroDrop.footer.link.allCategories',
      links: getCategoryLinks(config),
    },
    {
      id: 'condition',
      title: 'HeroDrop.footer.group.condition',
      links: getFieldLinks(listingFields, fieldKeys.conditionFieldKey),
    },
  ];
  return groups.filter(group => group.links.length > 0);
};
