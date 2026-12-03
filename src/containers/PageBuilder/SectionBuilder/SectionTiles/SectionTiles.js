import React from 'react';
import classNames from 'classnames';

import { pickFieldOptions } from '../../PageBuilder.helpers';
import { validProps } from '../../Field';
import { Link } from '../../Primitives/Link';

import SectionContainer from '../SectionContainer';
import SectionHeader from '../SectionHeader';

import css from './SectionTiles.module.css';

// Tile colors by label (DESIGN.md section 5). Any other label gets the ink tile with yellow text.
const TILE_COLORS = {
  MARVEL: css.red,
  DC: css.blue,
  IMAGE: css.ink,
  'DARK HORSE': css.yellow,
  INDIE: css.purple,
  DISNEY: css.gray,
  PIXAR: css.purple,
  'HARRY POTTER': css.red,
  'STAR WARS': css.blue,
};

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
 * HeroDrop: the colored tile row. The section whose ID in Console is "tiles" shows each of its
 * blocks as one tile: the block title in capitals is the label, and the address of the block's
 * button is where the tile goes. The section's title and description, if it has them,
 * show as the heading row above the tiles.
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

  const fieldOptions = pickFieldOptions(options);
  const tiles = getTiles(blocks, fieldOptions);

  // The row's name for screen readers: the section title, or the section's name in Console
  const titleText = validProps(title, fieldOptions)?.children;
  const navLabel = typeof titleText === 'string' && titleText ? titleText : sectionName;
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
            const colorClass = TILE_COLORS[label] || css.ink;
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
