import { matchPathname } from './routes';

/**
 * Works out where each link the owner added in Console (Content > Top bar) goes.
 *
 * A link to a page of this site gets a `route` (page name, params and the rest of the address),
 * which NamedLink can use to open the page without a full reload.
 * Any other link is returned as it is and opens as an outside link.
 * The order of the list is kept.
 *
 * @param {Array<Object>} customLinks links like { group, text, type, href }
 * @param {Array<Object>} routeConfiguration the pages of this site
 * @returns {Array<Object>} the same links, with `route` added where the address is a page here
 */
export const getResolvedCustomLinks = (customLinks, routeConfiguration) => {
  const links = Array.isArray(customLinks) ? customLinks : [];
  return links.map(linkConfig => {
    const { type, href } = linkConfig;
    const isInternalLink = type === 'internal' || href.charAt(0) === '/';
    if (isInternalLink) {
      // Internal link
      try {
        const testURL = new URL('http://my.marketplace.com' + href);
        const matchedRoutes = matchPathname(testURL.pathname, routeConfiguration);
        if (matchedRoutes.length > 0) {
          const found = matchedRoutes[0];
          const to = { search: testURL.search, hash: testURL.hash };
          return {
            ...linkConfig,
            route: {
              name: found.route?.name,
              params: found.params,
              to,
            },
          };
        }
      } catch (e) {
        return linkConfig;
      }
    }
    return linkConfig;
  });
};
