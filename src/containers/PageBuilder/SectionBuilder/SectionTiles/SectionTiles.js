import React from 'react';
import classNames from 'classnames';

import configHeroDrop from '../../../../config/configHeroDrop';
import { useConfiguration } from '../../../../context/configurationContext';
import { useIntl } from '../../../../util/reactIntl';
import { constructQueryParamName } from '../../../../util/search';

import { pickFieldOptions } from '../../PageBuilder.helpers';
import { validProps } from '../../Field';
import { Link } from '../../Primitives/Link';

import SectionContainer from '../SectionContainer';
import SectionHeader from '../SectionHeader';

import css from './SectionTiles.module.css';

// Tile colors by name (the owner's list of 2026-12-04). Any other name, ALL included, gets the
// ink tile with yellow text.
const TILE_COLORS = {
  MARVEL: css.red,
  DC: css.blue,
  IMAGE: css.ink,
  'DARK HORSE': css.yellow,
  INDIE: css.purple,
  DISNEY: css.gray,
  PIXAR: css.purple,
  // red with yellow letters
  'HARRY POTTER': css.redYellow,
  'STAR WARS': css.blue,
};

// The listing field in Console that the universe tiles filter by
const UNIVERSE_FIELD_KEY = 'universe';

// Longer labels get smaller letters, so they fit the tile
const getSizeClass = label =>
  label.length <= 8 ? null : label.length <= 10 ? css.medium : css.small;

/**
 * The tiles a section can show: one for each block that has a title and a button with an address.
 * A block without a title or without an address is left out, since its tile would lead nowhere.
 *
 * @param {Array<Object>} blocks the section's blocks from Console
 * @param {Object} fieldOptions field options (e.g. custom fieldComponents)
 * @returns {Array<{ key: string, label: string, href: string }>} tiles in block order
 */
export const getTiles = (blocks = [], fieldOptions) =>
  (blocks || [])
    .map((block, index) => {
      const title = validProps(block.title, fieldOptions)?.children;
      const label = typeof title === 'string' ? title.trim() : '';
      const href = validProps(block.callToAction, fieldOptions)?.href;
      return label && href ? { key: `${block.blockId || 'tile'}_${index}`, label, href } : null;
    })
    .filter(tile => !!tile);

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
  const field = (listingFields || []).find(f => f?.key === UNIVERSE_FIELD_KEY);
  const canFilter = field?.schemaType === 'enum' && field?.filterConfig?.indexForSearch === true;
  if (!canFilter) {
    return [];
  }
  const param = constructQueryParamName(field.key, field.scope || 'public');
  const options = field.enumOptions || [];
  return (universeIds || [])
    .map(id => {
      const option = options.find(o => o?.option === id);
      return option?.label
        ? {
            key: id,
            label: option.label,
            // "dark-horse" -> "DARK HORSE": the color goes by the ID, whatever the label says
            colorKey: id.replace(/-/g, ' ').toUpperCase(),
            href: `/s?${param}=${encodeURIComponent(id)}`,
          }
        : null;
    })
    .filter(tile => !!tile);
};

/**
 * HeroDrop: the colored tile row of the home page.
 *
 * Without anything set up in Console, the home page adds this row by itself (LandingPage.js)
 * and it shows the universe tiles: MARVEL, DC and so on, then ALL. See getUniverseTiles().
 *
 * A section whose ID in Console is "tiles" takes over: it shows each of its blocks as one tile.
 * The block title in capitals is the label, and the address of the block's button is where the
 * tile goes. That section's title and description, if it has them, show as the heading row above
 * the tiles.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to components own css.root
 * @param {string?} props.rootClassName overwrite components own css.root
 * @param {Object} props.defaultClasses
 * @param {string} props.sectionId id of the section
 * @param {string?} props.sectionName the section's name in Console
 * @param {Object?} props.title
 * @param {Object?} props.description
 * @param {Object?} props.callToAction
 * @param {Object?} props.appearance
 * @param {Array<Object>?} props.blocks array of block configs
 * @param {Object} props.options extra options for the section component (e.g. custom fieldComponents)
 * @returns {JSX.Element} the tile row
 */
const SectionTiles = props => {
  const {
    sectionId,
    sectionName,
    className,
    rootClassName,
    defaultClasses,
    title,
    description,
    callToAction,
    appearance,
    blocks = [],
    isInsideContainer = false,
    options,
  } = props;

  const intl = useIntl();
  const config = useConfiguration();
  const fieldOptions = pickFieldOptions(options);

  // Tiles from the section's blocks in Console when it has any, else the universe tiles
  const consoleTiles = getTiles(blocks, fieldOptions);
  const universeTiles =
    consoleTiles.length > 0 ? [] : getUniverseTiles(config?.listing?.listingFields);
  const allTile = {
    key: 'all',
    label: intl.formatMessage({ id: 'HeroDrop.tiles.all' }),
    colorKey: 'ALL',
    href: '/s',
  };
  const tiles =
    consoleTiles.length > 0
      ? consoleTiles
      : universeTiles.length > 0
      ? [...universeTiles, allTile]
      : [];

  if (tiles.length === 0) {
    return null;
  }

  // The row's name for screen readers: the section title, else "Shop by universe" for the
  // universe tiles, else the section's name in Console
  const titleText = validProps(title, fieldOptions)?.children;
  const navLabel =
    typeof titleText === 'string' && titleText
      ? titleText
      : universeTiles.length > 0
      ? intl.formatMessage({ id: 'HeroDrop.tiles.label' })
      : sectionName;
  const navLabelMaybe = navLabel ? { 'aria-label': navLabel } : {};

  return (
    <SectionContainer
      id={sectionId}
      className={className}
      rootClassName={rootClassName}
      contentClassName={css.content}
      appearance={appearance}
      options={fieldOptions}
      isInsideContainer={isInsideContainer}
    >
      <SectionHeader
        className={css.header}
        defaultClasses={defaultClasses}
        title={title}
        description={description}
        callToAction={callToAction}
        options={fieldOptions}
      />
      <nav {...navLabelMaybe}>
        <ul className={css.tiles}>
          {tiles.map(tile => {
            const label = tile.label.toUpperCase();
            const colorClass = TILE_COLORS[tile.colorKey || label] || css.ink;
            return (
              <li key={tile.key} className={css.tileItem}>
                <Link
                  rootClassName={classNames(css.tile, colorClass, getSizeClass(label))}
                  href={tile.href}
                >
                  {tile.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </SectionContainer>
  );
};

export default SectionTiles;
