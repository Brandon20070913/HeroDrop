import React from 'react';
import ListingImageGallery from './ListingImageGallery/ListingImageGallery';
import { savedAltTexts } from '../../util/capeswapAltTextCore';
import { useIntl } from '../../util/reactIntl';
import { useFirsts } from '../../util/capeswapFirsts';
import { imageLabelsOf, LIGHTS_TESTED, STICKER_SHOWN } from '../../util/capeswapFirstsFields';
import { photoRequestAngleOf } from '../../util/capeswapProofCore';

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

const SectionGallery = props => {
  // HeroDrop: rootClassName lets the item page place the gallery in its own photo column
  const { listing, variantPrefix, aspectWidth, aspectHeight, rootClassName } = props;
  const images = listing.images;
  const imageVariants = ['scaled-small', 'scaled-medium', 'scaled-large', 'scaled-xlarge'];
  // Thumb strip is currently <= 88px (css pixels).
  const thumbnailVariants = [variantPrefix];
  const intl = useIntl();
  const firsts = useFirsts();
  const publicData = listing.attributes?.publicData;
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
      />
    </section>
  );
};

export default SectionGallery;
