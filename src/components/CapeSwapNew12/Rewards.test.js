/**
 * CapeSwap new 12, feature 12: the member's rewards on the Premium page, the "Use my rewards"
 * choice at checkout, and the rewards line of an order breakdown.
 */
import React from 'react';
import '@testing-library/jest-dom';
import Decimal from 'decimal.js';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { types as sdkTypes } from '../../util/sdkLoader';
import { getProcess, TX_TRANSITION_ACTOR_CUSTOMER } from '../../transactions/transaction';
import messages from '../../translations/en.json';
import OrderBreakdown from '../OrderBreakdown/OrderBreakdown';
import RewardsBalance from './RewardsBalance';
import RewardsChoice from './RewardsChoice';

const { screen, fireEvent } = testingLibrary;
const { UUID, Money } = sdkTypes;

const on = { initialState: { capeswapNew12: { switches: { rewards: true } } }, messages };
const reply = body => ({ ok: true, status: 200, json: async () => body });
const balanceReply = balanceCents =>
  reply({
    ok: true,
    currency: 'USD',
    balanceCents,
    earnedThisMonthCents: 210,
    monthlyCapCents: 2500,
  });

afterEach(() => {
  delete window.fetch;
});

describe('Your CapeSwap Rewards (Premium page)', () => {
  it('switch off: asks for nothing and shows nothing', () => {
    window.fetch = jest.fn();
    const { container } = render(<RewardsBalance isSignedIn isPremiumMember />, { messages });
    expect(window.fetch).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });

  it('signed out: asks for nothing', () => {
    window.fetch = jest.fn();
    render(<RewardsBalance isSignedIn={false} isPremiumMember />, on);
    expect(window.fetch).not.toHaveBeenCalled();
  });

  it("shows a Premium member's balance, how to use it and this month against the cap", async () => {
    window.fetch = jest.fn(async () => balanceReply(1240));
    render(<RewardsBalance isSignedIn isPremiumMember />, on);
    expect(
      await screen.findByRole('heading', { name: 'Your CapeSwap Rewards' })
    ).toBeInTheDocument();
    expect(screen.getByText(/You have/).textContent).toBe('You have $12.40 in rewards.');
    expect(screen.getByText(/Use my rewards/)).toBeInTheDocument();
    expect(screen.getByText('Earned this month: $2.10 of $25.00.')).toBeInTheDocument();
    expect(window.fetch.mock.calls[0][0]).toMatch(/\/api\/capeswap\/rewards$/);
  });

  it('a former member sees rewards left to use; with none, nothing', async () => {
    window.fetch = jest.fn(async () => balanceReply(300));
    const first = render(<RewardsBalance isSignedIn isPremiumMember={false} />, on);
    expect(await screen.findByText(/You have/)).toBeInTheDocument();
    first.unmount();

    window.fetch = jest.fn(async () => balanceReply(0));
    const { container } = render(<RewardsBalance isSignedIn isPremiumMember={false} />, on);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(window.fetch).toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });

  it('says so when the balance could not be read', async () => {
    window.fetch = jest.fn(async () => ({ ok: false, status: 502, json: async () => ({}) }));
    render(<RewardsBalance isSignedIn isPremiumMember />, on);
    expect(await screen.findByRole('alert')).toHaveTextContent('Your rewards could not be loaded.');
  });
});

describe('Use my rewards (checkout)', () => {
  const choice = props =>
    render(
      <RewardsChoice
        id="rewards"
        balanceCents={1240}
        usedCents={0}
        checked={false}
        wanted={false}
        onChange={() => {}}
        {...props}
      />,
      { messages }
    );

  it('names the balance and asks the page for a new price when ticked', () => {
    const onChange = jest.fn();
    choice({ onChange });
    const box = screen.getByRole('checkbox', { name: /Use my rewards/ });
    expect(box.closest('label').textContent).toBe('Use my rewards ($12.40)');
    expect(box).not.toBeChecked();
    fireEvent.click(box);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('says what the price on the page takes off', () => {
    choice({ checked: true, wanted: true, usedCents: 1050 });
    expect(screen.getByRole('status')).toHaveTextContent(
      '$10.50 off this order. The rest stays for a later order.'
    );
  });

  it('says when nothing can come off this order', () => {
    choice({ checked: false, wanted: true, usedCents: 0 });
    expect(screen.getByRole('status')).toHaveTextContent(
      "Your rewards can't be used on this order."
    );
  });

  it('an order already requested keeps its rewards: the box is locked', () => {
    choice({ checked: true, wanted: false, usedCents: 300, locked: true });
    const box = screen.getByRole('checkbox', { name: /Use my rewards/ });
    expect(box.closest('label').textContent).toBe('Use my rewards ($3.00)');
    expect(box).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('$3.00 off this order.');
  });
});

describe('the rewards line of an order breakdown', () => {
  const line = (code, amount, includeFor, extra = {}) => ({
    code,
    includeFor,
    quantity: new Decimal(1),
    unitPrice: new Money(amount, 'USD'),
    lineTotal: new Money(amount, 'USD'),
    reversal: false,
    ...extra,
  });
  const both = ['customer', 'provider'];
  const sellerFee = {
    ...line('line-item/provider-commission', -1050, ['provider']),
    quantity: undefined,
    unitPrice: new Money(10500, 'USD'),
    percentage: new Decimal(-10),
  };
  const transaction = (lineItems, payin) => {
    const transitions = getProcess('default-purchase')?.transitions;
    const created = new Date(Date.UTC(2026, 11, 1));
    return {
      id: new UUID('rewards-transaction'),
      type: 'transaction',
      attributes: {
        processName: 'default-purchase',
        processVersion: 1,
        createdAt: created,
        lastTransitionedAt: created,
        lastTransition: transitions.REQUEST_PAYMENT,
        transitions: [
          {
            createdAt: created,
            by: TX_TRANSITION_ACTOR_CUSTOMER,
            transition: transitions.REQUEST_PAYMENT,
          },
        ],
        payinTotal: new Money(payin, 'USD'),
        payoutTotal: new Money(10250, 'USD'),
        lineItems,
        protectedData: {},
      },
    };
  };
  const rowsOf = container =>
    [...container.querySelectorAll('.lineItem, .lineItemTotal')].map(row =>
      [...row.children].map(c => c.textContent)
    );
  const renderAs = (userRole, tx) =>
    render(
      <OrderBreakdown
        userRole={userRole}
        currency="USD"
        marketplaceName="CapeSwap"
        transaction={tx}
        timeZone="Etc/UTC"
      />,
      { messages }
    );
  const plainLines = [
    line('line-item/item', 10500, both),
    line('line-item/shipping-fee', 800, both),
    sellerFee,
  ];
  const withRewards = [
    ...plainLines,
    line('line-item/capeswap-rewards', -310, ['customer'], {
      quantity: new Decimal(-1),
      unitPrice: new Money(310, 'USD'),
    }),
  ];

  it('the buyer sees "CapeSwap Rewards -$3.10" and pays $109.90', () => {
    const { container } = renderAs('customer', transaction(withRewards, 10990));
    const rows = rowsOf(container);
    expect(rows).toContainEqual(['CapeSwap Rewards', '-$3.10']);
    expect(rows[rows.length - 1][1]).toBe('$109.90');
  });

  it('the seller never sees it, and gets the same', () => {
    const { container } = renderAs('provider', transaction(withRewards, 10990));
    expect(container.textContent).not.toMatch(/Rewards/);
    const rows = rowsOf(container);
    expect(rows[rows.length - 1][1]).toBe('$102.50');
  });

  it('an order without the line shows exactly what it showed before', () => {
    const { container } = renderAs('customer', transaction(plainLines, 11300));
    expect(container.textContent).not.toMatch(/Rewards/);
    expect(container.textContent).not.toMatch(/capeswap-rewards/);
  });
});
