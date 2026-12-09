import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';

import messages from '../../../translations/en.json';
import PayoutDate from './PayoutDate';

const { screen } = testingLibrary;

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-09T18:00:00Z'), advanceTimers: true });
});
afterEach(() => {
  jest.useRealTimers();
});

const transitions = [
  { transition: 'transition/confirm-payment', createdAt: new Date('2026-12-01T15:00:00Z') },
  { transition: 'transition/mark-delivered', createdAt: new Date('2026-12-02T15:00:00Z') },
];

describe('Payout date (fix #29) on the sale page', () => {
  it('tells the seller when they will be paid and how it works', () => {
    render(
      <PayoutDate
        transactionRole="provider"
        lastTransition="transition/mark-delivered"
        transitions={transitions}
      />,
      { messages }
    );
    expect(screen.getByRole('heading', { name: 'Your payout' })).toBeInTheDocument();
    expect(
      screen.getByText(
        /^You'll be paid about Dec 1[78], or sooner if the buyer marks it received\.$/
      )
    ).toBeInTheDocument();
    expect(screen.getByText(/or 14 days after you mark it shipped/)).toBeInTheDocument();
    expect(screen.getByText(/about 2 business days to reach your bank/)).toBeInTheDocument();
  });

  it('shows nothing to the buyer', () => {
    const { container } = render(
      <PayoutDate
        transactionRole="customer"
        lastTransition="transition/mark-delivered"
        transitions={transitions}
      />,
      { messages }
    );
    expect(container).toBeEmptyDOMElement();
  });
});
