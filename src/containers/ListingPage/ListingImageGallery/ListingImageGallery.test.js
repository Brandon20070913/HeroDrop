import React from 'react';
import '@testing-library/jest-dom';

import { types as sdkTypes } from '../../../util/sdkLoader';
import { IntlProvider } from '../../../util/reactIntl';
import { renderWithProviders as render } from '../../../util/testHelpers';

import ListingImageGallery from './ListingImageGallery';

const { UUID } = sdkTypes;
const variants = ['scaled-medium', 'scaled-large'];
const photo = (id, sizes) => ({
  id: new UUID(id),
  type: 'image',
  attributes: {
    variants: Object.fromEntries(
      sizes.map(([name, width, height]) => [
        name,
        { name, width, height, url: `https://example.com/${id}-${name}.jpg` },
      ])
    ),
  },
});

// User friction #20: small photos are not stretched past their real size
describe('ListingImageGallery: photo size', () => {
  // The gallery watches its own size; the test browser has no way to
  const resizeObserverBefore = global.ResizeObserver;
  beforeAll(() => {
    global.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });
  afterAll(() => {
    global.ResizeObserver = resizeObserverBefore;
  });

  const draw = image =>
    render(
      <ListingImageGallery images={[image]} imageVariants={variants} thumbnailVariants={variants} />
    ).container.querySelector('.image-gallery-slide img');

  it('shows a small photo at most at its real size', () => {
    const img = draw(photo('small', [['scaled-medium', 320, 240], ['scaled-large', 320, 240]]));
    expect(img).toHaveStyle({ maxWidth: '320px', maxHeight: '240px' });
  });

  it('goes by the largest size the photo comes in', () => {
    const img = draw(photo('big', [['scaled-medium', 750, 1000], ['scaled-large', 1800, 2400]]));
    expect(img).toHaveStyle({ maxWidth: '1800px', maxHeight: '2400px' });
  });

  it('sets no limit when the sizes are not known', () => {
    const img = draw(photo('unknown', [['scaled-large', 0, 0]]));
    expect(img.getAttribute('style')).toBeNull();
  });
});

// New 12 (7): on a right-to-left page (Arabic) the photo gallery stays left to right, as in English
describe('ListingImageGallery: right-to-left page', () => {
  const resizeObserverBefore = global.ResizeObserver;
  beforeAll(() => {
    global.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });
  afterAll(() => {
    global.ResizeObserver = resizeObserverBefore;
  });

  const sizes = [['scaled-medium', 800, 640], ['scaled-large', 800, 640]];
  const images = [photo('first', sizes), photo('second', sizes)];
  const previous = 'ListingImageGallery.screenreader.previousImage';
  const next = 'ListingImageGallery.screenreader.nextImage';
  const messages = { [previous]: previous, [next]: next };

  it('keeps previous on the left and next on the right on an Arabic page', () => {
    const { container } = render(
      <IntlProvider locale="ar" messages={messages} textComponent="span">
        <ListingImageGallery
          images={images}
          imageVariants={variants}
          thumbnailVariants={variants}
        />
      </IntlProvider>
    );
    expect(container.querySelector('button.navLeft')).toHaveAttribute('aria-label', previous);
    expect(container.querySelector('button.navRight')).toHaveAttribute('aria-label', next);
    expect(container.querySelector('.image-gallery-rtl')).toBeNull();
  });
});
