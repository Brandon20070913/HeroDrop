/**
 * CapeSwap link preview (December 19, 2026): the picture, title and description that show when a
 * CapeSwap link is shared in a message or a post (the Open Graph and X card tags).
 *
 * - Home page: the title and description follow LAUNCH_MODE (texts in en.json,
 *   HeroDrop.sharePreview.*), with the CapeSwap logo picture.
 * - A page with no picture of its own shows the logo picture (src/components/Page/Page.js). Its
 *   own title stays.
 * - A members-only page, which the server sends empty to signed-out visitors and link bots (the
 *   Sell page, /l/new), gets the home page's whole preview (src/routing/Routes.js).
 *
 * The code wins over Console's "SEO and social sharing" fields of the home page and over the
 * Brand settings sharing image: Console can't switch texts with LAUNCH_MODE, and its pictures come
 * from imgix, while this one is served from the site's own address.
 */
import { readBuyingOpens } from './capeswapLaunchModeCore';

// public/static/capeswap-share-image.png. The server sends /static before the password gate, so
// the picture loads without a login on staging too.
export const SHARE_IMAGE_PATH = '/static/capeswap-share-image.png';
export const SHARE_IMAGE_WIDTH = 1200;
export const SHARE_IMAGE_HEIGHT = 630;

/**
 * The picture's full address, e.g. https://www.capeswap.com/static/capeswap-share-image.png
 *
 * @param {string?} marketplaceRootURL e.g. https://www.capeswap.com
 * @returns {string}
 */
export const shareImageURL = marketplaceRootURL =>
  `${`${marketplaceRootURL || ''}`.replace(/\/+$/, '')}${SHARE_IMAGE_PATH}`;

/**
 * The logo picture, in the shape Page.js takes for facebookImages and twitterImages.
 *
 * @param {string?} marketplaceRootURL
 * @param {Object?} intl react-intl, for the picture's alt text
 * @returns {Array<Object>}
 */
export const shareImages = (marketplaceRootURL, intl) => {
  const alt =
    typeof intl?.formatMessage === 'function'
      ? intl.formatMessage({ id: 'HeroDrop.sharePreview.imageAlt' })
      : null;
  return [
    {
      name: 'capeswapShare',
      url: shareImageURL(marketplaceRootURL),
      width: SHARE_IMAGE_WIDTH,
      height: SHARE_IMAGE_HEIGHT,
      ...(alt ? { alt } : {}),
    },
  ];
};

/**
 * "January 20, 2027", from YYYY-MM-DD. The day is read as a calendar day, so it never moves by a
 * time zone. A missing or impossible day gives the default day (configCapeSwapLaunchMode.js).
 *
 * @param {Object} intl react-intl
 * @param {string?} ymd e.g. '2027-01-20'
 * @returns {string}
 */
export const formatBuyingOpensWithYear = (intl, ymd) => {
  const [y, m, d] = readBuyingOpens(ymd)
    .split('-')
    .map(Number);
  return intl.formatDate(new Date(Date.UTC(y, m - 1, d, 12)), {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
};

/**
 * The home page's preview, in the shape Page.js takes for socialSharing.
 * While buying is closed (sellers_only): "CapeSwap is now open for sellers!"; with LAUNCH_MODE=open:
 * "CapeSwap is open! Suit up your shelf."
 *
 * @param {Object} intl react-intl
 * @param {string?} marketplaceRootURL
 * @param {Object} launch
 * @param {boolean} launch.buyingClosed from isBuyingClosedInState
 * @param {string?} launch.buyingOpens YYYY-MM-DD, from buyingOpensInState
 * @returns {{ title: string, description: string, images1200: Array<Object>, images600: Array<Object> }}
 */
export const homeSharing = (intl, marketplaceRootURL, launch = {}) => {
  const { buyingClosed, buyingOpens } = launch;
  const images = shareImages(marketplaceRootURL, intl);
  const title = buyingClosed
    ? intl.formatMessage({ id: 'HeroDrop.sharePreview.sellersOnly.title' })
    : intl.formatMessage({ id: 'HeroDrop.sharePreview.open.title' });
  const description = buyingClosed
    ? intl.formatMessage(
        { id: 'HeroDrop.sharePreview.sellersOnly.description' },
        { date: formatBuyingOpensWithYear(intl, buyingOpens) }
      )
    : intl.formatMessage({ id: 'HeroDrop.sharePreview.open.description' });
  return { title, description, images1200: images, images600: images };
};
