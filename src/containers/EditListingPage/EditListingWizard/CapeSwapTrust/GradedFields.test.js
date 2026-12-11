import React from 'react';
import '@testing-library/jest-dom';

import { fakeIntl } from '../../../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import { gradedInitialValues } from '../../../../util/capeswapGrades';

import EditListingPricingAndStockForm from '../EditListingPricingAndStockPanel/EditListingPricingAndStockForm';

const { screen, userEvent, waitFor } = testingLibrary;
const { Money } = sdkTypes;

const SAVE = 'Next';

const renderForm = (publicData = {}) => {
  const onSubmit = jest.fn();
  render(
    <EditListingPricingAndStockForm
      intl={fakeIntl}
      dispatch={() => null}
      onSubmit={onSubmit}
      initialValues={{ price: new Money(5000, 'USD'), stock: 1, ...gradedInitialValues(publicData) }}
      marketplaceCurrency="USD"
      listingMinimumPriceSubUnits={0}
      unitType="item"
      listingType={{ listingType: 'sell-new-products', stockType: 'oneItem' }}
      saveActionMsg={SAVE}
      updated={false}
      updateInProgress={false}
      disabled={false}
      ready={false}
      showGraded
    />
  );
  return onSubmit;
};

describe('"4. Professionally graded?" in the price step (trust rebuild 4-1)', () => {
  it('comes before "5. Price", with No picked for an item that is not graded', () => {
    renderForm();
    const graded = screen.getByText('HeroDrop.sellForm.graded.title');
    const price = screen.getByText('HeroDrop.sellForm.priceTitle');
    expect(graded.compareDocumentPosition(price) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByLabelText('HeroDrop.sellForm.graded.no')).toBeChecked();
    expect(screen.queryByLabelText('HeroDrop.sellForm.graded.companyLabel')).toBeNull();
  });

  it('asks for the company and a score that reads like a score', async () => {
    const user = userEvent.setup();
    const onSubmit = renderForm();
    await user.click(screen.getByLabelText('HeroDrop.sellForm.graded.yes'));
    expect(screen.getByRole('button', { name: SAVE })).toBeDisabled();

    await user.selectOptions(
      screen.getByLabelText('HeroDrop.sellForm.graded.companyLabel'),
      'cgc'
    );
    await user.type(screen.getByLabelText('HeroDrop.sellForm.graded.scoreLabel'), 'nine');
    await user.tab();
    expect(screen.getByText('HeroDrop.sellForm.graded.scoreInvalid')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: SAVE })).toBeDisabled();

    await user.clear(screen.getByLabelText('HeroDrop.sellForm.graded.scoreLabel'));
    await user.type(screen.getByLabelText('HeroDrop.sellForm.graded.scoreLabel'), '9.8');
    await user.type(
      screen.getByLabelText('HeroDrop.sellForm.graded.certLabel'),
      '4001234001'
    );
    await user.click(screen.getByRole('button', { name: SAVE }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      capeswapGraded: 'yes',
      capeswapGradingCompany: 'cgc',
      capeswapGradeScore: '9.8',
      capeswapCertNumber: '4001234001',
    });
  });

  it('opens with the saved details of a graded item', () => {
    renderForm({ gradingCompany: 'psa', gradeScore: '10', certNumber: '55' });
    expect(screen.getByLabelText('HeroDrop.sellForm.graded.yes')).toBeChecked();
    expect(screen.getByLabelText('HeroDrop.sellForm.graded.companyLabel')).toHaveValue('psa');
    expect(screen.getByLabelText('HeroDrop.sellForm.graded.scoreLabel')).toHaveValue('10');
    expect(screen.getByLabelText('HeroDrop.sellForm.graded.certLabel')).toHaveValue('55');
  });
});
