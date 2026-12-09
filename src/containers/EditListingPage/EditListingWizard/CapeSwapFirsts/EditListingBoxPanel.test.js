import React from 'react';
import '@testing-library/jest-dom';

import { useIntl } from '../../../../util/reactIntl';
import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';

import messages from '../../../../translations/en.json';
import EditListingBoxPanel from './EditListingBoxPanel';

const { screen, userEvent } = testingLibrary;

const images = [1, 2, 3].map(n => ({ id: { uuid: `p${n}` }, attributes: { variants: {} } }));

const Panel = props => {
  const intl = useIntl();
  return (
    <EditListingBoxPanel
      intl={intl}
      listing={{ id: { uuid: 'l1' }, attributes: { publicData: {} }, images }}
      images={images}
      updatePageTitle={() => null}
      submitButtonText="Publish listing"
      listingImageConfig={{ variantPrefix: 'listing-card' }}
      {...props}
    />
  );
};

describe('EditListingBoxPanel', () => {
  it('asks for a dot or "No box flaws"', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn();
    render(<Panel onSubmit={onSubmit} />, { messages });
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Mark at least one flaw');

    await user.click(screen.getByRole('button', { name: 'No box flaws' }));
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(onSubmit).toHaveBeenCalledWith({ publicData: { boxFlaws: [], boxNoFlaws: true } });
  });

  it('saves a dot with its type, photo and note, moved with the keyboard', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn();
    render(<Panel onSubmit={onSubmit} />, { messages });
    await user.click(screen.getByRole('button', { name: 'Add a dot on the side' }));
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText('Pick a flaw type.')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Flaw type'), 'crease');
    await user.click(screen.getByRole('radio', { name: 'Photo 2' }));
    await user.type(screen.getByLabelText('Note (optional)'), 'Corner crease');
    const dot = screen.getByRole('button', { name: /^Flaw 1, crease, side/ });
    dot.focus();
    await user.keyboard('{ArrowRight}{ArrowUp}');
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(onSubmit).toHaveBeenCalledWith({
      publicData: {
        boxFlaws: [
          { face: 'side', x: 0.54, y: 0.46, type: 'crease', imageIndex: 1, note: 'Corner crease' },
        ],
        boxNoFlaws: false,
      },
    });
  });
});
