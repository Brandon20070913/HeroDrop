import React from 'react';
import '@testing-library/jest-dom';
import { Form as FinalForm } from 'react-final-form';

import { types as sdkTypes } from '../../../../util/sdkLoader';
import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import messages from '../../../../translations/en.json';

import {
  FirstsProtectorFields,
  firstsPriceInitialValues,
  firstsPriceUpdate,
} from './FirstsPriceFields';

const { Money } = sdkTypes;
const { screen, userEvent, fireEvent } = testingLibrary;

const renderFields = (initialValues = {}, options = {}) => {
  const onSubmit = jest.fn();
  render(
    <FinalForm
      initialValues={initialValues}
      onSubmit={onSubmit}
      render={({ handleSubmit }) => (
        <form onSubmit={handleSubmit}>
          <FirstsProtectorFields formId="test" currency="USD" />
          <button type="submit">Save</button>
        </form>
      )}
    />,
    { messages, ...options }
  );
  return onSubmit;
};

describe('Add a Protector (13): the price step', () => {
  it('offers the four protectors, then a price up to $10', async () => {
    const user = userEvent.setup();
    const onSubmit = renderFields();
    expect(screen.getByRole('group', { name: 'Offer a protector' })).toBeInTheDocument();
    const type = screen.getByLabelText('Protector');
    expect([...type.options].map(o => o.textContent)).toEqual([
      'No protector',
      'Pop protector',
      'Bag and board',
      'Top loader',
      'Box protector',
    ]);
    expect(screen.queryByLabelText('Protector price')).not.toBeInTheDocument();

    await user.selectOptions(type, 'pop-protector');
    const price = screen.getByLabelText('Protector price');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("Enter the protector's price, up to $10.00.")).toBeInTheDocument();

    await user.type(price, '12');
    fireEvent.blur(price);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText('Enter a price from $0.01 to $10.00.')).toBeInTheDocument();

    await user.clear(price);
    await user.type(price, '4');
    fireEvent.blur(price);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const values = onSubmit.mock.calls[0][0];
    expect(firstsPriceUpdate(values, { retailCheck: false, protector: true })).toEqual({
      protectorType: 'pop-protector',
      protectorPrice: 400,
    });
  });

  it('shows nothing while switched off', () => {
    renderFields({}, { initialState: { capeswapFirsts: { switches: { protector: false } } } });
    expect(screen.queryByRole('group', { name: 'Offer a protector' })).not.toBeInTheDocument();
  });

  it('saves "No protector" as none, and changes nothing while off', () => {
    const noProtector = { firstsProtectorType: '', firstsProtectorPrice: new Money(400, 'USD') };
    expect(firstsPriceUpdate(noProtector, { protector: true })).toEqual({
      protectorType: null,
      protectorPrice: null,
    });
    const withOne = {
      firstsProtectorType: 'top-loader',
      firstsProtectorPrice: new Money(250, 'USD'),
    };
    expect(firstsPriceUpdate(withOne, { protector: false })).toEqual({});
    expect(
      firstsPriceInitialValues({ protectorType: 'top-loader', protectorPrice: 250 }, 'USD')
    ).toMatchObject({
      firstsProtectorType: 'top-loader',
      firstsProtectorPrice: new Money(250, 'USD'),
    });
    expect(
      firstsPriceInitialValues({ protectorType: 'top-loader', protectorPrice: 5000 }, 'USD')
    ).toMatchObject({ firstsProtectorType: '', firstsProtectorPrice: null });
  });
});
