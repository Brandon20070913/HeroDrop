import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';

import messages from '../../../translations/en.json';
import ReportWindow from './ReportWindow';

const { act, screen, userEvent, waitFor } = testingLibrary;

const TX = '00000000-0000-4000-8000-0000000000f1';
const answer = body =>
  Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, ...body }) });

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-08T18:00:00Z'), advanceTimers: true });
});
afterEach(() => {
  jest.useRealTimers();
  delete window.fetch;
});

// The time left is a phrase inside the sentence, so the sentence is read as a whole
const leftText = () => document.querySelector('p.reportWindowLeft')?.textContent;

const renderWindow = (props = {}) =>
  render(
    <ReportWindow
      transactionId={TX}
      transactionRole="customer"
      lastTransition="transition/mark-delivered"
      deliveryMethod="shipping"
      metadata={{}}
      {...props}
    />,
    { messages }
  );

describe('Report window (fix #19) on the order page', () => {
  it('asks the buyer to tap "It arrived", then counts down from that moment', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    window.fetch = jest.fn(() => answer({ arrivedAt: '2026-12-08T18:00:00.000Z' }));
    renderWindow();
    expect(screen.getByRole('heading', { name: '3 days to report a problem' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'It arrived' }));
    await waitFor(() => expect(leftText()).toEqual('You have 3 days left to report a problem.'));
    expect(window.fetch.mock.calls[0][0]).toContain('/api/capeswap/order-arrived');
    expect(JSON.parse(window.fetch.mock.calls[0][1].body)).toEqual({ transactionId: TX });

    // 18 hours later, the minute timer shows the new time left
    act(() => {
      jest.advanceTimersByTime(18 * 60 * 60 * 1000);
    });
    expect(leftText()).toEqual('You have 2 days 6 hours left to report a problem.');
  });

  it('shows the day the window ended', () => {
    renderWindow({ metadata: { capeswapArrivedAt: '2026-12-01T12:00:00.000Z' } });
    expect(screen.getByText('Your 3 days to report a problem ended on Dec 4.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows nothing to the seller, for pickups, or once the order is received', () => {
    const { container: seller } = renderWindow({ transactionRole: 'provider' });
    expect(seller).toBeEmptyDOMElement();
    const { container: pickup } = renderWindow({ deliveryMethod: 'pickup' });
    expect(pickup).toBeEmptyDOMElement();
    const { container: received } = renderWindow({
      lastTransition: 'transition/mark-received',
    });
    expect(received).toBeEmptyDOMElement();
  });
});
