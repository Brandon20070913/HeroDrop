import React, { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';

import { FormattedMessage } from '../../../util/reactIntl';
import { useAiFeatures } from '../../../util/capeswapAi';
import { postJson } from '../../../util/capeswapOneTap';
import { isUnderReview } from '../../../util/capeswapReview';
import { LISTING_STATE_PUBLISHED, LISTING_STATE_CLOSED } from '../../../util/types';
import { NamedLink } from '../../../components';
import PhotoProof from '../../../components/CapeSwapPhotoProof/PhotoProof';
import { StatusLine } from '../../../components/CapeSwapOneTap/CapeSwapOneTap';
import SellAnotherButton from '../../../components/CapeSwapSellAnother/SellAnotherButton';
import { canSellAnother } from '../../../util/capeswapSellAnother';
import { showListing } from '../ListingPage.duck';

import css from './ItemFacts.module.css';

/**
 * CapeSwap tools a seller sees on their own listing:
 *   - "We're checking your listing" while the CapeSwap team looks at it (Knockoff word check).
 *     Opening the page also runs the listing checks once, right after the seller published.
 *   - Add photo proof, on a published listing with photos.
 *   - Sell another one: copy this listing into a new draft (live or sold listings).
 * Nothing shows to anyone else.
 *
 * @param {Object} props
 * @param {Object} props.listing the seller's own listing
 * @param {Object} props.config the app config
 */
const OwnListingTools = ({ listing, config }) => {
  const aiFeatures = useAiFeatures();
  const dispatch = useDispatch();
  const listingId = listing?.id?.uuid;
  const state = listing?.attributes?.state;
  const [checkedReview, setCheckedReview] = useState(null);

  const shouldCheck =
    aiFeatures.knockoffCheck && [LISTING_STATE_PUBLISHED, LISTING_STATE_CLOSED].includes(state);
  useEffect(() => {
    if (!shouldCheck || !listingId) {
      return undefined;
    }
    let active = true;
    postJson('/api/ai/check-listing', { listingId }).then(data => {
      if (!active || !data || !data.ok) {
        return;
      }
      setCheckedReview(data.underReview);
      const nowClosed = state === LISTING_STATE_CLOSED;
      if (data.closed !== nowClosed) {
        dispatch(showListing(listing.id, config, true));
      }
    });
    return () => {
      active = false;
    };
    // Once for each listing the page shows
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldCheck, listingId]);

  const underReview =
    checkedReview != null ? checkedReview : isUnderReview(listing?.attributes?.metadata);
  const isLive = state === LISTING_STATE_PUBLISHED;
  const hasPhotos = (listing?.images || []).length > 0;
  const showProof = aiFeatures.photoProof && isLive && hasPhotos && !underReview;

  const showSellAnother = aiFeatures.sellAnother && canSellAnother(listing);

  if (!underReview && !showProof && !showSellAnother) {
    return null;
  }
  return (
    <div className={css.ownTools}>
      {underReview ? (
        <div className={css.reviewNote} role="status">
          <StatusLine>
            <FormattedMessage id="HeroDrop.review.seller.checking" />{' '}
            <NamedLink name="TermsOfServicePage" className={css.reviewLink}>
              <FormattedMessage id="HeroDrop.review.seller.rulesLink" />
            </NamedLink>
          </StatusLine>
        </div>
      ) : null}
      {showProof ? (
        <PhotoProof
          listing={listing}
          onDone={() => dispatch(showListing(listing.id, config, true))}
        />
      ) : null}
      {showSellAnother ? (
        <div className={css.sellAnother}>
          <SellAnotherButton listing={listing} pill />
        </div>
      ) : null}
    </div>
  );
};

export default OwnListingTools;
