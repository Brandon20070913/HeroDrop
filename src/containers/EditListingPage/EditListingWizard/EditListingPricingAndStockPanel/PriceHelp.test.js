import React from 'react';
import '@testing-library/jest-dom';

import {
  renderWithProviders as render,
  testingLibrary,
  withTrustSwitches,
} from '../../../../util/testHelpers';
import { clearRecentSalesForTests } from '../../../../util/capeswapRecentSales';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import { postJson } from '../../../../util/capeswapOneTap';
import { useAiFeatures } from '../../../../util/capeswapAi';

import PriceHelp from './PriceHelp';

jest.mock('../../../../util/capeswapOneTap', () => ({
  ...jest.requireActual('../../../../util/capeswapOneTap'),
  postJson: jest.fn(),
}));
jest.mock('../../../../util/capeswapAi', () => ({
  ...jest.requireActual('../../../../util/capeswapAi'),
  useAiFeatures: jest.fn(),
}));
jest.mock('../../../../util/capeswapFirsts', () => ({
  ...jest.requireActual('../../../../util/capeswapFirsts'),
  useFirst: name => name === 'retailCheck',
}));

const { screen, userEvent } = testingLibrary;
const { Money } = sdkTypes;

const LISTING_ID = '6b1260f4-8d0a-428a-882c-74d44e1f5641';

const answerSales = sales => {
  window.fetch = jest.fn(() =>
    Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, sales }) })
  );
};

describe('PriceHelp (fix #37)', () => {
  // Its own sales line, as before recent sale prices (1-7)
  withTrustSwitches({ recentSales: false });
  const realFetch = window.fetch;
  afterEach(() => {
    window.fetch = realFetch;
    jest.clearAllMocks();
  });

  it('shows Retail Check while the seller types', async () => {
    useAiFeatures.mockReturnValue({});
    answerSales(null);
    render(
      <PriceHelp
        listingId={LISTING_ID}
        showRetail
        values={{
          price: new Money(27000, 'USD'),
          firstsRetailPrice: new Money(23500, 'USD'),
          firstsReleaseYear: `${new Date().getFullYear() - 2}`,
        }}
      />
    );
    expect(screen.getByRole('heading', { name: 'HeroDrop.priceHelp.title' })).toBeInTheDocument();
    expect(screen.getByText(/HeroDrop.firsts.retail.released/)).toBeInTheDocument();
    expect(screen.getByText(/HeroDrop.firsts.retail.above/)).toBeInTheDocument();
  });

  it('Retail Check shows only the first line for an old item, or over 300% above retail', () => {
    useAiFeatures.mockReturnValue({});
    answerSales(null);
    const { rerender } = render(
      <PriceHelp
        listingId={LISTING_ID}
        showRetail
        values={{
          price: new Money(50000, 'USD'),
          firstsRetailPrice: new Money(150, 'USD'),
          firstsReleaseYear: '1991',
        }}
      />
    );
    expect(screen.getByText(/HeroDrop.firsts.retail.released/)).toBeInTheDocument();
    expect(screen.queryByText(/HeroDrop.firsts.retail.above/)).toBeNull();
    rerender(
      <PriceHelp
        listingId={LISTING_ID}
        showRetail
        values={{
          price: new Money(50000, 'USD'),
          firstsRetailPrice: new Money(150, 'USD'),
        }}
      />
    );
    expect(screen.getByText(/HeroDrop.firsts.retail.releasedNoYear/)).toBeInTheDocument();
    expect(screen.queryByText(/HeroDrop.firsts.retail.above/)).toBeNull();
  });

  it('shows nothing without a retail price, sales or the AI', () => {
    useAiFeatures.mockReturnValue({});
    answerSales(null);
    const { container } = render(
      <PriceHelp listingId={LISTING_ID} showRetail values={{ price: new Money(2700, 'USD') }} />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('with 3 or more CapeSwap sales, shows those and no AI estimate', async () => {
    useAiFeatures.mockReturnValue({ priceEstimate: true });
    answerSales({ count: 4, lowCents: 4000, highCents: 5500, middleCents: 4800 });
    render(<PriceHelp listingId={LISTING_ID} showRetail={false} values={{}} />);
    expect(await screen.findByText('HeroDrop.priceHelp.sales')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.priceHelp.salesNote')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'HeroDrop.priceHelp.estimateButton' })).toBeNull();
    expect(window.fetch.mock.calls[0][0]).toContain(`price-help?listingId=${LISTING_ID}`);
  });

  it('otherwise the AI range on tap, with its label', async () => {
    const user = userEvent.setup();
    useAiFeatures.mockReturnValue({ priceEstimate: true });
    answerSales({ count: 1 });
    postJson.mockResolvedValue({ ok: true, estimate: { lowCents: 4000, highCents: 6000 } });
    render(<PriceHelp listingId={LISTING_ID} showRetail={false} values={{}} />);
    const button = await screen.findByRole('button', { name: 'HeroDrop.priceHelp.estimateButton' });
    await screen.findByText((_, el) => el?.getAttribute('role') === 'status' && !el.textContent);
    await user.click(button);
    expect(postJson).toHaveBeenCalledWith('/api/ai/price-estimate', { listingId: LISTING_ID });
    expect(await screen.findByText('HeroDrop.priceHelp.estimate')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.priceHelp.estimateLabel')).toBeInTheDocument();
  });

  it('says so when the AI is not sure', async () => {
    const user = userEvent.setup();
    useAiFeatures.mockReturnValue({ priceEstimate: true });
    answerSales(null);
    postJson.mockResolvedValue({ ok: true, estimate: null });
    render(<PriceHelp listingId={LISTING_ID} showRetail={false} values={{}} />);
    const button = await screen.findByRole('button', { name: 'HeroDrop.priceHelp.estimateButton' });
    await screen.findByText((_, el) => el?.getAttribute('role') === 'status' && !el.textContent);
    await user.click(button);
    expect(await screen.findByText('HeroDrop.priceHelp.estimateUnsure')).toBeInTheDocument();
  });
});

describe('PriceHelp with recent sale prices on (1-7)', () => {
  withTrustSwitches({ recentSales: true });
  const realFetch = window.fetch;
  afterEach(() => {
    window.fetch = realFetch;
    clearRecentSalesForTests();
    jest.clearAllMocks();
  });

  const answerRecent = range => {
    window.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({ ok: true, available: true, count: 3, days: 90, sales: [], range }),
      })
    );
  };

  it('leaves the sales to the hint under "You receive", and offers no AI range then', async () => {
    useAiFeatures.mockReturnValue({ priceEstimate: true });
    answerRecent({ low: 4000, high: 5500, count: 3, condition: 'very-good' });
    const { container } = render(
      <PriceHelp listingId={LISTING_ID} showRetail={false} values={{}} />
    );
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(window.fetch.mock.calls[0][0]).toContain(`recent-sales?listingId=${LISTING_ID}`);
    expect(window.fetch.mock.calls.some(([url]) => url.includes('price-help'))).toBe(false);
    expect(screen.queryByText('HeroDrop.priceHelp.sales')).toBeNull();
    expect(container).toBeEmptyDOMElement();
  });

  it('offers the AI range while there is no recent range', async () => {
    useAiFeatures.mockReturnValue({ priceEstimate: true });
    answerRecent(null);
    render(<PriceHelp listingId={LISTING_ID} showRetail={false} values={{}} />);
    expect(
      await screen.findByRole('button', { name: 'HeroDrop.priceHelp.estimateButton' })
    ).toBeInTheDocument();
  });
});
