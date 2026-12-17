import React from 'react';

import { isCollectionItem } from '../../util/capeswapCollection';
import { soldOrClosed } from '../../util/capeswapClosestMatches';

import TellMe from './TellMe';
import css from './CapeSwapAlerts.module.css';

/**
 * CapeSwap alerts (Build 7, switch ALERTS): "Tell me when another one is listed" in the buy
 * column of a sold or closed listing. Not on the seller's own listing, and not on a collection
 * item (those are never for sale).
 *
 * The server reads the listing itself to know what "another one" is: the same item when the
 * seller's answers say which item it is, otherwise the same words in the same category.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing the listing, with its currentStock
 * @param {boolean} props.isOwnListing
 * @returns {JSX.Element|null}
 */
const SoldAlert = ({ listing, isOwnListing }) => {
  const listingId = listing?.id?.uuid;
  if (!listingId || isOwnListing || !soldOrClosed(listing) || isCollectionItem(listing)) {
    return null;
  }
  return <TellMe kind="item" listingId={listingId} className={css.onListing} />;
};

export default SoldAlert;
