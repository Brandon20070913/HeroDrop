import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';

import KlarnaChoice from './KlarnaChoice';

const { screen, act, userEvent } = testingLibrary;

// Klarna at checkout (CHECKOUT_KLARNA): "Card" or "Klarna", above the card form. In tests a
// message shows as its own name.

const KLARNA = { country: 'US', waitMinutes: 30 };

const choiceOf = props => (
  <KlarnaChoice
    klarna={KLARNA}
    formId="TestForm"
    country="US"
    checkoutPaymentMethod="card"
    onChange={jest.fn()}
    {...props}
  />
);

describe('KlarnaChoice', () => {
  it('draws nothing while Klarna is not a choice (the switch is off, or the order does not fit)', () => {
    const onChange = jest.fn();
    const { container } = render(choiceOf({ klarna: null, onChange }));
    expect(container).toBeEmptyDOMElement();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('offers a card and Klarna, as one group a keyboard and a screen reader can use', () => {
    render(choiceOf());
    expect(
      screen.getByRole('group', { name: 'HeroDrop.checkoutKlarna.heading' })
    ).toBeInTheDocument();
    const card = screen.getByRole('radio', { name: /HeroDrop\.checkoutKlarna\.card/ });
    const klarna = screen.getByRole('radio', { name: /HeroDrop\.checkoutKlarna\.klarna/ });
    expect(card).toBeChecked();
    expect(klarna).not.toBeChecked();
    expect(card.name).toBe(klarna.name);
    // What Klarna is, in a few words, before it is picked
    expect(screen.getByText('HeroDrop.checkoutKlarna.klarnaNote')).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.checkoutKlarna.next')).not.toBeInTheDocument();
  });

  it('tells the page which one was picked', async () => {
    const onChange = jest.fn();
    render(choiceOf({ onChange }));
    await act(async () => {
      await userEvent.click(screen.getByRole('radio', { name: /checkoutKlarna\.klarna/ }));
    });
    expect(onChange).toHaveBeenCalledWith('klarna');
  });

  it('says what happens next once Klarna is picked', () => {
    render(choiceOf({ checkoutPaymentMethod: 'klarna' }));
    expect(screen.getByRole('radio', { name: /checkoutKlarna\.klarna/ })).toBeChecked();
    expect(screen.getByRole('status')).toHaveTextContent('HeroDrop.checkoutKlarna.next');
  });

  it('shows before a country is picked', () => {
    render(choiceOf({ country: undefined }));
    expect(screen.getByText('HeroDrop.checkoutKlarna.heading')).toBeInTheDocument();
  });

  it('goes away for an address outside the US', () => {
    const onChange = jest.fn();
    const { container } = render(choiceOf({ country: 'CA', onChange }));
    expect(container).toBeEmptyDOMElement();
    // The card was picked, so nothing has to change
    expect(onChange).not.toHaveBeenCalled();
  });

  it('puts a buyer who had picked Klarna back on the card when the address leaves the US', () => {
    const onChange = jest.fn();
    const { container, rerender } = render(choiceOf({ checkoutPaymentMethod: 'klarna', onChange }));
    expect(onChange).not.toHaveBeenCalled();
    rerender(choiceOf({ checkoutPaymentMethod: 'klarna', country: 'CA', onChange }));
    expect(container).toBeEmptyDOMElement();
    expect(onChange).toHaveBeenCalledWith('card');
  });

  it('cannot be changed while a payment is on its way', () => {
    render(choiceOf({ disabled: true }));
    screen.getAllByRole('radio').forEach(radio => expect(radio).toBeDisabled());
  });
});
