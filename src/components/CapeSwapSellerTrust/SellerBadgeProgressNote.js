import React from 'react';
import classNames from 'classnames';

import { FormattedMessage } from '../../util/reactIntl';
import configCapeSwapTrust from '../../config/configCapeSwapTrust';
import {
  isBadgeGuideOn,
  isSellerBadgesOn,
  savedSellerTrustOf,
} from '../../util/capeswapSellerTrust';
import NamedLink from '../NamedLink/NamedLink';

import css from './SellerBadgeProgressNote.module.css';

/**
 * The numbers the note shows, from what the daily seller job saved (savedSellerTrustOf).
 *
 * @param {Object?} user the seller
 * @returns {{ counted: boolean, sales: number, need: number, earned: number, total: number }}
 */
export const badgeProgressOf = user => {
  const badges = configCapeSwapTrust.sellerBadges || {};
  const need = badges.minCompletedSales || 5;
  const total = (badges.order || []).length;
  const trust = savedSellerTrustOf(user);
  return {
    counted: !!trust,
    sales: trust ? trust.sales : 0,
    need,
    earned: trust ? trust.earnedCount : 0,
    total,
  };
};

/**
 * Seller badges (trust rebuild 3-3): a short progress note on the seller's own profile, for
 * example "3 of 5 completed sales for Truth Teller and Speedster." and "You have 1 of 6 seller
 * badges." Only the seller sees it: the profile page draws it for the owner only, after the
 * page has mounted (the server never knows who is looking). Rival Radar fixes, round 1.
 *
 * The numbers are the ones the daily seller job saved in the seller's metadata; until the job
 * has counted this seller, the note says sales are counted once a day.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.user the seller (the signed-in member, on their own profile)
 * @param {string?} props.className
 * @returns {JSX.Element|null}
 */
const SellerBadgeProgressNote = props => {
  const { user, className } = props;
  if (!isSellerBadgesOn() || !user?.id) {
    return null;
  }
  const { counted, sales, need, earned, total } = badgeProgressOf(user);
  return (
    <section
      className={classNames(css.root, className)}
      aria-labelledby="seller-badge-progress-title"
      data-testid="seller-badge-progress-note"
    >
      <h2 className={css.title} id="seller-badge-progress-title">
        <FormattedMessage id="HeroDrop.sellerBadges.private.title" />
      </h2>
      {!counted ? (
        <p className={css.line}>
          <FormattedMessage id="HeroDrop.sellerBadges.private.notCounted" values={{ need }} />
        </p>
      ) : (
        <>
          {sales < need ? (
            <p className={css.line}>
              <FormattedMessage
                id="HeroDrop.sellerBadges.private.sales"
                values={{ have: sales, need }}
              />
            </p>
          ) : null}
          <p className={css.line}>
            <FormattedMessage
              id="HeroDrop.sellerBadges.private.earned"
              values={{ earned, total }}
            />
          </p>
        </>
      )}
      <p className={css.small}>
        <FormattedMessage id="HeroDrop.sellerBadges.private.onlyYou" />
        {isBadgeGuideOn() ? (
          <>
            {' '}
            <NamedLink name="BadgeGuidePage" className={css.link}>
              <FormattedMessage id="HeroDrop.sellerBadges.private.link" />
            </NamedLink>
          </>
        ) : null}
      </p>
    </section>
  );
};

export default SellerBadgeProgressNote;
