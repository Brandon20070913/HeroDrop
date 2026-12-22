import React, { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { useAiFeatures } from '../../../util/capeswapAi';
import { postJson } from '../../../util/capeswapOneTap';
import { isUnderReview } from '../../../util/capeswapReview';
import { useFeature22 } from '../../../util/capeswapFeatures22';
import configFeatures22 from '../../../config/configFeatures22';
import { plainMoney } from '../../../util/capeswapSafety';
import { useProtection } from '../../../util/capeswapProtection';
import { protectionHoldOf } from '../../../util/capeswapProtectionCore';
import { LISTING_PAGE_PARAM_TYPE_EDIT, createSlug } from '../../../util/urlHelpers';
import { types as sdkTypes } from '../../../util/sdkLoader';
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
 *   - 22 features: why a new seller limit closed this listing, and that a price far below
 *     retail is being checked.
 * Nothing shows to anyone else.
 *
 * @param {Object} props
 * @param {Object} props.listing the seller's own listing
 * @param {Object} props.config the app config
 */
const OwnListingTools = ({ listing, config }) => {
  const aiFeatures = useAiFeatures();
  const dispatch = useDispatch();
  const intl = useIntl();
  // CapeSwap 22 features: New seller limits (3), Too-good-to-be-true check (4), review gate
  const sellerLimitsOn = useFeature22('sellerLimits');
  const priceCheckOn = useFeature22('priceCheck');
  const reviewGateOn = useFeature22('reviewGate');
  // CapeSwap protection suite: what a listing needs before it can be live
  const { on: protectionOn } = useProtection();
  const protectionRulesOn =
    protectionOn.proofCode ||
    protectionOn.editionLock ||
    protectionOn.flatLay ||
    protectionOn.certPhoto ||
    protectionOn.banGraph;
  const safetyRulesOn = sellerLimitsOn || priceCheckOn || reviewGateOn || protectionRulesOn;
  const listingId = listing?.id?.uuid;
  const state = listing?.attributes?.state;
  const [checkedReview, setCheckedReview] = useState(null);
  const [checkedLimit, setCheckedLimit] = useState(null);
  const [checkedNeeds, setCheckedNeeds] = useState(null);

  const shouldCheck =
    (aiFeatures.knockoffCheck || safetyRulesOn) &&
    [LISTING_STATE_PUBLISHED, LISTING_STATE_CLOSED, 'pendingApproval'].includes(state);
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
      setCheckedLimit(data.sellerLimit || false);
      setCheckedNeeds(Array.isArray(data.protectionNeeds) ? data.protectionNeeds : null);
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

  // New seller limits (3): the server's note on the listing says which limit holds it back
  const metadata = listing?.attributes?.metadata || {};
  const savedLimit = metadata.capeswapSellerLimit?.reason;
  const limitReason = sellerLimitsOn
    ? checkedLimit != null
      ? checkedLimit || null
      : ['price', 'count'].includes(savedLimit)
      ? savedLimit
      : null
    : null;
  // Too-good-to-be-true check (4): the review is about the price
  const lowPriceReview =
    priceCheckOn &&
    underReview &&
    (metadata.capeswapReview?.flags || []).some(f => f?.kind === 'low-price');
  const currency = listing?.attributes?.price?.currency || 'USD';
  const limitValues = {
    maxPrice: plainMoney(
      intl,
      new sdkTypes.Money(configFeatures22.newSellerMaxPriceCents, currency)
    ),
    maxListings: configFeatures22.newSellerMaxListings,
    salesNeeded: configFeatures22.newSellerSales,
  };

  // The protection suite: what still holds this listing back
  const needs = protectionRulesOn ? checkedNeeds || protectionHoldOf(metadata)?.needs || [] : [];
  const onlyWaiting = needs.length > 0 && needs.every(need => need === 'proof-waiting');

  if (!underReview && !showProof && !showSellAnother && !limitReason && needs.length === 0) {
    return null;
  }
  return (
    <div className={css.ownTools}>
      {limitReason ? (
        <div className={css.reviewNote} role="status">
          <StatusLine>
            <FormattedMessage
              id={`HeroDrop.safety.limits.closed.${limitReason}`}
              values={limitValues}
            />
          </StatusLine>
        </div>
      ) : null}
      {needs.length > 0 ? (
        <div className={css.reviewNote} role="status">
          <StatusLine>
            <FormattedMessage
              id={
                onlyWaiting ? 'HeroDrop.protection.hold.waiting' : 'HeroDrop.protection.hold.title'
              }
            />
          </StatusLine>
          {onlyWaiting ? null : (
            <>
              <ul className={css.needsList}>
                {needs.map(need => (
                  <li key={need}>
                    <FormattedMessage id={`HeroDrop.protection.need.${need}`} />
                  </li>
                ))}
              </ul>
              <NamedLink
                name="EditListingPage"
                params={{
                  id: listingId,
                  slug: createSlug(listing?.attributes?.title || ''),
                  type: LISTING_PAGE_PARAM_TYPE_EDIT,
                  tab: 'protection',
                }}
                className={css.reviewLink}
              >
                <FormattedMessage id="HeroDrop.protection.hold.fix" />
              </NamedLink>
            </>
          )}
        </div>
      ) : null}
      {lowPriceReview ? (
        <div className={css.reviewNote} role="status">
          <StatusLine>
            <FormattedMessage id="HeroDrop.safety.lowPrice.checking" />
          </StatusLine>
        </div>
      ) : underReview ? (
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
