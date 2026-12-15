/**
 * Launch basics, Build 5: the seller's "You'll be paid about [date]" and the buyer's "Report a
 * problem by [date]" on orders that follow the new rules. While Build 5 is off, or for an order
 * on an older process version, the cards are the same as before.
 */
import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';

import messages from '../../../translations/en.json';
import PayoutDate from './PayoutDate';
import ReportWindow from './ReportWindow';

const { screen } = testingLibrary;

const TX = '00000000-0000-4000-8000-0000000000f1';
const ON = {
  capeswapLaunchBasics: {
    switches: { payoutAfterDelivery: true },
    settings: { payoutFromVersion: 3 },
  },
};
const OFF = {
  capeswapLaunchBasics: {
    switches: { payoutAfterDelivery: false },
    settings: { payoutFromVersion: null },
  },
};
const USPS = { capeswapTracking: { carrier: 'usps', number: '9400100000000000000000' } };
const steps = [
  { transition: 'transition/confirm-payment', createdAt: new Date('2027-03-01T14:00:00Z') },
  { transition: 'transition/mark-delivered', createdAt: new Date('2027-03-01T15:00:00Z') },
  {
    transition: 'transition/operator-mark-carrier-delivered',
    createdAt: new Date('2027-03-04T15:00:00Z'),
  },
];

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2027-03-05T15:00:00Z'), advanceTimers: true });
});
afterEach(() => {
  jest.useRealTimers();
});

const payout = (props, initialState = ON) =>
  render(
    <PayoutDate
      transactionRole="provider"
      processName="default-purchase"
      processVersion={3}
      metadata={USPS}
      transitions={steps}
      {...props}
    />,
    { messages, initialState }
  );

const report = (props, initialState = ON) =>
  render(
    <ReportWindow
      transactionId={TX}
      transactionRole="customer"
      deliveryMethod="shipping"
      processName="default-purchase"
      processVersion={3}
      metadata={USPS}
      transitions={steps}
      {...props}
    />,
    { messages, initialState }
  );

describe("Build 5 on: the seller's payout card", () => {
  it("after delivery: the payout date, counted from the carrier's delivery", () => {
    payout({ lastTransition: 'transition/operator-mark-carrier-delivered' });
    expect(screen.getByText('Your payout is sent on Mar 7.')).toBeInTheDocument();
    expect(
      screen.getByText(
        /Tracking showed it delivered on Mar 4\. Unless the buyer reports a problem, your payout is sent on Mar 7/
      )
    ).toBeInTheDocument();
    // The tracking number links to the carrier's page
    const link = screen.getByRole('link', { name: '9400100000000000000000' });
    expect(link).toHaveAttribute('href', expect.stringContaining('usps.com'));
    expect(link).toHaveAttribute('target', '_blank');
  });

  it('on its way: an estimate, the rule, and the 14-day fallback', () => {
    payout({ lastTransition: 'transition/mark-delivered', transitions: steps.slice(0, 2) });
    expect(screen.getByText(/^Your payout is sent about Mar \d+\.$/)).toBeInTheDocument();
    // User friction Q7
    expect(screen.getByText(/can take up to 10 business days\.$/)).toBeInTheDocument();
    expect(
      screen.getByText(
        /3 days after tracking shows the order delivered.*14 days after you mark it shipped/
      )
    ).toBeInTheDocument();
    expect(screen.getByText(/counts on about 5 business days in the mail/)).toBeInTheDocument();
  });

  it('without tracking CapeSwap can follow: the 14-day timer, said plainly', () => {
    payout({
      lastTransition: 'transition/mark-delivered',
      transitions: steps.slice(0, 2),
      metadata: { capeswapTracking: { carrier: 'other', number: 'ABC12345678' } },
    });
    expect(screen.getByText(/can't follow this order's tracking/)).toBeInTheDocument();
    expect(screen.getByText(/Tracking: Another carrier ABC12345678/)).toBeInTheDocument();
  });

  it('an order on an older process version keeps the card of today', () => {
    payout({
      lastTransition: 'transition/mark-delivered',
      transitions: steps.slice(0, 2),
      processVersion: 2,
    });
    expect(
      screen.getByText(/or 14 days after you mark it shipped, whichever comes first/)
    ).toBeInTheDocument();
    expect(screen.queryByText(/after tracking shows/)).not.toBeInTheDocument();
  });
});

describe("Build 5 on: the buyer's report card", () => {
  it('after delivery: "Report a problem by" the exact end, with the time left', () => {
    report({ lastTransition: 'transition/operator-mark-carrier-delivered' });
    expect(document.querySelector('p.orderCardBig').textContent).toMatch(
      /^Report a problem by Mar 7, \d{1,2}:00 (AM|PM)\.$/
    );
    expect(
      screen.getByText(/Tracking showed it delivered on Mar 4\. You have/).textContent
    ).toContain('2 days left');
    expect(screen.queryByRole('button', { name: 'It arrived' })).not.toBeInTheDocument();
  });

  it('after delivery: says where to email the photos, with the order number', () => {
    report({ lastTransition: 'transition/operator-mark-carrier-delivered' });
    const email = screen.getByRole('link', { name: 'support@capeswap.com' });
    expect(email.getAttribute('href')).toMatch(/^mailto:support@capeswap\.com\?subject=Order%20/);
    expect(email.closest('p').textContent).toMatch(/with your order number, \S+\./);
  });

  it('on its way with tracking: no "It arrived" button, the window starts at delivery', () => {
    report({ lastTransition: 'transition/mark-delivered', transitions: steps.slice(0, 2) });
    expect(
      screen.getByText(/When tracking shows your order delivered, you'll have 3 days/)
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'It arrived' })).not.toBeInTheDocument();
  });

  it('on its way without tracking CapeSwap can follow: the "It arrived" card of today', () => {
    report({
      lastTransition: 'transition/mark-delivered',
      transitions: steps.slice(0, 2),
      metadata: {},
    });
    expect(screen.getByRole('button', { name: 'It arrived' })).toBeInTheDocument();
  });
});

describe('Build 5 off', () => {
  it('shows the cards of today, even on the new process version', () => {
    payout({ lastTransition: 'transition/mark-delivered', transitions: steps.slice(0, 2) }, OFF);
    expect(screen.queryByText(/after tracking shows/)).not.toBeInTheDocument();
    report({ lastTransition: 'transition/mark-delivered', transitions: steps.slice(0, 2) }, OFF);
    expect(screen.getByRole('button', { name: 'It arrived' })).toBeInTheDocument();
  });
});
