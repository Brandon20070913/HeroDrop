import React, { useState } from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import messages from '../../translations/en.json';
import ShipAfterChoice from './ShipAfterChoice';
import ShipAfterNote from './ShipAfterNote';

const { screen, fireEvent } = testingLibrary;

// Holds the chosen day like the checkout page does
const Checkout = ({ onDay }) => {
  const [day, setDay] = useState(null);
  return (
    <ShipAfterChoice
      value={day}
      onChange={d => {
        setDay(d);
        onDay(d);
      }}
    />
  );
};

describe('Pick Your Arrival (12)', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('offers "Ship now" first, then a day that keeps inside the automatic cancel', () => {
    // Tuesday, Dec 8, 2026
    jest.useFakeTimers().setSystemTime(new Date('2026-12-08T15:00:00Z'));
    const onDay = jest.fn();
    render(<Checkout onDay={onDay} />, { messages });

    expect(screen.getByRole('group', { name: 'When should it ship?' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Ship now' })).toBeChecked();
    expect(screen.queryByLabelText('Ship after this day')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Ship after' }));
    expect(onDay).toHaveBeenLastCalledWith('2026-12-09');
    const dayInput = screen.getByLabelText('Ship after this day');
    expect(dayInput).toHaveAttribute('min', '2026-12-09');
    // Dec 16 + 3 business days is Mon, Dec 21: still before the cancel on Dec 22
    expect(dayInput).toHaveAttribute('max', '2026-12-16');
    expect(screen.getByText(/The seller ships it by Mon, Dec 14\./)).toBeInTheDocument();

    // A typed day past the limit moves to the latest one
    fireEvent.change(dayInput, { target: { value: '2026-12-22' } });
    expect(onDay).toHaveBeenLastCalledWith('2026-12-16');
    expect(screen.getByText(/The latest day you can pick is Wed, Dec 16\./)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Ship now' }));
    expect(onDay).toHaveBeenLastCalledWith(null);
  });

  it('shows nothing while switched off', () => {
    const { container } = render(<ShipAfterChoice value={null} onChange={() => {}} />, {
      messages,
      initialState: { capeswapFirsts: { switches: { pickArrival: false } } },
    });
    expect(container).toBeEmptyDOMElement();
  });

  it('tells the seller the day and the ship-by date on the order page', () => {
    const protectedData = { deliveryMethod: 'shipping', shipAfter: '2026-12-21' };
    const seller = render(
      <ShipAfterNote protectedData={protectedData} transactionRole="provider" />,
      { messages }
    );
    expect(seller.container.textContent).toBe(
      'Buyer asked you to ship after Mon, Dec 21. Ship it by Thu, Dec 24.'
    );
    const buyer = render(
      <ShipAfterNote protectedData={protectedData} transactionRole="customer" />,
      { messages }
    );
    expect(buyer.container.textContent).toBe(
      'You asked the seller to ship after Mon, Dec 21. It ships by Thu, Dec 24.'
    );
    const none = render(<ShipAfterNote protectedData={{}} transactionRole="provider" />, {
      messages,
    });
    expect(none.container).toBeEmptyDOMElement();
    const off = render(<ShipAfterNote protectedData={protectedData} transactionRole="provider" />, {
      messages,
      initialState: { capeswapFirsts: { switches: { pickArrival: false } } },
    });
    expect(off.container).toBeEmptyDOMElement();
  });
});
