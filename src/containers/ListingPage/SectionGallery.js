import React from 'react';
import ListingImageGallery from './ListingImageGallery/ListingImageGallery';
import { savedAltTexts } from '../../util/capeswapAltTextCore';

import css from './ListingPage.module.css';

const SectionGallery = props => {
  // HeroDrop: rootClassName lets the item page place the gallery in its own photo column
  const { listing, variantPrefix, aspectWidth, aspectHeight, rootClassName } = props;
  const images = listing.images;
  const imageVariants = ['scaled-small', 'scaled-medium', 'scaled-large', 'scaled-xlarge'];
  // Thumb strip is currently <= 88px (css pixels).
  const thumbnailVariants = [variantPrefix];
  return (
    <section className={rootClassName || css.productGallery} data-testid="carousel">
      <ListingImageGallery
        images={images}
        imageVariants={imageVariants}
        thumbnailVariants={thumbnailVariants}
        aspectWidth={aspectWidth}
        aspectHeight={aspectHeight}
        altTexts={savedAltTexts(listing.attributes?.publicData)}
      />
    </section>
  );
};

export default SectionGallery;
