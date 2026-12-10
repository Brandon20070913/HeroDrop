import React from 'react';

import { FormattedMessage } from '../../util/reactIntl';
import { useFeature22 } from '../../util/capeswapFeatures22';
import { shotsOfSeller } from '../../util/capeswapShelfShots';

import ShelfShotTiles from './ShelfShotTiles';
import css from './CapeSwapShelfShots.module.css';

/**
 * CapeSwap Shelf shot reviews (22 features, 22): the approved shelf photos on a seller's shop,
 * above the reviews. Nothing shows while there are none.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.user the shop's seller
 * @returns {JSX.Element|null}
 */
const ShopShelfShots = ({ user }) => {
  const isOn = useFeature22('shelfShots');
  const shots = isOn ? shotsOfSeller(user) : [];
  if (shots.length === 0) {
    return null;
  }
  return (
    <section className={css.shop} aria-labelledby="capeswap-shop-shelf-shots">
      <h3 id="capeswap-shop-shelf-shots" className={css.shopTitle}>
        <FormattedMessage id="HeroDrop.shelfShots.shop.title" />
      </h3>
      <p className={css.shopText}>
        <FormattedMessage id="HeroDrop.shelfShots.shop.text" />
      </p>
      <ShelfShotTiles shots={shots} />
    </section>
  );
};

export default ShopShelfShots;
