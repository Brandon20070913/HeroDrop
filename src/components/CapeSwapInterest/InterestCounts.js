import React, { useEffect, useState } from 'react';
import classNames from 'classnames';

import { FormattedMessage } from '../../util/reactIntl';
import { INTEREST_CHANGED_EVENT, fetchInterest } from '../../util/capeswapInterest';
import { canBeAddedToCart } from '../../util/heroDropCart';
import { LISTING_STATE_PUBLISHED } from '../../util/types';

import css from './InterestCounts.module.css';

const NONE = { hearts: 0, carts: 0 };

/**
 * CapeSwap (Rival Radar, finding 17): "3 hearts" and "2 people have this in their cart", under
 * the price on the item page. Real totals from the server, each shown only when above 0. The
 * seller's own heart or cart isn't in them, and nothing says who the others are.
 *
 * The cart line is only there while the item can still be bought. The totals are asked for once
 * the page is in the browser, and again after the visitor's own heart or cart is saved.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className more style rules
 * @param {Object} props.listing the listing, loaded with its stock
 * @returns {JSX.Element|null}
 */
const InterestCounts = ({ className, listing }) => {
  const listingId = listing?.id?.uuid;
  const isOpen = !!listingId && listing.attributes?.state === LISTING_STATE_PUBLISHED;
  const [found, setFound] = useState({ listingId: null, ...NONE });

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }
    let active = true;
    // Only the newest answer counts, if two come in the wrong order
    let round = 0;
    const load = () => {
      round += 1;
      const mine = round;
      fetchInterest(listingId).then(totals => {
        if (active && mine === round) {
          setFound({ listingId, ...totals });
        }
      });
    };
    load();
    window.addEventListener(INTEREST_CHANGED_EVENT, load);
    return () => {
      active = false;
      window.removeEventListener(INTEREST_CHANGED_EVENT, load);
    };
  }, [isOpen, listingId]);

  const totals = isOpen && found.listingId === listingId ? found : NONE;
  const hearts = totals.hearts;
  const carts = canBeAddedToCart(listing) ? totals.carts : 0;
  if (!hearts && !carts) {
    return null;
  }

  return (
    <ul className={classNames(css.root, className)} data-testid="interest-counts">
      {hearts ? (
        <li className={css.item}>
          <svg className={css.icon} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M12 20.5S3.5 15.6 3.5 9.4A4.7 4.7 0 0 1 12 6.7a4.7 4.7 0 0 1 8.5 2.7c0 6.2-8.5 11.1-8.5 11.1z" />
          </svg>
          <FormattedMessage id="HeroDrop.interest.hearts" values={{ count: hearts }} />
        </li>
      ) : null}
      {carts ? (
        <li className={css.item}>
          <svg className={css.icon} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M3 4h2.2l2.3 10.4h10L20 7H6.2" />
            <circle cx="9" cy="19" r="1.3" />
            <circle cx="16.5" cy="19" r="1.3" />
          </svg>
          <FormattedMessage id="HeroDrop.interest.carts" values={{ count: carts }} />
        </li>
      ) : null}
    </ul>
  );
};

export default InterestCounts;
