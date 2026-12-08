import React from 'react';
import '@testing-library/jest-dom';

import { useIntl } from '../../../../util/reactIntl';
import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';

import messages from '../../../../translations/en.json';
import EditListingProofPanel from './EditListingProofPanel';
import { firstsTabsAfterPhotos, isProofDone, PROOF } from './firstsTabs';

const { screen, userEvent } = testingLibrary;

const images = [1, 2].map(n => ({ id: { uuid: `p${n}` }, attributes: { variants: {} } }));
const brandField = { key: 'brand', enumOptions: [{ option: 'hot-toys', label: 'Hot Toys' }] };
const listingWith = (publicData, imgs = images) => ({
  id: { uuid: 'l1' },
  attributes: { publicData },
  images: imgs,
});

const Panel = props => {
  const intl = useIntl();
  return (
    <EditListingProofPanel
      intl={intl}
      listing={listingWith({ brand: 'hot-toys' })}
      images={images}
      listingFields={[brandField]}
      updatePageTitle={() => null}
      submitButtonText="Publish listing"
      listingImageConfig={{ variantPrefix: 'listing-card' }}
      {...props}
    />
  );
};

describe('EditListingProofPanel: Sticker & Seal Check (5)', () => {
  it('asks for the close-up or "My item has no sticker" for a brand on the list', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn();
    render(<Panel onSubmit={onSubmit} />, { messages });
    expect(
      screen.getByText('A close-up of the authenticity sticker or factory seal')
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Add a close-up of the sticker or seal');

    await user.click(screen.getByRole('checkbox', { name: 'My item has no sticker' }));
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(onSubmit).toHaveBeenCalledWith({
      images,
      publicData: { noSticker: true, imageLabels: {}, editionNumber: null, editionSize: null },
    });
  });

  it('keeps a saved close-up as the sticker photo', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn();
    render(
      <Panel
        onSubmit={onSubmit}
        listing={listingWith({ brand: 'hot-toys', imageLabels: { p2: 'sticker' } })}
      />,
      { messages }
    );
    expect(screen.getByText('Change the close-up')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(onSubmit).toHaveBeenCalledWith({
      images,
      publicData: {
        noSticker: false,
        imageLabels: { p2: 'sticker' },
        editionNumber: null,
        editionSize: null,
      },
    });
  });
});

describe('The Proof step', () => {
  const on = { stickerCheck: true };
  it('is there for a brand on the sticker list', () => {
    expect(firstsTabsAfterPhotos(on, listingWith({ brand: 'hot-toys' }), [brandField])).toEqual([
      PROOF,
    ]);
    expect(firstsTabsAfterPhotos(on, listingWith({ brand: 'funko' }), [brandField])).toEqual([]);
    expect(firstsTabsAfterPhotos({}, listingWith({ brand: 'hot-toys' }), [brandField])).toEqual([]);
  });

  it('is there for every listing while Edition Number Guard is on, and done without numbers', () => {
    const edition = { editionGuard: true };
    expect(firstsTabsAfterPhotos(edition, listingWith({}), [brandField])).toEqual([PROOF]);
    expect(isProofDone(listingWith({}), { firsts: edition, listingFields: [brandField] })).toBe(
      true
    );
  });

  it('is done with the close-up or "no sticker"', () => {
    const options = { firsts: on, listingFields: [brandField] };
    expect(isProofDone(listingWith({ brand: 'hot-toys' }), options)).toBe(false);
    expect(isProofDone(listingWith({ brand: 'hot-toys', noSticker: true }), options)).toBe(true);
    expect(
      isProofDone(listingWith({ brand: 'hot-toys', imageLabels: { p1: 'sticker' } }), options)
    ).toBe(true);
    // A label left on a photo that was removed doesn't count
    expect(
      isProofDone(listingWith({ brand: 'hot-toys', imageLabels: { p9: 'sticker' } }), options)
    ).toBe(false);
  });
});

describe('EditListingProofPanel: Edition Number Guard (6)', () => {
  const plain = listingWith({});

  it('saves the edition number and size as numbers', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn();
    render(<Panel onSubmit={onSubmit} listing={plain} />, { messages });
    expect(screen.queryByText('My item has no sticker')).not.toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Edition number' }), '123');
    await user.type(screen.getByRole('textbox', { name: 'Edition size' }), '1,000');
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(onSubmit).toHaveBeenCalledWith({
      images,
      publicData: { editionNumber: 123, editionSize: 1000 },
    });
  });

  it('blocks a number larger than the size, or one number without the other', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn();
    render(<Panel onSubmit={onSubmit} listing={plain} />, { messages });
    await user.type(screen.getByRole('textbox', { name: 'Edition number' }), '1001');
    await user.type(screen.getByRole('textbox', { name: 'Edition size' }), '1000');
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      "The edition number can't be larger than the edition size."
    );

    await user.clear(screen.getByRole('textbox', { name: 'Edition size' }));
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Fill in both numbers');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('clears saved numbers when both boxes are emptied', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn();
    render(
      <Panel onSubmit={onSubmit} listing={listingWith({ editionNumber: 5, editionSize: 50 })} />,
      { messages }
    );
    expect(screen.getByRole('textbox', { name: 'Edition number' })).toHaveValue('5');
    await user.clear(screen.getByRole('textbox', { name: 'Edition number' }));
    await user.clear(screen.getByRole('textbox', { name: 'Edition size' }));
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(onSubmit).toHaveBeenCalledWith({
      images,
      publicData: { editionNumber: null, editionSize: null },
    });
  });
});
