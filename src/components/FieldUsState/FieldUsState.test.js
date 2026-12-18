import React from 'react';
import '@testing-library/jest-dom';
import { Form as FinalForm } from 'react-final-form';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { US_STATES } from '../../util/capeswapUsStates';

import FieldUsState from './FieldUsState';

const { screen, act, userEvent } = testingLibrary;

// CapeSwap: the US state dropdown every address form uses

const renderField = ({ initialValues = {}, requiredMessage = 'Choose a state.' } = {}) => {
  let formApi = null;
  const onSubmit = jest.fn();
  const utils = render(
    <FinalForm
      onSubmit={onSubmit}
      initialValues={initialValues}
      render={({ form, handleSubmit }) => {
        formApi = form;
        return (
          <form onSubmit={handleSubmit}>
            <FieldUsState
              id="test.state"
              name="state"
              autoComplete="shipping address-level1"
              label="State"
              placeholder="Choose a state"
              requiredMessage={requiredMessage}
            />
            <button type="submit">Save</button>
          </form>
        );
      }}
    />
  );
  return { ...utils, form: () => formApi, onSubmit };
};

const dropdown = () => screen.getByRole('combobox', { name: 'State' });
const chosenName = () => dropdown().selectedOptions[0].textContent;

describe('FieldUsState', () => {
  it('offers every state of the one list, after an empty first choice', () => {
    renderField();
    const options = Array.from(dropdown().options);
    expect(options[0]).toHaveValue('');
    expect(options[0]).toBeDisabled();
    expect(options[0]).toHaveTextContent('Choose a state');
    expect(options.slice(1).map(o => [o.value, o.textContent])).toEqual(
      US_STATES.map(s => [s.code, s.name])
    );
    // Browser autofill knows the field
    expect(dropdown()).toHaveAttribute('autocomplete', 'shipping address-level1');
    expect(dropdown()).toHaveValue('');
  });

  it.each(['CA', 'ca', 'California', 'california', '  California ', 'CALIFORNIA'])(
    'shows California for "%s", and keeps "CA" in the form',
    value => {
      const { form } = renderField({ initialValues: { state: value } });
      expect(dropdown()).toHaveValue('CA');
      expect(chosenName()).toBe('California');
      expect(form().getState().values.state).toBe('CA');
      expect(form().getState().errors.state).toBeUndefined();
    }
  );

  it('turns a full name put in later (autofill, a saved address) into the code', () => {
    const { form } = renderField();
    act(() => form().change('state', 'new york'));
    expect(dropdown()).toHaveValue('NY');
    expect(form().getState().values.state).toBe('NY');
  });

  it('is required: the form is not sent without a state, and says why', async () => {
    const user = userEvent.setup();
    const { form, onSubmit } = renderField();
    expect(form().getState().errors.state).toBe('Choose a state.');

    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText('Choose a state.')).toBeInTheDocument();

    await user.selectOptions(dropdown(), 'TX');
    expect(screen.queryByText('Choose a state.')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0]).toEqual({ state: 'TX' });
  });

  it('counts a word that is not a state as no state', () => {
    const { form } = renderField({ initialValues: { state: 'Calif' } });
    expect(dropdown()).toHaveValue('');
    expect(form().getState().errors.state).toBe('Choose a state.');
  });

  it('may stay empty when no message is given', () => {
    const { form } = renderField({ requiredMessage: null });
    expect(form().getState().errors.state).toBeUndefined();
  });
});
