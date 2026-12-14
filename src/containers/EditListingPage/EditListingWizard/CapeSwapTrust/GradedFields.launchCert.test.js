import React from 'react';
import '@testing-library/jest-dom';

import { fakeIntl } from '../../../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import messages from '../../../../translations/en.json';

import EditListingPricingAndStockForm from '../EditListingPricingAndStockPanel/EditListingPricingAndStockForm';

const { screen, userEvent, waitFor } = testingLibrary;
const { Money } = sdkTypes;

const SAVE = 'Next';

const renderForm = certCheck => {
  const onSubmit = jest.fn();
  render(
    <EditListingPricingAndStockForm
      intl={fakeIntl}
      dispatch={() => null}
      onSubmit={onSubmit}
      initialValues={{ price: new Money(5000, 'USD'), stock: 1, capeswapGraded: 'no' }}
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
    />,
    { initialState: { capeswapLaunchBasics: { switches: { certCheck } } }, messages }
  );
  return onSubmit;
};

const companiesShown = () =>
  [...screen.getByLabelText('Grading company').querySelectorAll('option')]
    .map(o => o.textContent)
    .slice(1);

describe('Launch basics, Build 2: the sell form', () => {
  it('offers Beckett and SGC and needs the certificate number', async () => {
    const user = userEvent.setup();
    const onSubmit = renderForm(true);
    await user.click(screen.getByLabelText('Yes'));
    expect(companiesShown()).toEqual(['CGC', 'CBCS', 'PSA', 'Beckett', 'SGC', 'AFA', 'Other']);

    await user.selectOptions(screen.getByLabelText('Grading company'), 'sgc');
    await user.type(screen.getByLabelText('Score'), '9.5');
    await user.click(screen.getByLabelText('Certificate number'));
    await user.tab();
    expect(screen.getByText('Type the certificate number from the label.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: SAVE })).toBeDisabled();

    await user.type(screen.getByLabelText('Certificate number'), '1234567');
    await user.click(screen.getByRole('button', { name: SAVE }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      capeswapGradingCompany: 'sgc',
      capeswapGradeScore: '9.5',
      capeswapCertNumber: '1234567',
    });
  });

  it('works as before while Build 2 is off: no Beckett or SGC, number not needed', async () => {
    const user = userEvent.setup();
    const onSubmit = renderForm(false);
    await user.click(screen.getByLabelText('Yes'));
    expect(companiesShown()).toEqual(['CGC', 'CBCS', 'PSA', 'AFA', 'Other']);
    await user.selectOptions(screen.getByLabelText('Grading company'), 'cgc');
    await user.type(screen.getByLabelText('Score'), '9.8');
    await user.click(screen.getByRole('button', { name: SAVE }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
  });
});
