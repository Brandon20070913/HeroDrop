import React from 'react';
import classNames from 'classnames';

import { useConfiguration } from '../../../../context/configurationContext';
import { useIntl } from '../../../../util/reactIntl';
import { getUniverseTiles } from '../../../../util/capeswapUniverses';

import { pickFieldOptions } from '../../PageBuilder.helpers';
import { validProps } from '../../Field';
import { Link } from '../../Primitives/Link';

import SectionContainer from '../SectionContainer';
import SectionHeader from '../SectionHeader';

import css from './SectionTiles.module.css';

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

// The universe tiles live in util/capeswapUniverses.js, so the shop bar's menus can use them too
export { getUniverseTiles };

/**
 * CapeSwap: the universe tile row of the home page. Every tile has the same CapeSwap look:
 * white, an ink border and the name in plain text (fix #4: no studio colors or lettering).
 *
 * Without anything set up in Console, the home page adds this row by itself (LandingPage.js)
 * and it shows the universe tiles: Marvel, DC and so on, then All. See getUniverseTiles().
 *
 * A section whose ID in Console is "tiles" takes over: it shows each of its blocks as one tile.
 * The block title is the label, and the address of the block's button is where the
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
          {tiles.map(tile => (
            <li key={tile.key} className={css.tileItem}>
              <Link
                rootClassName={classNames(css.tile, { [css.tileAll]: tile.key === 'all' })}
                href={tile.href}
              >
                {tile.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </SectionContainer>
  );
};

export default SectionTiles;
