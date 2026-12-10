import React from 'react';
import '@testing-library/jest-dom';

import { createImage, createOwnListing, fakeIntl } from '../../../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import { LISTING_STATE_DRAFT } from '../../../../util/types';

import EditListingPhotosPanel from './EditListingPhotosPanel';

// Parts of the step that ask the server for things
jest.mock('../CapeSwapFirsts/PhotoRequestsPanel', () => () => null);
jest.mock('../../../../util/capeswapAi', () => ({
  ...jest.requireActual('../../../../util/capeswapAi'),
  useAiFeatures: () => ({}),
}));

const { screen, userEvent } = testingLibrary;

const imageOf = uuid => {
  const image = createImage(uuid);
  return {
    ...image,
    attributes: {
      ...image.attributes,
      variants: {
        'listing-card': { name: 'listing-card', width: 400, height: 400, url: 'https://x/a.jpg' },
      },
    },
  };
};

describe('saving the photo step with slots (trust rebuild 4-3)', () => {
  it('saves the slot photos first, in slot order, and which photo fills which slot', async () => {
    const user = userEvent.setup();
    const images = ['extra', 'back', 'front', 'corners', 'surface'].map(imageOf);
    const listing = {
      ...createOwnListing('listing-1', {
        state: LISTING_STATE_DRAFT,
        publicData: {
          listingType: 'sell-items',
          categoryLevel1: 'trading-cards',
          flaws: 'none',
          photoSlots: { back: 'back', front: 'front', corners: 'four-corners', surface: 'surface' },
        },
      }),
      images,
    };
    const onSubmit = jest.fn();
    render(
      <EditListingPhotosPanel
        listing={listing}
        images={images}
        errors={{}}
        disabled={false}
        ready={false}
        onImageUpload={() => Promise.resolve()}
        onRemoveImage={() => null}
        submitButtonText="Next"
        panelUpdated={false}
        updateInProgress={false}
        onSubmit={values => onSubmit(values)}
        listingImageConfig={{ aspectWidth: 1, aspectHeight: 1, variantPrefix: 'listing-card' }}
        listingTypes={[]}
        updatePageTitle={() => null}
        intl={fakeIntl}
        params={{ type: 'draft' }}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const values = onSubmit.mock.calls[0][0];
    expect(values.images.map(img => img.id.uuid)).toEqual([
      'front',
      'back',
      'corners',
      'surface',
      'extra',
    ]);
    expect(values.publicData.photoSlots).toEqual({
      front: 'front',
      back: 'back',
      corners: 'four-corners',
      surface: 'surface',
    });
    expect(values.publicData.photoSlotsSkipped).toEqual([]);
    expect(values.capeswapPhotoSlots).toBeUndefined();
  });
});
