import React from 'react';
import ListingImageGallery from './ListingImageGallery/ListingImageGallery';
import { savedAltTexts } from '../../util/capeswapAltTextCore';
import { useIntl } from '../../util/reactIntl';
import { useFirst } from '../../util/capeswapFirsts';
import { imageLabelsOf, LIGHTS_TESTED } from '../../util/capeswapFirstsFields';

// CapeSwap 20 Firsts: the photo labels that show words on the photo, with their words
const SHOWN_LABELS = { [LIGHTS_TESTED]: 'HeroDrop.firsts.care.label.lightsTested' };

import css from './ListingPage.module.css';

const SectionGallery = props => {
  // HeroDrop: rootClassName lets the item page place the gallery in its own photo column
  const { listing, variantPrefix, aspectWidth, aspectHeight, rootClassName } = props;
  const images = listing.images;
  const imageVariants = ['scaled-small', 'scaled-medium', 'scaled-large', 'scaled-xlarge'];
  // Thumb strip is currently <= 88px (css pixels).
  const thumbnailVariants = [variantPrefix];
  const intl = useIntl();
  const careBadgesOn = useFirst('careBadges');
  const publicData = listing.attributes?.publicData;
  const imageLabels = careBadgesOn
    ? Object.entries(imageLabelsOf(publicData)).reduce((shown, [imageId, label]) => {
        const lightsOk = label !== LIGHTS_TESTED || publicData?.lightsUp === true;
        return SHOWN_LABELS[label] && lightsOk
          ? { ...shown, [imageId]: intl.formatMessage({ id: SHOWN_LABELS[label] }) }
          : shown;
      }, {})
    : {};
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
