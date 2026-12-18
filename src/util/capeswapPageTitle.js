/**
 * Every page's browser tab title is "Page name | CapeSwap" (fix round 2, fix 5): the page's
 * own name first, then the site's name, once.
 *
 * - "Request a new password" becomes "Request a new password | CapeSwap".
 * - A title that already ends with the site's name is left as it is: "Hearts | CapeSwap".
 * - A title that starts with the site's name is turned around: "CapeSwap | Buy and sell
 *   superhero collectibles" becomes "Buy and sell superhero collectibles | CapeSwap".
 * - Anything after a "| CapeSwap |" in the middle is left out.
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
  const lower = s => s.toLowerCase();
  const prefix = `${name} | `;
  const suffix = ` | ${name}`;
  let pageName = text;
  while (lower(pageName).startsWith(lower(prefix))) {
    pageName = pageName.slice(prefix.length).trim();
  }
  const middle = lower(pageName).indexOf(lower(`${suffix} |`));
  if (middle >= 0) {
    pageName = pageName.slice(0, middle).trim();
  }
  while (lower(pageName).endsWith(lower(suffix))) {
    pageName = pageName.slice(0, -suffix.length).trim();
  }
  if (!pageName || lower(pageName) === lower(name)) {
    return name;
  }
  return `${pageName}${suffix}`;
};

/**
 * Does this tab title follow "Page name | CapeSwap"?
 *
 * @param {string} title
 * @param {string} siteName
 * @returns {boolean}
 */
export const followsTitleRule = (title, siteName) => {
  const text = typeof title === 'string' ? title : '';
  const suffix = ` | ${siteName}`;
  return text.length > suffix.length && text.endsWith(suffix) && text.trim() === text;
};
