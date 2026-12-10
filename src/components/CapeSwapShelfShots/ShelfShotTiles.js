import React, { useState } from 'react';
import classNames from 'classnames';

import { useIntl } from '../../util/reactIntl';
import { NamedLink } from '../../components';

import css from './CapeSwapShelfShots.module.css';

const Tile = ({ shot, linkToShop }) => {
  const intl = useIntl();
  const [failed, setFailed] = useState(false);
  if (failed) {
    return null;
  }
  const alt = intl.formatMessage(
    { id: shot.by ? 'HeroDrop.shelfShots.photoAlt' : 'HeroDrop.shelfShots.photoAltNoName' },
    { name: shot.by, title: shot.title }
  );
  const body = (
    <>
      <span className={css.tilePhoto}>
        <img
          className={css.tileImage}
          src={shot.url}
          width="480"
          height="480"
          loading="lazy"
          alt={alt}
          onError={() => setFailed(true)}
        />
      </span>
      {shot.title ? <span className={css.tileTitle}>{shot.title}</span> : null}
      {shot.by ? (
        <span className={css.tileBy}>
          {intl.formatMessage({ id: 'HeroDrop.shelfShots.by' }, { name: shot.by })}
        </span>
      ) : null}
    </>
  );
  return (
    <li className={css.tile}>
      {linkToShop && shot.seller ? (
        <NamedLink name="ProfilePage" params={{ id: shot.seller }} className={css.tileLink}>
          {body}
        </NamedLink>
      ) : (
        <div className={css.tileBody}>{body}</div>
      )}
    </li>
  );
};

/**
 * CapeSwap Shelf shot reviews (22 features, 22): approved shelf photos as square tiles, each
 * with the item's title and the buyer's public name. A photo that can't be loaded is left out.
 *
 * @component
 * @param {Object} props
 * @param {Array<Object>} props.shots [{ url, by, title, listing, seller }]
 * @param {boolean?} props.linkToShop true makes each tile a link to the seller's shop
 * @param {string?} props.className
 * @param {string?} props.label a spoken name for the list
 * @returns {JSX.Element}
 */
const ShelfShotTiles = ({ shots, linkToShop = false, className, label }) => (
  <ul className={classNames(css.tiles, className)} aria-label={label}>
    {shots.map((shot, i) => (
      <Tile key={`${shot.url}-${i}`} shot={shot} linkToShop={linkToShop} />
    ))}
  </ul>
);

export default ShelfShotTiles;
