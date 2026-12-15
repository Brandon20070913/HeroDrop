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
  // User friction Q7: the day the payout is sent, and "up to 10 business days" for the bank
  it('tells the seller when the payout is sent and how it works', () => {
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
        /^Your payout is sent about Dec 1[56], or sooner if the buyer marks it received\.$/
      )
    ).toBeInTheDocument();
    expect(screen.getByText(/or 14 days after you mark it shipped/)).toBeInTheDocument();
    expect(
      screen.getByText(
        /It usually reaches your bank within a few business days, and can take up to 10 business days\.$/
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/You'll be paid/)).toBeNull();
  });

  it('says the day a payout was sent, and promises no bank day', () => {
    render(
      <PayoutDate
        transactionRole="provider"
        lastTransition="transition/mark-received"
        transitions={[
          ...transitions,
          { transition: 'transition/mark-received', createdAt: new Date('2026-12-04T15:00:00Z') },
        ]}
      />,
      { messages }
    );
    expect(screen.getByText(/^Your payout was sent on Dec [34]\.$/)).toBeInTheDocument();
    expect(screen.getByText(/can take up to 10 business days/)).toBeInTheDocument();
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
