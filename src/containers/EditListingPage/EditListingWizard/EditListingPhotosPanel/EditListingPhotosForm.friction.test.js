import React from 'react';
import '@testing-library/jest-dom';

import { fakeIntl } from '../../../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import { cleanPhotoForUpload } from '../../../../util/capeswapPhotos';

import EditListingPhotosForm from './EditListingPhotosForm';

jest.mock('../../../../util/capeswapPhotos', () => ({
  ...jest.requireActual('../../../../util/capeswapPhotos'),
  cleanPhotoForUpload: jest.fn(),
}));

const { screen, userEvent, waitFor } = testingLibrary;

const noop = () => null;

const formProps = onImageUpload => ({
  intl: fakeIntl,
  dispatch: noop,
  onImageUpload,
  onSubmit: v => v,
  saveActionMsg: 'Save photos',
  stripeConnected: false,
  updated: false,
  ready: false,
  updateInProgress: false,
  disabled: false,
  onRemoveImage: noop,
  listingImageConfig: { aspectWidth: 1, aspectHeight: 1, variantPrefix: 'listing-card' },
  allFilesUploadedAndVerified: true,
  initialValues: { country: 'US', images: [] },
});

const pickPhoto = async file => {
  const input = document.querySelector('input[type="file"]');
  await userEvent.upload(input, file);
};

// User friction #39: photos are made ready on the device before they go up
describe('EditListingPhotosForm photo upload', () => {
  afterEach(() => {
    cleanPhotoForUpload.mockReset();
  });

  it('uploads the cleaned photo, not the original', async () => {
    const original = new File(['big'], 'IMG_2041.jpg', { type: 'image/jpeg' });
    const cleaned = new File(['small'], 'photo-1.jpg', { type: 'image/jpeg' });
    cleanPhotoForUpload.mockResolvedValue(cleaned);
    const onImageUpload = jest.fn(() => Promise.resolve());
    render(<EditListingPhotosForm {...formProps(onImageUpload)} />);

    await pickPhoto(original);

    await waitFor(() => expect(onImageUpload).toHaveBeenCalled());
    expect(cleanPhotoForUpload).toHaveBeenCalledWith(original, 1);
    expect(onImageUpload.mock.calls[0][0].file).toBe(cleaned);
  });

  it('sends the original as before when the photo cannot be cleaned', async () => {
    const original = new File(['x'], 'IMG_2042.jpg', { type: 'image/jpeg' });
    cleanPhotoForUpload.mockRejectedValue(new Error('not-clean'));
    const onImageUpload = jest.fn(() => Promise.resolve());
    render(<EditListingPhotosForm {...formProps(onImageUpload)} />);

    await pickPhoto(original);

    await waitFor(() => expect(onImageUpload).toHaveBeenCalled());
    expect(onImageUpload.mock.calls[0][0].file).toBe(original);
  });

  it('says so when an iPhone photo (HEIC) could not be opened or sent', async () => {
    const heic = new File(['x'], 'IMG_2043.HEIC', { type: 'image/heic' });
    cleanPhotoForUpload.mockRejectedValue(new Error('cannot open'));
    const onImageUpload = jest.fn(() => Promise.reject(new Error('upload failed')));
    render(<EditListingPhotosForm {...formProps(onImageUpload)} />);

    await pickPhoto(heic);

    expect(await screen.findByRole('alert')).toHaveTextContent('HeroDrop.photos.heicFailed');
  });

  it('shows words while a photo is on its way', async () => {
    let finishCleaning;
    cleanPhotoForUpload.mockReturnValue(new Promise(resolve => (finishCleaning = resolve)));
    let finishUpload;
    const onImageUpload = jest.fn(() => new Promise(resolve => (finishUpload = resolve)));
    render(<EditListingPhotosForm {...formProps(onImageUpload)} />);

    await pickPhoto(new File(['x'], 'IMG_2044.jpg', { type: 'image/jpeg' }));
    expect(screen.getByRole('status')).toHaveTextContent('HeroDrop.photos.preparing');

    finishCleaning(new File(['y'], 'photo-1.jpg', { type: 'image/jpeg' }));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('HeroDrop.photos.uploading')
    );

    finishUpload();
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  });
});
