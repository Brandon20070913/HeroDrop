import React from 'react';
import '@testing-library/jest-dom';

import { createImage, fakeIntl } from '../../../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import { photoSlotsFor } from '../../../../util/capeswapPhotoSlots';

import EditListingPhotosForm from './EditListingPhotosForm';

const { screen, userEvent, within } = testingLibrary;

const noop = () => null;
const listingImageConfig = { aspectWidth: 1, aspectHeight: 1, variantPrefix: 'listing-card' };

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

const cardSlots = photoSlotsFor({ categoryLevel1: 'trading-cards' });

const renderForm = (props = {}) => {
  const onSubmit = jest.fn();
  const images = props.images || [];
  render(
    <EditListingPhotosForm
      intl={fakeIntl}
      dispatch={noop}
      onImageUpload={v => Promise.reject(v)}
      onSubmit={values => onSubmit(values)}
      saveActionMsg="Next"
      updated={false}
      ready={false}
      updateInProgress={false}
      disabled={false}
      onRemoveImage={noop}
      listingImageConfig={listingImageConfig}
      allFilesUploadedAndVerified
      initialValues={{ images }}
      photoSlots={cardSlots}
      flawSlotId="flaw-closeup"
      requireSlots
      {...props}
    />
  );
  return onSubmit;
};

describe('required photo slots in the photo step (trust rebuild 4-3)', () => {
  it('shows one tile per slot, filled ones with their photo', () => {
    const [a, b] = [imageOf('a'), imageOf('b')];
    renderForm({ images: [a, b], initialSlotMap: { a: 'back' } });
    expect(screen.getByText('HeroDrop.photoSlots.title')).toBeInTheDocument();
    const grid = screen
      .getByText('HeroDrop.photoSlots.front.name', { selector: 'span' })
      .closest('ul');
    expect(within(grid).getAllByRole('listitem')).toHaveLength(4);
    // Empty slots can be filled; the filled one shows its photo
    expect(within(grid).getAllByLabelText('HeroDrop.photoSlots.addLabel')).toHaveLength(3);
    expect(within(grid).getByAltText('HeroDrop.photoSlots.back.name')).toBeInTheDocument();
    // The other photo is an extra one, with "Use as"
    expect(
      screen.getAllByRole('combobox', { name: 'HeroDrop.photoSlots.useAsLabel' })
    ).toHaveLength(1);
  });

  it("can't go on while a slot is empty, and says which", () => {
    renderForm({ images: [imageOf('a')], initialSlotMap: { a: 'front' } });
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    expect(screen.getByText('HeroDrop.photoSlots.missing')).toBeInTheDocument();
  });

  it('puts an extra photo in a slot with "Use as", and saves which photo fills which slot', async () => {
    const user = userEvent.setup();
    const images = ['a', 'b', 'c', 'd'].map(imageOf);
    const onSubmit = renderForm({
      images,
      initialSlotMap: { a: 'front', b: 'back', c: 'four-corners' },
    });
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'HeroDrop.photoSlots.useAsLabel' }),
      'surface'
    );
    const save = screen.getByRole('button', { name: 'Next' });
    expect(save).toBeEnabled();
    await user.click(save);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const { capeswapPhotoSlots } = onSubmit.mock.calls[0][0];
    expect(capeswapPhotoSlots.slotMap).toMatchObject({
      a: 'front',
      b: 'back',
      c: 'four-corners',
      d: 'surface',
    });
  });

  it('lets the seller tick "Can\'t take this photo" where it is allowed', async () => {
    const user = userEvent.setup();
    const comicSlots = photoSlotsFor({ categoryLevel1: 'comics' });
    const images = ['a', 'b', 'c', 'd'].map(imageOf);
    renderForm({
      images,
      photoSlots: comicSlots,
      initialSlotMap: { a: 'front-cover', b: 'back-cover', c: 'spine', d: 'corners' },
    });
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    // Only the interior slot can be skipped
    const tick = screen.getByRole('checkbox', {
      name: 'HeroDrop.photoSlots.interior.cantTake',
    });
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    await user.click(tick);
    expect(screen.getByText('HeroDrop.photoSlots.notShown')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
  });

  it('lets a published listing save with empty slots, and asks for them', () => {
    renderForm({ images: [imageOf('a')], requireSlots: false });
    expect(screen.getByText('HeroDrop.photoSlots.fillWhenYouCan')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
  });

  it('is the plain photo upload without slots', () => {
    renderForm({ images: [imageOf('a')], photoSlots: [] });
    expect(screen.queryByText('HeroDrop.photoSlots.title')).toBeNull();
    expect(screen.getByText('EditListingPhotosForm.addImagesTip')).toBeInTheDocument();
  });
});
