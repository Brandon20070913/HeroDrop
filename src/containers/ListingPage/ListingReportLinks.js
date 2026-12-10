import React from 'react';

import { LISTING_STATE_PUBLISHED } from '../../util/types';
import { useFeature22 } from '../../util/capeswapFeatures22';
import ReportBlock from '../../components/CapeSwapSafety/ReportBlock';

import ReportListing from './ReportListing';
import css from './ListingPage.module.css';

/**
 * The links at the end of an item page. With Block and report (22 features, 5) switched on:
 * "Report this listing" with its five reasons, and "Block" for the seller. With it off: the
 * earlier "Report this listing" (fix #42), unchanged.
 *
 * @component
 * @param {Object} props the same props as ReportListing
 * @returns {JSX.Element|null}
 */
const ListingReportLinks = props => {
  const { listing, isOwnListing } = props;
  const isOn = useFeature22('blockReport');
  if (!isOn) {
    return <ReportListing {...props} />;
  }
  const listingId = listing?.id?.uuid;
  if (!listingId || isOwnListing || listing?.attributes?.state !== LISTING_STATE_PUBLISHED) {
    return null;
  }
  const author = listing.author;
  return (
    <ReportBlock
      className={css.reportListing}
      type="listing"
      targetId={listingId}
      userId={author?.id?.uuid}
      userName={author?.attributes?.profile?.displayName}
    />
  );
};

export default ListingReportLinks;
