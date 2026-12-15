import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import messages from '../../translations/en.json';
import OneMoreDay from './OneMoreDay';

const { screen, userEvent, waitFor } = testingLibrary;

const TX = '00000000-0000-4000-8000-0000000000f1';
// Paid Thursday Dec 17: ship by Tue Dec 22
const transitions = [
  { transition: 'transition/confirm-payment', createdAt: new Date('2026-12-17T15:00:00Z') },
];
const props = (role, metadata = {}) => ({
  transactionId: { uuid: TX },
  transactionRole: role,
  transitions,
  protectedData: { deliveryMethod: 'shipping' },
  metadata,
});
const on = {
  initialState: { capeswapSellerReliability: { switches: { oneMoreDay: true } } },
  messages,
};

afterEach(() => {
  delete window.fetch;
  jest.useRealTimers();
});

describe('Seller reliability, Build 2: Need one more day?', () => {
  it('shows nothing while the build is off', () => {
    render(<OneMoreDay {...props('provider')} />, { messages });
    expect(screen.queryByText(/Ship by/)).not.toBeInTheDocument();
  });

  it('lets the seller add one business day, after showing the chat line', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-21T15:00:00Z'), doNotFake: ['setTimeout'] });
    const user = userEvent.setup({ advanceTimers: () => {} });
    window.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, shipBy: '2026-12-23', chatSent: true, emailSent: true }),
    }));
    render(<OneMoreDay {...props('provider')} />, on);
    expect(screen.getByText('Ship by Tue, Dec 22.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Need one more day?' }));
    expect(screen.getByText(/Move the ship-by date to Wed, Dec 23\?/)).toBeInTheDocument();
    expect(screen.getByText(/I need one more business day to ship this order/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add 1 business day' }));
    await waitFor(() =>
      expect(
        screen.getByText('You added one business day. Ship it by Wed, Dec 23.')
      ).toBeInTheDocument()
    );
    expect(JSON.parse(window.fetch.mock.calls[0][1].body)).toEqual({ transactionId: TX });
    expect(screen.queryByRole('button', { name: 'Need one more day?' })).not.toBeInTheDocument();
  });

  it('has no button once the ship-by date has passed', () => {
    jest.useFakeTimers({ now: new Date('2026-12-23T06:00:00Z') });
    render(<OneMoreDay {...props('provider')} />, on);
    expect(screen.getByText('Ship by Tue, Dec 22.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Need one more day?' })).not.toBeInTheDocument();
  });

  it('tells the buyer the new date and that their cancel right moved with it', () => {
    const { rerender } = render(<OneMoreDay {...props('customer')} />, on);
    expect(screen.queryByText(/ships by/)).not.toBeInTheDocument();
    rerender(<OneMoreDay {...props('customer', { capeswapShipBy: { extraDays: 1 } })} />);
    expect(
      screen.getByText(
        "The seller asked for one more business day. It now ships by Wed, Dec 23. If it hasn't shipped by then, you can ask CapeSwap to cancel it for a full refund."
      )
    ).toBeInTheDocument();
  });
});
