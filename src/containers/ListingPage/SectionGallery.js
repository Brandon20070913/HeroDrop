import React from 'react';
import ListingImageGallery from './ListingImageGallery/ListingImageGallery';
import { savedAltTexts } from '../../util/capeswapAltTextCore';
import { useIntl } from '../../util/reactIntl';
import { useFirsts } from '../../util/capeswapFirsts';
import { imageLabelsOf, LIGHTS_TESTED, STICKER_SHOWN } from '../../util/capeswapFirstsFields';
import { photoRequestAngleOf } from '../../util/capeswapProofCore';
// CapeSwap trust rebuild (1-4): the required photo slots
import trust from '../../config/configCapeSwapTrust';
import { listingPhotoSlots } from '../../util/capeswapPhotoSlots';
import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage } from '../../util/reactIntl';

// CapeSwap 20 Firsts: the photo labels that show words on the photo: their words, and when
// they show
const SHOWN_LABELS = {
  [LIGHTS_TESTED]: {
    words: 'HeroDrop.firsts.care.label.lightsTested',
    shows: (firsts, publicData) => !!firsts.careBadges && publicData?.lightsUp === true,
  },
  [STICKER_SHOWN]: {
    words: 'HeroDrop.firsts.sticker.photoLabel',
    shows: (firsts, publicData) => !!firsts.stickerCheck && publicData?.noSticker !== true,
  },
};

import css from './ListingPage.module.css';

const IconCheck = () => (
  <svg
    className={css.photoSlotsCheck}
    width="18"
    height="18"
    viewBox="0 0 16 16"
    fill="none"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <polyline points="3,8.5 6.5,12 13,4.5" />
  </svg>
);

// The name Console gives a top category, for "All 5 required photos for Comics"
const categoryNameOf = (config, categoryId) =>
  (config?.categoryConfiguration?.categories || []).find(c => c?.id === categoryId)?.name || null;

/**
 * CapeSwap trust rebuild (1-4): the photos' slots on the listing page, while the switch is on.
 * { labels: { <image ID>: name }, complete, count, skipped, categoryName }
 */
const photoSlotLabelsOf = (listing, intl, config) => {
  if (trust.switches?.photoLabels !== true) {
    return null;
  }
  const slots = listingPhotoSlots(listing);
  const labels = Object.keys(slots.labels).reduce(
    (named, imageId) => ({
      ...named,
      [imageId]: intl.formatMessage({ id: `HeroDrop.photoSlots.${slots.labels[imageId]}.name` }),
    }),
    {}
  );
  return Object.keys(labels).length > 0
    ? {
        ...slots,
        labels,
        categoryName: categoryNameOf(config, listing.attributes?.publicData?.categoryLevel1),
      }
    : null;
};

const SectionGallery = props => {
  // HeroDrop: rootClassName lets the item page place the gallery in its own photo column
  const { listing, variantPrefix, aspectWidth, aspectHeight, rootClassName } = props;
  const images = listing.images;
  const imageVariants = ['scaled-small', 'scaled-medium', 'scaled-large', 'scaled-xlarge'];
  // Thumb strip is currently <= 88px (css pixels).
  const thumbnailVariants = [variantPrefix];
  const intl = useIntl();
  const firsts = useFirsts();
  const config = useConfiguration();
  const publicData = listing.attributes?.publicData;
  const photoSlots = photoSlotLabelsOf(listing, intl, config);
  const imageLabels = Object.entries(imageLabelsOf(publicData)).reduce(
    (shown, [imageId, label]) => {
      // Photo Request (2): "Added on request: Feet or base"
      const requestAngle = photoRequestAngleOf(label);
      if (requestAngle) {
        return firsts.photoRequest
          ? {
              ...shown,
              [imageId]: intl.formatMessage(
                { id: 'HeroDrop.firsts.photoRequest.photoLabel' },
                {
                  angle: intl.formatMessage({
                    id: `HeroDrop.firsts.photoRequest.angle.${requestAngle}`,
                  }),
                }
              ),
            }
          : shown;
      }
      const rule = SHOWN_LABELS[label];
      return rule && rule.shows(firsts, publicData)
        ? { ...shown, [imageId]: intl.formatMessage({ id: rule.words }) }
        : shown;
    },
    {}
  );
  return (
    <section className={rootClassName || css.productGallery} data-testid="carousel">
      <ListingImageGallery
        images={images}
        imageVariants={imageVariants}
        thumbnailVariants={thumbnailVariants}
        aspectWidth={aspectWidth}
        aspectHeight={aspectHeight}
        altTexts={savedAltTexts(listing.attributes?.publicData)}
        imageLabels={imageLabels}
        slotLabels={photoSlots?.labels}
      />
      {/* CapeSwap trust rebuild (1-4): every required photo is there */}
      {photoSlots?.complete && photoSlots.categoryName ? (
        <div className={css.photoSlotsLine}>
          <p className={css.photoSlotsAll}>
            <IconCheck />
            <FormattedMessage
              id="HeroDrop.photoSlots.allThere"
              values={{ count: photoSlots.count, category: photoSlots.categoryName }}
            />
          </p>
          {photoSlots.skipped.map(slotId => (
            <p key={slotId} className={css.photoSlotsSkipped}>
              <FormattedMessage id={`HeroDrop.photoSlots.${slotId}.notShown`} />
            </p>
          ))}
        </div>
      ) : null}
    </section>
  );
};

export default SectionGallery;
