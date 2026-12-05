import configHeroDropPolicy from '../config/configHeroDropPolicy';

/**
 * HeroDrop policy pages: what the settings in config/configHeroDropPolicy.js mean for the
 * site's links to the Fees, Shipping rules and Returns and refunds pages.
 *
 * Every function takes the settings as its last argument, so tests can pass their own.
 * Without that argument the real settings are used.
 */

// The names of the three pages in the settings file
export const POLICY_FEES = 'fees';
export const POLICY_SHIPPING = 'shipping';
export const POLICY_RETURNS = 'returns';

// A page ID as Console takes it: small letters, numbers, dashes and underscores
const isPageId = value => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]*$/.test(value);

/**
 * May the site show its links to the policy pages?
 *
 * @param {Object?} config the policy settings
 * @returns {boolean} true when the links are switched on
 */
export const arePolicyLinksOn = (config = configHeroDropPolicy) => config?.linksOn === true;

/**
 * The Console ID of one policy page, for example "returns-and-refunds".
 *
 * @param {'fees'|'shipping'|'returns'} page which page
 * @param {Object?} config the policy settings
 * @returns {string|null} the ID, or null while the links are off or the ID is not set
 */
export const getPolicyPageId = (page, config = configHeroDropPolicy) => {
  const pageId = config?.pages?.[page];
  return arePolicyLinksOn(config) && isPageId(pageId) ? pageId : null;
};

/**
 * What a link to one policy page needs: the route's name and the page's ID.
 * Use it as <NamedLink {...linkProps}>.
 *
 * @param {'fees'|'shipping'|'returns'} page which page
 * @param {Object?} config the policy settings
 * @returns {{ name: string, params: { pageId: string } }|null} null when there is no link to show
 */
export const getPolicyLinkProps = (page, config = configHeroDropPolicy) => {
  const pageId = getPolicyPageId(page, config);
  return pageId ? { name: 'CMSPage', params: { pageId } } : null;
};
