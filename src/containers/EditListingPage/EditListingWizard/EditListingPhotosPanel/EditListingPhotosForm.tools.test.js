/**
 * CapeSwap new 12, feature 6: photo tools in the sell form (several photos at once, "Make
 * cover", "Rotate").
 */
import React from 'react';
import '@testing-library/jest-dom';

import { createImage, createOwnListing, fakeIntl } from '../../../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import { LISTING_STATE_DRAFT } from '../../../../util/types';
import { cleanPhotoForUpload, turnPhotoRight } from '../../../../util/capeswapPhotos';
import {
  coverPhotoUpdate,
  savedCoverIds,
  withCoverFirst,
} from '../../../../util/capeswapPhotoTools';

import EditListingPhotosForm from './EditListingPhotosForm';
import EditListingPhotosPanel from './EditListingPhotosPanel';

jest.mock('../../../../util/capeswapPhotos', () => ({
  ...jest.requireActual('../../../../util/capeswapPhotos'),
  cleanPhotoForUpload: jest.fn(),
  turnPhotoRight: jest.fn(),
}));
// Parts of the step that ask the server for things
jest.mock('../CapeSwapFirsts/PhotoRequestsPanel', () => () => null);
jest.mock('../../../../util/capeswapAi', () => ({
  ...jest.requireActual('../../../../util/capeswapAi'),
  useAiFeatures: () => ({}),
}));

const { UUID } = sdkTypes;
const { screen, userEvent, waitFor } = testingLibrary;

const on = { initialState: { capeswapNew12: { switches: { photoTools: true } } } };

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
const jpeg = name => new File(['x'], name, { type: 'image/jpeg' });

const formProps = (extra = {}) => ({
  intl: fakeIntl,
  dispatch: () => null,
  onImageUpload: jest.fn(() => Promise.resolve()),
  onSubmit: jest.fn(),
  saveActionMsg: 'Save photos',
  updated: false,
  ready: false,
  updateInProgress: false,
  disabled: false,
  onRemoveImage: jest.fn(),
  listingImageConfig: { aspectWidth: 1, aspectHeight: 1, variantPrefix: 'listing-card' },
  allFilesUploadedAndVerified: true,
  initialValues: { images: [] },
  ...extra,
});

beforeEach(() => {
  // The test settings clear mock answers before every test
  cleanPhotoForUpload.mockImplementation(async file => file);
});

describe('the cover helpers', () => {
  const a = imageOf('a');
  const b = imageOf('b');
  const uploaded = { id: 'temp_1', imageId: new UUID('c'), file: jpeg('c.jpg') };

  it('puts the chosen photo first and keeps the rest in order', () => {
    expect(withCoverFirst([a, b, uploaded], ['b'])).toEqual([b, a, uploaded]);
    // An uploaded photo is known by its upload ID and its saved ID
    expect(withCoverFirst([a, b, uploaded], ['temp_1'])[0]).toBe(uploaded);
    expect(withCoverFirst([a, b, uploaded], ['c'])[0]).toBe(uploaded);
    expect(withCoverFirst([a, b], ['gone'])).toEqual([a, b]);
    expect(withCoverFirst([a, b], null)).toEqual([a, b]);
  });

  it('saves the cover by its saved ID, and clears it when the photo is gone', () => {
    expect(coverPhotoUpdate([a, uploaded], ['temp_1'])).toEqual({ coverPhoto: 'c' });
    expect(coverPhotoUpdate([a], ['gone'])).toEqual({ coverPhoto: null });
    expect(savedCoverIds({ coverPhoto: 'c' })).toEqual(['c']);
    expect(savedCoverIds({})).toBeNull();
  });
});

describe('photo tools while the switch is off', () => {
  it('adds nothing new', () => {
    render(<EditListingPhotosForm {...formProps({ initialValues: { images: [imageOf('a')] } })} />);
    expect(document.querySelector('input[type="file"]')).not.toHaveAttribute('multiple');
    expect(screen.queryByRole('button', { name: /photoTools/ })).not.toBeInTheDocument();
  });
});

describe('several photos at once', () => {
  it('sends them one after another, and says how many did not fit', async () => {
    const props = formProps({ maxImages: 2 });
    render(<EditListingPhotosForm {...props} />, on);
    const input = document.querySelector('input[type="file"]');
    expect(input).toHaveAttribute('multiple');

    await userEvent.upload(input, [jpeg('1.jpg'), jpeg('2.jpg'), jpeg('3.jpg')]);

    await waitFor(() => expect(props.onImageUpload).toHaveBeenCalledTimes(2));
    expect(props.onImageUpload.mock.calls.map(([arg]) => arg.file.name)).toEqual([
      '1.jpg',
      '2.jpg',
    ]);
    expect(await screen.findByText('HeroDrop.new12.photoTools.leftOut')).toBeInTheDocument();
  });
});

describe('Make cover', () => {
  it('moves the photo to the front', async () => {
    const user = userEvent.setup();
    const props = formProps({ initialValues: { images: [imageOf('a'), imageOf('b')] } });
    render(<EditListingPhotosForm {...props} />, on);

    // The cover has no "Make cover"
    const makeCover = screen.getAllByRole('button', { name: /photoTools\.makeCover/ });
    expect(makeCover).toHaveLength(1);
    await user.click(makeCover[0]);
    await user.click(screen.getByRole('button', { name: 'Save photos' }));

    await waitFor(() => expect(props.onSubmit).toHaveBeenCalled());
    expect(props.onSubmit.mock.calls[0][0].images.map(img => img.id.uuid)).toEqual(['b', 'a']);
  });

  it('with photo slots, saves the picked cover first and remembers it', async () => {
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
      />,
      on
    );

    // Every photo but the cover (the front slot) has "Make cover"
    const makeCover = screen.getAllByRole('button', { name: /photoTools\.makeCover/ });
    expect(makeCover).toHaveLength(4);
    // The extra photo is the last list of photos, so its button comes last
    await user.click(makeCover[makeCover.length - 1]);
    await user.click(screen.getByRole('button', { name: 'Next' }));

    const values = onSubmit.mock.calls[0][0];
    expect(values.images.map(img => img.id.uuid)).toEqual([
      'extra',
      'front',
      'back',
      'corners',
      'surface',
    ]);
    expect(values.publicData.coverPhoto).toBe('extra');
    // The slots are saved as before
    expect(values.publicData.photoSlots).toEqual({
      front: 'front',
      back: 'back',
      corners: 'four-corners',
      surface: 'surface',
    });
    expect(values.capeswapCover).toBeUndefined();
  });
});

describe('Rotate', () => {
  it('uploads the turned photo, puts it in the old one’s place and removes the old one', async () => {
    const user = userEvent.setup();
    const original = jpeg('photo-2.jpg');
    const turned = jpeg('turned.jpg');
    turnPhotoRight.mockResolvedValue(turned);
    const a = imageOf('a');
    const added = { id: 'temp_b', imageId: new UUID('b'), file: original };
    let finishUpload;
    const props = formProps({
      initialValues: { images: [a, added] },
      onImageUpload: jest.fn(() => new Promise(resolve => (finishUpload = resolve))),
    });
    const { rerender } = render(<EditListingPhotosForm {...props} />, on);

    const rotate = screen.getAllByRole('button', { name: /photoTools\.rotate/ });
    await user.click(rotate[1]);

    await waitFor(() => expect(props.onImageUpload).toHaveBeenCalled());
    // A photo added on this visit is turned from the file on the device
    expect(turnPhotoRight).toHaveBeenCalledWith(original, 2);
    const { id: uploadId, file } = props.onImageUpload.mock.calls[0][0];
    expect(file).toBe(turned);
    expect(screen.getByRole('status')).toHaveTextContent('HeroDrop.new12.photoTools.rotating');

    // The page gets the uploaded photo, as the real upload does
    const done = { id: uploadId, imageId: new UUID('c'), file: turned };
    rerender(<EditListingPhotosForm {...props} initialValues={{ images: [a, added, done] }} />);
    finishUpload();

    await waitFor(() => expect(props.onRemoveImage).toHaveBeenCalledWith('temp_b'));
    await waitFor(() =>
      expect(screen.queryByText('HeroDrop.new12.photoTools.rotating')).not.toBeInTheDocument()
    );
    await user.click(screen.getByRole('button', { name: 'Save photos' }));
    await waitFor(() => expect(props.onSubmit).toHaveBeenCalled());
    const saved = props.onSubmit.mock.calls[0][0].images;
    expect(saved).toHaveLength(2);
    expect(saved[0]).toBe(a);
    expect(saved[1].id).toBe(uploadId);
  });

  it('keeps the photo and says so when it cannot be turned', async () => {
    const user = userEvent.setup();
    // A saved photo is fetched large first; the test page can't
    const props = formProps({ initialValues: { images: [imageOf('a'), imageOf('b')] } });
    render(<EditListingPhotosForm {...props} listingId={new UUID('listing-1')} />, on);

    await user.click(screen.getAllByRole('button', { name: /photoTools\.rotate/ })[1]);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'HeroDrop.new12.photoTools.rotateFailed'
    );
    expect(props.onImageUpload).not.toHaveBeenCalled();
    expect(props.onRemoveImage).not.toHaveBeenCalled();
  });
});
