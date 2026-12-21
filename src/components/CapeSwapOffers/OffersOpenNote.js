import React from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { canTakeOffers, useOffersOn } from '../../util/capeswapOffers';
import { formatBuyingOpens, useBuyingClosed, useBuyingOpens } from '../../util/capeswapLaunchMode';
import configCapeSwapLaunchMode from '../../config/configCapeSwapLaunchMode';

import css from './CapeSwapOffers.module.css';

/**
 * Hook: should the item page say "Offers open January 20"?
 *
 * Yes while buying is closed (LAUNCH_MODE=sellers_only), on a listing that would take offers
 * (published, one item, a US price, the seller left "Allow offers" on) with a unit in stock,
 * and not on the seller's own listing. While offers are on, the usual "Offers welcome" label
 * shows instead (OffersNote).
 *
 * @param {Object?} listing the listing, loaded with its stock
 * @param {boolean} isOwn the viewer is the seller (known only after the page mounts)
 * @returns {boolean}
 */
export const useShowOffersOpen = (listing, isOwn) => {
  const offersOn = useOffersOn();
  const buyingClosed = useBuyingClosed();
  if (offersOn || !buyingClosed || isOwn || !listing?.id) {
    return false;
  }
  const hasStock = (listing.currentStock?.attributes?.quantity || 0) > 0;
  return hasStock && canTakeOffers(listing);
};

/**
 * CapeSwap launch switch (LAUNCH_MODE) and offers: "Offers open January 20" on the item page
 * while buying is closed, so the missing "Make offer" button doesn't look broken (Rival Radar
 * fixes, round 1). The day is LAUNCH_BUYING_OPENS, or the default in
 * configCapeSwapLaunchMode.js. It goes away by itself once LAUNCH_MODE is "open".
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.listing the listing, loaded with its stock
 * @param {boolean} props.isOwn the viewer is the seller
 * @param {string?} props.className
 * @returns {JSX.Element|null}
 */
const OffersOpenNote = props => {
  const { listing, isOwn = false, className } = props;
  const intl = useIntl();
  const buyingOpens = useBuyingOpens();
  const show = useShowOffersOpen(listing, isOwn);
  if (!show) {
    return null;
  }
  const date =
    formatBuyingOpens(intl, buyingOpens || configCapeSwapLaunchMode.defaultBuyingOpens) || '';
  return (
    <p className={classNames(css.chip, className)} data-testid="capeswap-offers-open-note">
      <FormattedMessage id="HeroDrop.offers.openOn" values={{ date }} />
    </p>
  );
};

export default OffersOpenNote;
