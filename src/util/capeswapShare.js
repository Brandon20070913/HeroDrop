/**
 * CapeSwap: sharing a profile or a collection.
 *
 * The link is the normal profile address, /u/<user ID>. A pretty address like /@vaultkid is not
 * used: Sharetribe does not keep display names unique (two people can both be "vaultkid"), so a
 * name could open the wrong person's shop. The collection link is the same address with
 * ?tab=collection, which opens the profile on the Collection tab.
 */
import { TAB_COLLECTION, TAB_QUERY_PARAM } from './capeswapProfileView';

const trimSlash = url => (url || '').replace(/\/+$/, '');

/**
 * @param {string} rootUrl config.marketplaceRootURL
 * @param {string} userId
 * @param {Object?} options
 * @param {boolean?} options.collection true for the collection link
 * @returns {string}
 */
export const profileShareUrl = (rootUrl, userId, options = {}) => {
  const base = `${trimSlash(rootUrl)}/u/${encodeURIComponent(userId)}`;
  return options.collection ? `${base}?${TAB_QUERY_PARAM}=${TAB_COLLECTION}` : base;
};

const enc = encodeURIComponent;

/**
 * The share pages of X, Facebook and Reddit, filled in with the link and a short text.
 *
 * @param {Object} params
 * @param {string} params.url
 * @param {string} params.text
 * @returns {Array<{id: string, href: string}>}
 */
export const shareTargets = ({ url, text }) => [
  { id: 'x', href: `https://x.com/intent/tweet?text=${enc(text)}&url=${enc(url)}` },
  { id: 'facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}` },
  { id: 'reddit', href: `https://www.reddit.com/submit?url=${enc(url)}&title=${enc(text)}` },
];

/**
 * Use the phone's own share sheet? Only on a touch screen that has one. On a computer the
 * site's small menu shows instead.
 */
export const canUseShareSheet = () =>
  typeof window !== 'undefined' &&
  typeof window.navigator?.share === 'function' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(pointer: coarse)').matches;

/**
 * Copy text to the clipboard. Resolves true when it worked.
 */
export const copyText = text => {
  if (typeof window === 'undefined') {
    return Promise.resolve(false);
  }
  if (window.navigator?.clipboard?.writeText) {
    return window.navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => copyWithTextArea(text));
  }
  return Promise.resolve(copyWithTextArea(text));
};

const copyWithTextArea = text => {
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch (e) {
    return false;
  }
};
