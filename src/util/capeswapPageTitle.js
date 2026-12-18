/**
 * Every page's browser tab title names the site ("Request a new password | CapeSwap"), the way
 * most pages already did. A title that already names the site anywhere ("Hearts | CapeSwap",
 * "@vaultkid on CapeSwap", "Why collectors pick CapeSwap") is left as it is.
 *
 * @param {string} title the page's own title
 * @param {string} siteName the marketplace name (config.marketplaceName)
 * @returns {string}
 */
export const withSiteName = (title, siteName) => {
  const text = typeof title === 'string' ? title.trim() : '';
  const name = typeof siteName === 'string' ? siteName.trim() : '';
  if (!text || !name) {
    return text || name;
  }
  return text.toLowerCase().includes(name.toLowerCase()) ? text : `${text} | ${name}`;
};
