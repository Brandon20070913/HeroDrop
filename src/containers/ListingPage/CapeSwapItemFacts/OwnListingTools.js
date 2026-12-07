import React from 'react';
import { useDispatch } from 'react-redux';

import { useAiFeatures } from '../../../util/capeswapAi';
import { LISTING_STATE_PUBLISHED } from '../../../util/types';
import PhotoProof from '../../../components/CapeSwapPhotoProof/PhotoProof';
import { showListing } from '../ListingPage.duck';

import css from './ItemFacts.module.css';

/**
 * CapeSwap tools a seller sees on their own live listing: Add photo proof.
 * Shown only to the seller, only on a published listing with photos, and only while the
 * feature is on.
 *
 * @param {Object} props
 * @param {Object} props.listing the seller's own listing
 * @param {Object} props.config the app config
 */
const OwnListingTools = ({ listing, config }) => {
  const aiFeatures = useAiFeatures();
  const dispatch = useDispatch();
  const isLive = listing?.attributes?.state === LISTING_STATE_PUBLISHED;
  const hasPhotos = (listing?.images || []).length > 0;
  if (!aiFeatures.photoProof || !isLive || !hasPhotos) {
    return null;
  }
  return (
    <div className={css.ownTools}>
      <PhotoProof
        listing={listing}
        onDone={() => dispatch(showListing(listing.id, config, true))}
      />
    </div>
  );
};

export default OwnListingTools;
