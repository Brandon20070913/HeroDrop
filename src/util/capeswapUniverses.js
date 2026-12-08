import configHeroDrop from '../config/configHeroDrop';
import { constructQueryParamName } from './search';

/**
 * CapeSwap universes: the options of the "Universe" listing field in Console
 * (Build > Listings > Listing fields). The home page universe tiles and the shop bar's
 * menus both read them from here, so a universe added in one place shows in both.
 */

// The listing field in Console that the universes filter by
export const UNIVERSE_FIELD_KEY = 'universe';

// Tile colors by name (the owner's list of 2026-12-04). Any other name, ALL included, is "ink":
// the dark tile with yellow letters.
const TILE_COLOR_NAMES = {
  MARVEL: 'red',
  DC: 'blue',
  IMAGE: 'ink',
  'DARK HORSE': 'yellow',
  INDIE: 'purple',
  DISNEY: 'gray',
  PIXAR: 'purple',
  // red with yellow letters
  'HARRY POTTER': 'redYellow',
  'STAR WARS': 'blue',
};

/**
 * The color of a universe tile.
 *
 * @param {string?} colorKey the universe in capitals, for example "DARK HORSE"
 * @returns {string} red, redYellow, blue, purple, yellow, gray or ink
 */
export const universeColorName = colorKey => TILE_COLOR_NAMES[colorKey] || 'ink';

/**
 * The "Universe" field and the name of its search parameter, when the field can be searched.
 *
 * @param {Array<Object>} listingFields config.listing.listingFields
 * @returns {{ param: string, options: Array<Object> }|null} null when the field is missing or
 *   the owner has not made it searchable
 */
export const getUniverseField = listingFields => {
  const field = (listingFields || []).find(f => f?.key === UNIVERSE_FIELD_KEY);
  const canFilter = field?.schemaType === 'enum' && field?.filterConfig?.indexForSearch === true;
  if (!canFilter) {
    return null;
  }
  return {
    param: constructQueryParamName(field.key, field.scope || 'public'),
    options: field.enumOptions || [],
  };
};

/**
 * The universe tiles the site draws by itself: one for each universe named in
 * config/configHeroDrop.js that is a real option of the "Universe" listing field in Console.
 * The label is the option's label from Console, and the tile opens the browse page filtered
 * to that option.
 *
 * A universe that is not an option in Console is left out, since its tile would find nothing.
 * When the field is missing, or the owner has not made it a filter, there are no tiles at all.
 *
 * @param {Array<Object>} listingFields config.listing.listingFields
 * @param {Array<string>?} universeIds option IDs in tile order. Defaults to config/configHeroDrop.js
 * @returns {Array<{ key: string, label: string, colorKey: string, href: string }>} tiles in order
 */
export const getUniverseTiles = (listingFields, universeIds = configHeroDrop.universeTiles) => {
  const field = getUniverseField(listingFields);
  if (!field) {
    return [];
  }
  return (universeIds || [])
    .map(id => {
      const option = field.options.find(o => o?.option === id);
      return option?.label
        ? {
            key: id,
            label: option.label,
            // "dark-horse" -> "DARK HORSE": the color goes by the ID, whatever the label says
            colorKey: id.replace(/-/g, ' ').toUpperCase(),
            href: `/s?${field.param}=${encodeURIComponent(id)}`,
          }
        : null;
    })
    .filter(tile => !!tile);
};
