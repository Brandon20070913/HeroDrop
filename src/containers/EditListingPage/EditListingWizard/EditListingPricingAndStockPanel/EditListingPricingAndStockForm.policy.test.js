import React from 'react';
import '@testing-library/jest-dom';

import { fakeIntl } from '../../../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import configHeroDropPolicy from '../../../../config/configHeroDropPolicy';

import EditListingPricingAndStockForm from './EditListingPricingAndStockForm';

// The price step with the policy links switched on, whichever way the real switch stands.
jest.mock('../../../../config/configHeroDropPolicy', () => ({
  __esModule: true,
  default: {
    linksOn: true,
    pages: { fees: 'fees', shipping: 'shipping', returns: 'returns-and-refunds' },
  },
}));

const { screen, userEvent } = testingLibrary;

const noop = () => null;
const SAVE = 'Save price';

const renderForm = () =>
  render(
    <EditListingPricingAndStockForm
      intl={fakeIntl}
      dispatch={noop}
      onSubmit={v => v}
      marketplaceCurrency="USD"
      listingMinimumPriceSubUnits={0}
      unitType="item"
      listingType={{ listingType: 'sell-bikes', stockType: 'multipleItems' }}
      saveActionMsg={SAVE}
      updated={false}
      updateInProgress={false}
      disabled={false}
      ready={false}
    />
  );

// In tests every text is shown as its own key
describe('The sell form price step and the Fees page', () => {
  afterEach(() => {
    configHeroDropPolicy.linksOn = true;
  });

  it('shows the fee line under the price, opening the Fees page in a new tab', () => {
    renderForm();
    const link = screen.getByRole('link', { name: 'HeroDrop.sell.feeNoteLabel' });
    expect(link).toHaveTextContent('HeroDrop.sell.feeNote');
    expect(link).toHaveAttribute('href', '/p/fees');
    expect(link).toHaveAttribute('target', '_blank');
  });

  it('leaves the form working as before', async () => {
    const user = userEvent.setup();
    renderForm();

    expect(screen.getByRole('button', { name: SAVE })).toBeDisabled();
    await user.type(
      screen.getByRole('textbox', { name: 'EditListingPricingAndStockForm.pricePerProduct' }),
      '10'
    );
    await user.type(
      screen.getByRole('spinbutton', { name: 'EditListingPricingAndStockForm.stockLabel' }),
      '10'
    );
    expect(screen.getByRole('button', { name: SAVE })).toBeEnabled();
  });

  it('keeps the fee sentence but shows no link while the policy links are switched off', () => {
    configHeroDropPolicy.linksOn = false;
    renderForm();
    expect(screen.getByText('HeroDrop.sell.money.simplePrice')).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.sell.feeNote')).toBeNull();
  });
});
