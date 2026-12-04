import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import enMessages from '../../translations/en.json';

import StripeCardFields from './StripeCardFields';

const { screen } = testingLibrary;

// The real English texts, so the tests read like the page
const messages = Object.fromEntries(
  Object.entries(enMessages).filter(([key]) => key.startsWith('HeroDrop.payment.'))
);

const nameField = (
  <div>
    <label htmlFor="name">Card holder's name</label>
    <input id="name" type="text" />
  </div>
);

const renderFields = props =>
  render(<StripeCardFields formId="TestForm" fieldsRef={() => {}} {...props} />, { messages });

describe('StripeCardFields', () => {
  it('shows the "Credit card" heading and the line saying the payment is secure', () => {
    renderFields();

    expect(screen.getByRole('heading', { name: 'Credit card', level: 4 })).toBeInTheDocument();
    expect(
      screen.getByText('Your payment is secure. Card details are handled by Stripe.')
    ).toBeInTheDocument();
  });

  it('uses the heading level the page asks for', () => {
    renderFields({ headingAs: 'h2' });

    expect(screen.getByRole('heading', { name: 'Credit card', level: 2 })).toBeInTheDocument();
  });

  it("marks a place for each of Stripe's fields, in order, with a label pointing at it", () => {
    const { container } = renderFields();

    const places = [...container.querySelectorAll('[data-card-field]')];
    expect(places.map(place => place.getAttribute('data-card-field'))).toEqual([
      'number',
      'expiry',
      'cvc',
    ]);
    expect(places.map(place => place.id)).toEqual([
      'TestForm-card',
      'TestForm-card-expiry',
      'TestForm-card-cvc',
    ]);

    const labelOf = text => screen.getByText(text).closest('label');
    expect(labelOf('Card number')).toHaveAttribute('for', 'TestForm-card');
    expect(labelOf('Expiry date')).toHaveAttribute('for', 'TestForm-card-expiry');
    expect(labelOf('Security code')).toHaveAttribute('for', 'TestForm-card-cvc');
  });

  it('never draws a card number, expiry date or security code field of its own', () => {
    const { container } = renderFields();

    expect(container.querySelectorAll('input, textarea, select')).toHaveLength(0);
    // The marked places are left empty for Stripe
    container
      .querySelectorAll('[data-card-field]')
      .forEach(place => expect(place).toBeEmptyDOMElement());
  });

  it("shows the form's own cardholder name field first", () => {
    const { container } = renderFields({ nameField });

    const name = screen.getByRole('textbox', { name: "Card holder's name" });
    const number = container.querySelector('[data-card-field="number"]');
    expect(name.compareDocumentPosition(number) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // It is the only field this page draws itself
    expect(container.querySelectorAll('input')).toHaveLength(1);
  });

  it('gives the holder of the three places to the form', () => {
    const fieldsRef = jest.fn();
    renderFields({ fieldsRef });

    const holder = fieldsRef.mock.calls.find(([element]) => !!element)[0];
    expect(holder.querySelectorAll('[data-card-field]')).toHaveLength(3);
  });

  it('shows no message when nothing is wrong', () => {
    const { container } = renderFields({ errors: { number: null, expiry: null, cvc: null } });

    expect(screen.queryByText(/incomplete/)).not.toBeInTheDocument();
    container.querySelectorAll('[aria-live]').forEach(slot => expect(slot).toBeEmptyDOMElement());
  });

  it('shows a short message under the box that is wrong, and only there', () => {
    const { container } = renderFields({
      errors: { number: null, expiry: 'Your expiration date is incomplete.', cvc: null },
    });

    const message = screen.getByText('Your expiration date is incomplete.');
    const expiryBox = container.querySelector('[data-card-field="expiry"]').parentElement;
    const numberBox = container.querySelector('[data-card-field="number"]').parentElement;

    // The message sits in the same field as the expiry box, after it
    expect(expiryBox.parentElement).toContainElement(message);
    expect(
      expiryBox.compareDocumentPosition(message) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(numberBox.parentElement).not.toContainElement(message);

    // Screen readers are told when it appears
    expect(message.parentElement).toHaveAttribute('aria-live', 'polite');

    // Only that box gets the "something is wrong" look
    expect(expiryBox.className).not.toEqual(numberBox.className);
    expect(expiryBox.className).toContain(numberBox.className);
  });

  it('never changes the class of the place itself, where Stripe keeps its own class names', () => {
    const { container, rerender } = renderFields();
    const classBefore = container.querySelector('[data-card-field="number"]').className;

    rerender(
      <StripeCardFields
        formId="TestForm"
        fieldsRef={() => {}}
        errors={{ number: 'Your card number is incomplete.', expiry: null, cvc: null }}
      />
    );

    expect(screen.getByText('Your card number is incomplete.')).toBeInTheDocument();
    expect(container.querySelector('[data-card-field="number"]').className).toBe(classBefore);
  });
});
