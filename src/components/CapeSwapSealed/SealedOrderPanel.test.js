import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import SealedOrderPanel from './SealedOrderPanel';

const { screen } = testingLibrary;

// An order whose claim CapeSwap or a timer already decided
const decidedOrder = claim => ({
  id: { uuid: '6b2782e7-bcc9-4f81-bb05-416f20661386' },
  type: 'transaction',
  attributes: {
    processName: 'default-purchase',
    processVersion: 9,
    lastTransition: 'transition/auto-complete',
    protectedData: {},
    metadata: { capeswapClaim: { reason: 'wrong-item', at: '2026-12-20T07:26:59Z', ...claim } },
  },
  listing: { attributes: { publicData: {} } },
});

const show = (claim, role) =>
  render(
    <SealedOrderPanel
      transaction={decidedOrder(claim)}
      transactionRole={role}
      onTransition={() => Promise.resolve({})}
    />
  );

// The test messages show each text's id
describe('SealedOrderPanel claim result', () => {
  it('tells the buyer why a swapped return was denied', () => {
    show({ outcome: 'lost', why: 'deny-swap' }, 'customer');
    expect(screen.getByText('CapeSwapSealed.result.title')).toBeInTheDocument();
    expect(screen.getByText('CapeSwapSealed.result.deny-swap.buyer')).toBeInTheDocument();
  });

  it('tells the seller their payout is released when the return was never shipped', () => {
    show({ outcome: 'lost', why: 'return-not-shipped' }, 'provider');
    expect(screen.getByText('CapeSwapSealed.result.return-not-shipped.seller')).toBeInTheDocument();
  });

  it('tells the buyer about a refund the timer sent', () => {
    show({ outcome: 'won', why: 'timer' }, 'customer');
    expect(screen.getByText('CapeSwapSealed.result.timer.buyer')).toBeInTheDocument();
  });

  it("names an admin's own decision by its outcome", () => {
    show({ outcome: 'won', why: 'refund-no-return' }, 'provider');
    expect(screen.getByText('CapeSwapSealed.result.refunded.seller')).toBeInTheDocument();
  });

  it('shows no result while the claim is open', () => {
    show({}, 'customer');
    expect(screen.queryByText('CapeSwapSealed.result.title')).not.toBeInTheDocument();
  });
});
