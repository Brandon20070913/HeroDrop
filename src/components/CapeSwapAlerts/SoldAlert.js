import React from 'react';

import { isCollectionItem } from '../../util/capeswapCollection';
import { soldOrClosed } from '../../util/capeswapClosestMatches';
import { useMounted } from '../../util/capeswapSafety';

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
 * The server never knows whose listing this is, so it draws the line for the seller too. The
 * seller's browser keeps it until the page has loaded, then takes it away: taking it away in the
 * first draw would make that draw differ from the server's, and React would throw the server's
 * page away and draw it again (React error 418).
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing the listing, with its currentStock
 * @param {boolean} props.isOwnListing
 * @returns {JSX.Element|null}
 */
const SoldAlert = ({ listing, isOwnListing }) => {
  const mounted = useMounted();
  const listingId = listing?.id?.uuid;
  const isOwnAfterMount = mounted && isOwnListing;
  if (!listingId || isOwnAfterMount || !soldOrClosed(listing) || isCollectionItem(listing)) {
    return null;
  }
  return <TellMe kind="item" listingId={listingId} className={css.onListing} />;
};

export default SoldAlert;
