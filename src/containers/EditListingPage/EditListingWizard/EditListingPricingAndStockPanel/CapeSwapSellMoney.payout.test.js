import React from 'react';
import '@testing-library/jest-dom';

import { types as sdkTypes } from '../../../../util/sdkLoader';
import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';

import { PayoutPreview } from './CapeSwapSellMoney';

const { screen, waitFor } = testingLibrary;
const { Money } = sdkTypes;

const LISTING = '00000000-0000-4000-8000-0000000000e1';

// What the server answers for $500.00 with a 5% fee and $6.00 shipping
const answerOf = changes => ({
  ok: true,
  currency: 'USD',
  payoutInCents: 48100,
  itemInCents: 50000,
  feeInCents: 2500,
  feePercent: 5,
  shippingInCents: 600,
  deliveryMethod: 'shipping',
  addsUp: true,
  ...changes,
});

let asked = [];
const serverAnswers = (body, ok = true) => {
  asked = [];
  window.fetch = url => {
    asked.push(url);
    return Promise.resolve({ ok, json: () => Promise.resolve(body) });
  };
};

describe('PayoutPreview (trust rebuild 4-4)', () => {
  const realFetch = window.fetch;
  afterEach(() => {
    window.fetch = realFetch;
  });

  it("shows what the seller receives, from the server's answer", async () => {
    serverAnswers(answerOf());
    render(<PayoutPreview listingId={LISTING} price={new Money(50000, 'USD')} />);
    expect(screen.getByText('HeroDrop.payout.working')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('HeroDrop.payout.youReceive')).toBeInTheDocument());
    expect(
      screen.getByText('HeroDrop.payout.detail HeroDrop.payout.plusShipping')
    ).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.payout.shippingLater')).toBeNull();
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain(`/api/capeswap/payout-preview?listingId=${LISTING}&price=50000`);
  });

  it('says shipping is added later before the delivery is set', async () => {
    serverAnswers(answerOf({ deliveryMethod: null, shippingInCents: 0, payoutInCents: 47500 }));
    render(<PayoutPreview listingId={LISTING} price={new Money(50000, 'USD')} />);
    await waitFor(() =>
      expect(screen.getByText('HeroDrop.payout.shippingLater')).toBeInTheDocument()
    );
    expect(screen.getByText('HeroDrop.payout.detail')).toBeInTheDocument();
  });

  it('says so when the server can not answer', async () => {
    serverAnswers({ ok: false, error: 'server' }, false);
    render(<PayoutPreview listingId={LISTING} price={new Money(50000, 'USD')} />);
    await waitFor(() => expect(screen.getByText('HeroDrop.payout.error')).toBeInTheDocument());
    expect(screen.queryByText('HeroDrop.payout.youReceive')).toBeNull();
  });

  it('never shows an answer for another price', async () => {
    serverAnswers(answerOf({ itemInCents: 40000 }));
    render(<PayoutPreview listingId={LISTING} price={new Money(50000, 'USD')} />);
    await waitFor(() => expect(screen.getByText('HeroDrop.payout.error')).toBeInTheDocument());
  });

  it('shows nothing and asks nothing without a price', async () => {
    serverAnswers(answerOf());
    const { container } = render(<PayoutPreview listingId={LISTING} price={null} />);
    expect(container).toBeEmptyDOMElement();
    await new Promise(resolve => setTimeout(resolve, 500));
    expect(asked).toHaveLength(0);
  });
});
