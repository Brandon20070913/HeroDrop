import React, { act } from 'react';
import '@testing-library/jest-dom';

import { fakeIntl } from '../../../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';

import EditListingDeliveryForm from './EditListingDeliveryForm';

const { screen, userEvent } = testingLibrary;

const noop = () => null;

describe('EditListingDeliveryForm', () => {
  it('Check that shipping fees can be given and submit button activates', async () => {
    const user = userEvent.setup();
    const saveActionMsg = 'Save location';
    render(
      <EditListingDeliveryForm
        intl={fakeIntl}
        dispatch={noop}
        onSubmit={noop}
        saveActionMsg={saveActionMsg}
        marketplaceCurrency="USD"
        allowOrdersOfMultipleItems={true}
        updated={false}
        updateInProgress={false}
        disabled={false}
        ready={false}
      />
    );

    // Pickup fields
    const address = 'EditListingDeliveryForm.address';
    expect(screen.getByText(address)).toBeInTheDocument();

    const building = 'EditListingDeliveryForm.building';
    expect(screen.getByText(building)).toBeInTheDocument();

    // Test that save button is disabled at first
    expect(screen.getByRole('button', { name: saveActionMsg })).toBeDisabled();

    // Add shipping price
    await user.click(screen.getByLabelText(/EditListingDeliveryForm.shippingLabel/i));

    const shippingOneItemLabel = 'EditListingDeliveryForm.shippingOneItemLabel';
    const shippingAdditionalItemsLabel = 'EditListingDeliveryForm.shippingAdditionalItemsLabel';
    await user.type(screen.getByRole('textbox', { name: shippingOneItemLabel }), '10');
    await user.type(screen.getByRole('textbox', { name: shippingAdditionalItemsLabel }), '5');

    // Test that save button is enabled
    expect(screen.getByRole('button', { name: saveActionMsg })).toBeEnabled();
  });

  it('fills in the shipping fee from a preset, and the fee can still be changed (fix #38)', async () => {
    const user = userEvent.setup();
    render(
      <EditListingDeliveryForm
        intl={fakeIntl}
        dispatch={noop}
        onSubmit={noop}
        saveActionMsg="Save"
        marketplaceCurrency="USD"
        allowOrdersOfMultipleItems={false}
        updated={false}
        updateInProgress={false}
        disabled={false}
        ready={false}
      />
    );
    const presets = screen.getAllByRole('button', { name: 'HeroDrop.shippingPresets.option' });
    expect(presets).toHaveLength(5);
    // Off until shipping is ticked
    expect(presets[0]).toBeDisabled();
    await user.click(screen.getByLabelText(/EditListingDeliveryForm.shippingLabel/i));
    await user.click(screen.getAllByRole('button', { name: 'HeroDrop.shippingPresets.option' })[3]);
    const fee = screen.getByRole('textbox', {
      name: 'EditListingDeliveryForm.shippingOneItemLabel',
    });
    expect(fee).toHaveValue('$25.00');
    expect(
      screen.getAllByRole('button', { name: 'HeroDrop.shippingPresets.option' })[3]
    ).toHaveAttribute('aria-pressed', 'true');
    await user.clear(fee);
    await user.type(fee, '27');
    expect(fee).toHaveValue('27');
    expect(
      screen.getAllByRole('button', { name: 'HeroDrop.shippingPresets.option' })[3]
    ).toHaveAttribute('aria-pressed', 'false');
  });
});
