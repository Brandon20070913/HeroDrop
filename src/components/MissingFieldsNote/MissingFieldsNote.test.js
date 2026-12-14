import React from 'react';
import '@testing-library/jest-dom';
import { Form as FinalForm, Field } from 'react-final-form';

import { IntlProvider } from '../../util/reactIntl';
import { testingLibrary } from '../../util/testHelpers';
import messages from '../../translations/en.json';

import MissingFieldsNote, { errorFieldNames } from './MissingFieldsNote';

const { render, screen, userEvent, waitFor } = testingLibrary;

const required = value => (value ? undefined : 'Please fill this in');

const TextField = ({ name }) => (
  <Field name={name} validate={required}>
    {({ input, meta }) => (
      <label>
        {name}
        <input {...input} />
        {meta.touched && meta.error ? <span>{`${name}: ${meta.error}`}</span> : null}
      </label>
    )}
  </Field>
);

const renderForm = (onSubmit, noteProps = {}) =>
  render(
    <IntlProvider locale="en" messages={messages}>
      <FinalForm
        onSubmit={onSubmit}
        render={({ handleSubmit, invalid }) => (
          <form onSubmit={handleSubmit}>
            <TextField name="title" />
            <TextField name="price" />
            <button type="submit" disabled={invalid}>
              Next
            </button>
            <MissingFieldsNote {...noteProps} />
          </form>
        )}
      />
    </IntlProvider>
  );

describe('errorFieldNames', () => {
  it('spells nested and list errors the way final-form names fields', () => {
    expect(
      errorFieldNames({
        title: 'Required',
        address: { city: 'Required', zip: undefined },
        contents: [undefined, 'Too long'],
      })
    ).toEqual(['title', 'address.city', 'contents[1]']);
  });

  it('gives nothing for no errors', () => {
    expect(errorFieldNames(undefined)).toEqual([]);
    expect(errorFieldNames({})).toEqual([]);
    expect(errorFieldNames({ title: undefined })).toEqual([]);
  });
});

describe('MissingFieldsNote (user friction #43)', () => {
  // jsdom has no layout; the jump uses these.
  beforeAll(() => {
    window.HTMLElement.prototype.scrollIntoView = jest.fn();
    window.HTMLElement.prototype.getClientRects = () => [{ width: 100, height: 40 }];
  });

  it('says how many fields still need attention under a greyed-out button', () => {
    renderForm(jest.fn());
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    expect(screen.getByText('2 fields still need your attention.')).toBeInTheDocument();
  });

  it('shows each field message and jumps to the first one, without sending the form', async () => {
    const onSubmit = jest.fn();
    renderForm(onSubmit);
    expect(screen.queryByText('title: Please fill this in')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Show me' }));

    expect(screen.getByText('title: Please fill this in')).toBeInTheDocument();
    expect(screen.getByText('price: Please fill this in')).toBeInTheDocument();
    const [titleBox] = screen.getAllByRole('textbox');
    await waitFor(() => expect(titleBox).toHaveFocus());
    expect(window.HTMLElement.prototype.scrollIntoView).toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('can wait until the person has started filling in the form', async () => {
    renderForm(jest.fn(), { afterStart: true });
    expect(screen.queryByRole('button', { name: 'Show me' })).not.toBeInTheDocument();
    const [titleBox] = screen.getAllByRole('textbox');
    await userEvent.type(titleBox, 'C');
    expect(screen.getByText('One field still needs your attention.')).toBeInTheDocument();
  });

  it('counts down and goes away once everything is filled in', async () => {
    renderForm(jest.fn());
    const [titleBox, priceBox] = screen.getAllByRole('textbox');
    await userEvent.type(titleBox, 'Cape');
    expect(screen.getByText('One field still needs your attention.')).toBeInTheDocument();
    await userEvent.type(priceBox, '10');
    expect(screen.queryByRole('button', { name: 'Show me' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
  });
});
