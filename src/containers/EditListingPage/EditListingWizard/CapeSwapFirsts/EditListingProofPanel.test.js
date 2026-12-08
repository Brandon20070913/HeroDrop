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
      publicData: { noSticker: true, imageLabels: {} },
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
      publicData: { noSticker: false, imageLabels: { p2: 'sticker' } },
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
