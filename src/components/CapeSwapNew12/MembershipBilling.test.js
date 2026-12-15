/**
 * CapeSwap new 12, feature 8: "Your billing" on the Premium page.
 */
import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import messages from '../../translations/en.json';
import MembershipBilling from './MembershipBilling';

const { screen, waitFor } = testingLibrary;

const on = {
  initialState: { capeswapNew12: { switches: { membershipBilling: true } } },
  messages,
};
const reply = body => ({ ok: true, status: 200, json: async () => body });

afterEach(() => {
  delete window.fetch;
});

describe('Your billing', () => {
  it('asks for nothing while off or signed out', () => {
    window.fetch = jest.fn();
    render(<MembershipBilling isSignedIn isMember />, { messages });
    render(<MembershipBilling isSignedIn={false} isMember />, on);
    expect(window.fetch).not.toHaveBeenCalled();
  });

  it('shows the renewal date, the price and past charges with receipts', async () => {
    window.fetch = jest.fn(async () =>
      reply({
        ok: true,
        found: true,
        memberships: [
          {
            name: 'Premium monthly',
            interval: 'month',
            amount: 1000,
            currency: 'USD',
            status: 'renews',
            renewsOn: '2027-01-14T12:00:00.000Z',
            endsOn: null,
          },
        ],
        charges: [
          {
            paidAt: '2026-12-14T12:00:00.000Z',
            amount: 1000,
            currency: 'USD',
            receiptUrl: 'https://invoice.stripe.com/i/x',
          },
        ],
      })
    );
    render(<MembershipBilling isSignedIn isMember />, on);
    expect(await screen.findByRole('heading', { name: 'Your billing' })).toBeInTheDocument();
    expect(screen.getByText('Premium monthly')).toBeInTheDocument();
    expect(screen.getByText(/\$10\.00 a month/)).toBeInTheDocument();
    expect(screen.getByText('Jan 14, 2027')).toBeInTheDocument();
    expect(screen.getByText(/Renews on/)).toHaveTextContent('Renews on Jan 14, 2027, for $10.00.');
    expect(screen.getByRole('cell', { name: 'Dec 14, 2026' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Receipt/ })).toHaveAttribute(
      'href',
      'https://invoice.stripe.com/i/x'
    );
    expect(window.fetch.mock.calls[0][0]).toContain('/api/capeswap/membership-billing');
  });

  it('says when a cancelled membership ends', async () => {
    window.fetch = jest.fn(async () =>
      reply({
        ok: true,
        found: true,
        memberships: [
          {
            name: 'Gold',
            interval: 'year',
            amount: 4900,
            currency: 'USD',
            status: 'ends',
            renewsOn: null,
            endsOn: '2027-03-01T12:00:00.000Z',
          },
        ],
        charges: [],
      })
    );
    render(<MembershipBilling isSignedIn isMember />, on);
    expect(await screen.findByText(/Cancelled\. It ends on/)).toHaveTextContent(
      "Cancelled. It ends on Mar 1, 2027 and won't renew."
    );
    expect(screen.getByText('No charges yet.')).toBeInTheDocument();
  });

  it('tells a member Stripe has nothing for them, and shows nothing to anyone else', async () => {
    window.fetch = jest.fn(async () =>
      reply({ ok: true, found: false, memberships: [], charges: [] })
    );
    render(<MembershipBilling isSignedIn isMember />, on);
    expect(
      await screen.findByText(/We couldn't find payments for this account's email/)
    ).toBeInTheDocument();

    const { container } = render(<MembershipBilling isSignedIn isMember={false} />, on);
    await waitFor(() => expect(window.fetch).toHaveBeenCalledTimes(2));
    expect(container).toBeEmptyDOMElement();
  });

  it('says so when it could not load', async () => {
    window.fetch = jest.fn(async () => ({
      ok: false,
      status: 502,
      json: async () => ({ ok: false, error: 'failed' }),
    }));
    render(<MembershipBilling isSignedIn isMember />, on);
    expect(await screen.findByRole('alert')).toHaveTextContent("Your billing couldn't load.");
  });
});
