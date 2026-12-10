/**
 * Construct a list of custom CSS Properties from branding config.
 *
 * @param {Object} brandingConfig branding configuration
 * @returns Object literal containing custom CSS Properties (e.g. ['--marketplaceColor']: #aaff00).
 */
export const getCustomCSSPropertiesFromConfig = brandingConfig => {
  const marketplaceColorsMaybe = brandingConfig.marketplaceColor
    ? {
        ['--marketplaceColor']: brandingConfig.marketplaceColor,
        ['--marketplaceColorDark']: brandingConfig.marketplaceColorDark,
        ['--marketplaceColorLight']: brandingConfig.marketplaceColorLight,
      }
    : {};
  const primaryButtonColorsMaybe = brandingConfig.colorPrimaryButton
    ? {
        ['--colorPrimaryButton']: brandingConfig.colorPrimaryButton,
        ['--colorPrimaryButtonDark']: brandingConfig.colorPrimaryButtonDark,
        ['--colorPrimaryButtonLight']: brandingConfig.colorPrimaryButtonLight,
      }
    : {};

  return { ...marketplaceColorsMaybe, ...primaryButtonColorsMaybe };
};

// CapeSwap: a colour value that may be written into the page's <html> tag as it stands: a hex
// colour, or the hsl()/rgb() text that mergeBrandingConfig makes from one. Nothing else passes.
const SAFE_CSS_COLOR = /^(#[0-9a-f]{3,8}|(hsl|rgb)a?\([0-9.,%\s/-]+\))$/i;

/**
 * CapeSwap: the same custom CSS Properties as text for a style attribute, in the form React
 * writes them on the Page component (e.g. "--marketplaceColor:#aaff00;--marketplaceColorDark:…").
 *
 * The server puts this on the <html> tag of the page it sends (server/renderer.js). Without it the
 * names that follow the brand colour on :root, like --hd-red, hold the template's purple until
 * the browser's script has run: the header's Sell button and the "Deals" link were purple for the
 * first moment of every page.
 *
 * A value that is not a plain colour is left out. That name then keeps its old behaviour (the
 * script sets it), so a strange value can never break the <html> tag.
 *
 * @param {Object} brandingConfig branding configuration
 * @returns {string} text for a style attribute, '' when there is nothing to set
 */
export const getCustomCSSPropertiesAsInlineStyle = brandingConfig =>
  Object.entries(getCustomCSSPropertiesFromConfig(brandingConfig || {}))
    .filter(([, value]) => typeof value === 'string' && SAFE_CSS_COLOR.test(value))
    .map(([key, value]) => `${key}:${value}`)
    .join(';');

/**
 * This includes Custom CSS Properties, which are defined in hosted asset: branding.json
 *
 * @param {Object} brandingConfig branding configuration
 * @param {Node} element DOM element, which gets these CSS vars included.
 */
export const includeCSSProperties = (brandingConfig, element) => {
  Object.entries(getCustomCSSPropertiesFromConfig(brandingConfig)).forEach(customCSSProperty => {
    const [key, value] = customCSSProperty;
    element.style.setProperty(key, value);
  });
};
