/**
 * Price Check (Build 5, PRICE_CHECK): "Price it right" on the price step of the sell form.
 * Every sale here is made up for the test only.
 */
import React from 'react';
import '@testing-library/jest-dom';

import { fakeIntl } from '../../../../util/testData';
import {
  renderWithProviders as render,
  testingLibrary,
  withTrustSwitches,
} from '../../../../util/testHelpers';
import messages from '../../../../translations/en.json';
import { clearPriceCheckForTests } from '../../../../util/capeswapPriceCheck';
import { clearRecentSalesForTests } from '../../../../util/capeswapRecentSales';

import EditListingPricingAndStockForm from './EditListingPricingAndStockForm';
import PriceItRight from './PriceItRight';

const { screen, userEvent, waitFor, within } = testingLibrary;

const LISTING_ID = '00000000-0000-4000-8000-0000000000a1';
const BOX = 'capeswap-price-it-right';
const YOUR_PRICE = 'capeswap-price-it-right-your-price';

const switchIs = on => ({
  messages,
  initialState: { capeswapBuying: { switches: { buyerPriceCheck: on } } },
});
const ON = switchIs(true);
const OFF = switchIs(false);

// Words the site never says about an item or a seller
const BANNED = /authentic|verified|official|licensed|guaranteed real/i;

const SALES = [
  { soldOn: '2026-12-01', amount: 5500, facts: { condition: 'very-good' } },
  { soldOn: '2026-11-20', amount: 4800, facts: { condition: 'like-new' } },
  { soldOn: '2026-11-02', amount: 4000, facts: {} },
  { soldOn: '2026-10-15', amount: 4600, facts: { condition: 'very-good' } },
  { soldOn: '2026-09-30', amount: 5200, facts: { condition: 'good' } },
];

// What the server answers (server/api/capeswapPriceCheck.js)
const answerOf = changes => ({
  ok: true,
  available: true,
  matched: true,
  graded: false,
  days: 365,
  compare: null,
  lastSold: [],
  suggested: null,
  active: null,
  retail: null,
  history: [],
  hearts: null,
  ...changes,
});

const NO_KEY = answerOf({ matched: false });
const TWO_SALES = answerOf({
  lastSold: SALES.slice(0, 2),
  active: { count: 2, lowest: 4500, search: { keywords: 'saga 1' } },
});
const FOUR_SALES = answerOf({
  compare: { count: 4, middle: 4800, low: 4000, high: 5500, from: '2026-10-15', to: '2026-12-01' },
  lastSold: SALES.slice(0, 4),
});
const SIX_SALES = answerOf({
  compare: { count: 6, middle: 4800, low: 4000, high: 5500, from: '2026-08-03', to: '2026-12-01' },
  lastSold: SALES,
  suggested: { low: 4600, high: 5200, count: 6 },
  active: { count: 1, lowest: 5000, search: { keywords: 'saga 1' } },
});

const serverAnswers = (body, ok = true) => {
  window.fetch = jest.fn(() => Promise.resolve({ ok, json: () => Promise.resolve(body) }));
};

const realFetch = window.fetch;
afterEach(() => {
  window.fetch = realFetch;
  clearPriceCheckForTests();
  clearRecentSalesForTests();
});

describe('PriceItRight (Price Check, Build 5)', () => {
  it('shows nothing and asks nothing while the switch is off', async () => {
    serverAnswers(SIX_SALES);
    const { container } = render(<PriceItRight listingId={LISTING_ID} priceCents={4800} />, OFF);
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(container).toBeEmptyDOMElement();
    expect(window.fetch).not.toHaveBeenCalled();
  });

  it('shows nothing without a listing to ask about', async () => {
    serverAnswers(SIX_SALES);
    const { container } = render(<PriceItRight priceCents={4800} />, ON);
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(container).toBeEmptyDOMElement();
    expect(window.fetch).not.toHaveBeenCalled();
  });

  it('holds its place with only its title while the answer is on its way', async () => {
    let answer;
    window.fetch = jest.fn(
      () =>
        new Promise(resolve => {
          answer = () => resolve({ ok: true, json: () => Promise.resolve(SIX_SALES) });
        })
    );
    render(<PriceItRight listingId={LISTING_ID} priceCents={4800} />, ON);
    const box = screen.getByRole('region', { name: 'Price it right' });
    expect(box).toHaveAttribute('aria-busy', 'true');
    expect(box).toHaveTextContent(/^Price it right$/);
    expect(window.fetch.mock.calls[0][0]).toContain(`price-check?listingId=${LISTING_ID}`);
    answer();
    await waitFor(() => expect(box).toHaveAttribute('aria-busy', 'false'));
    expect(box).toHaveTextContent('Suggested range');
  });

  it('says where to give the answers when the listing does not say which item it is', async () => {
    serverAnswers(NO_KEY);
    render(<PriceItRight listingId={LISTING_ID} priceCents={4800} />, ON);
    const box = screen.getByTestId(BOX);
    await waitFor(() => expect(box).toHaveTextContent('What is this item?'));
    expect(within(box).getByRole('heading', { name: 'Price it right' })).toBeInTheDocument();
    // The title and that one line only
    expect(box).toHaveTextContent(
      /^Price it rightAnswer “What is this item\?” on the first step, with the item or set number\. Then sales of the same item show here\.$/
    );
    expect(box).not.toHaveTextContent(BANNED);
  });

  it('does not send the seller to answers a category does not have (clothing, props, bundles)', async () => {
    serverAnswers(answerOf({ matched: false, canMatch: false }));
    render(<PriceItRight listingId={LISTING_ID} priceCents={4800} />, ON);
    const box = screen.getByTestId(BOX);
    await waitFor(() =>
      expect(box).toHaveTextContent(/^Price it rightNot enough CapeSwap sales yet to compare\.$/)
    );
    expect(box).not.toHaveTextContent('What is this item?');
  });

  it('with fewer than 3 sales: "Not enough", and still the last sales and the others for sale', async () => {
    serverAnswers(TWO_SALES);
    render(<PriceItRight listingId={LISTING_ID} priceCents={4800} />, ON);
    const box = screen.getByTestId(BOX);
    await waitFor(() => expect(box).toHaveTextContent('Not enough CapeSwap sales yet to compare.'));
    expect(box).toHaveTextContent('From completed CapeSwap sales of the same item');
    // No numbers to compare with, no range and nothing about the typed price
    expect(screen.queryByTestId('capeswap-price-check-stats')).toBeNull();
    expect(screen.queryByTestId(YOUR_PRICE)).toBeNull();
    expect(box).not.toHaveTextContent(/Suggested range|A range is suggested|Your price is/);
    // The real sales there are
    const lastSold = screen.getByTestId('capeswap-price-check-last-sold');
    expect(within(lastSold).getByRole('heading', { level: 4 })).toHaveTextContent(
      'Last sold on CapeSwap'
    );
    const rows = within(lastSold).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('$55 · Very Good · Dec 1, 2026');
    // The same item for sale now, with a normal link to the search
    const active = screen.getByTestId('capeswap-price-check-active');
    expect(active).toHaveTextContent('2 other listings, from $45');
    expect(within(active).getByRole('link', { name: 'See them' })).toHaveAttribute(
      'href',
      '/s?keywords=saga+1'
    );
    expect(box).toHaveTextContent('Based on CapeSwap sales. Not an appraisal.');
    expect(box).not.toHaveTextContent(BANNED);
  });

  it('with 3 or 4 sales: the numbers and "once there are 5 sales", and no suggested range', async () => {
    serverAnswers(FOUR_SALES);
    render(<PriceItRight listingId={LISTING_ID} priceCents={4800} />, ON);
    const box = screen.getByTestId(BOX);
    await waitFor(() =>
      expect(box).toHaveTextContent('A range is suggested once there are 5 sales.')
    );
    const stats = screen.getByTestId('capeswap-price-check-stats');
    expect(stats).toHaveTextContent('Middle price $48 · Low $40 · High $55');
    expect(stats).toHaveTextContent('4 CapeSwap sales, Oct 2026 to Dec 2026');
    expect(box).not.toHaveTextContent('Suggested range');
    expect(screen.queryByTestId('capeswap-price-it-right-suggested')).toBeNull();
    expect(box).not.toHaveTextContent('Not enough CapeSwap sales');
    expect(screen.getByTestId('capeswap-price-check-last-sold')).toBeInTheDocument();
    expect(box).not.toHaveTextContent(BANNED);
  });

  it('never makes a range of its own: 5 sales without the server’s range show none', async () => {
    serverAnswers(
      answerOf({
        compare: {
          count: 5,
          middle: 4800,
          low: 4000,
          high: 5500,
          from: '2026-09-30',
          to: '2026-12-01',
        },
        lastSold: SALES,
        suggested: null,
      })
    );
    render(<PriceItRight listingId={LISTING_ID} priceCents={4800} />, ON);
    const box = screen.getByTestId(BOX);
    await waitFor(() => expect(screen.getByTestId('capeswap-price-check-stats')).toBeVisible());
    expect(box).not.toHaveTextContent('Suggested range');
    expect(screen.queryByTestId('capeswap-price-it-right-suggested')).toBeNull();
  });

  it('with 5 or more sales: the suggested range the server sent', async () => {
    serverAnswers(SIX_SALES);
    render(<PriceItRight listingId={LISTING_ID} priceCents={4800} />, ON);
    const box = screen.getByTestId(BOX);
    await waitFor(() =>
      expect(screen.getByTestId('capeswap-price-it-right-suggested')).toHaveTextContent(
        /^Suggested range: \$46 to \$52, from 6 sales\.$/
      )
    );
    expect(box).not.toHaveTextContent('A range is suggested once');
    expect(box).not.toHaveTextContent('Not enough CapeSwap sales');
    expect(screen.getByTestId('capeswap-price-check-stats')).toHaveTextContent(
      'Middle price $48 · Low $40 · High $55'
    );
    expect(
      within(screen.getByTestId('capeswap-price-check-last-sold')).getAllByRole('listitem')
    ).toHaveLength(5);
    expect(screen.getByTestId('capeswap-price-check-active')).toHaveTextContent(
      '1 other listing, at $50'
    );
    expect(within(box).getByRole('link', { name: 'How Price Check works' })).toHaveAttribute(
      'href',
      expect.stringContaining('#price-check')
    );
    expect(box).not.toHaveTextContent(BANNED);
  });

  it('says how the typed price compares, and nothing without a price', async () => {
    serverAnswers(SIX_SALES);
    const { rerender } = render(<PriceItRight listingId={LISTING_ID} priceCents={null} />, ON);
    // The line is there and empty, so a screen reader hears it change
    const line = await screen.findByTestId(YOUR_PRICE);
    expect(line).toHaveAttribute('aria-live', 'polite');
    expect(line).toBeEmptyDOMElement();
    expect(screen.getByTestId(BOX)).not.toHaveTextContent('Your price is');

    // The middle price is $48: within 10% either way is "in line"
    rerender(<PriceItRight listingId={LISTING_ID} priceCents={4000} />);
    expect(line).toHaveTextContent(/^Your price is below recent sales\.$/);
    rerender(<PriceItRight listingId={LISTING_ID} priceCents={4800} />);
    expect(line).toHaveTextContent(/^Your price is in line with recent sales\.$/);
    rerender(<PriceItRight listingId={LISTING_ID} priceCents={5280} />);
    expect(line).toHaveTextContent(/^Your price is in line with recent sales\.$/);
    rerender(<PriceItRight listingId={LISTING_ID} priceCents={6000} />);
    expect(line).toHaveTextContent(/^Your price is above recent sales\.$/);
    expect(screen.getByTestId(BOX)).not.toHaveTextContent(BANNED);

    // The field emptied again, or something that is not a price
    rerender(<PriceItRight listingId={LISTING_ID} priceCents={NaN} />);
    expect(line).toBeEmptyDOMElement();
    rerender(<PriceItRight listingId={LISTING_ID} priceCents={0} />);
    expect(line).toBeEmptyDOMElement();
    // Asked once, however often the price changes
    expect(window.fetch).toHaveBeenCalledTimes(1);
  });

  it('shows nothing when the server has nothing to say', async () => {
    serverAnswers({ ok: true, available: false });
    const { container, unmount } = render(
      <PriceItRight listingId={LISTING_ID} priceCents={4800} />,
      ON
    );
    await waitFor(() => expect(container).toBeEmptyDOMElement());
    unmount();
    clearPriceCheckForTests();

    // The server failed, or the build is off there
    serverAnswers({ ok: false, error: 'not-found' }, false);
    const again = render(<PriceItRight listingId={LISTING_ID} priceCents={4800} />, ON);
    await waitFor(() => expect(again.container).toBeEmptyDOMElement());
  });

  it('never says a banned word, in any of its sentences', () => {
    const own = Object.keys(messages).filter(key => key.startsWith('HeroDrop.priceCheck.sell.'));
    expect(own.length).toBeGreaterThanOrEqual(9);
    own.forEach(key => expect(`${key}: ${messages[key]}`).not.toMatch(BANNED));
  });
});

describe('the price step with Price Check (Build 5)', () => {
  // The older 90-day hint under "You receive" is on, as on the site
  withTrustSwitches({ recentSales: true });

  const RECENT = {
    ok: true,
    available: true,
    count: 3,
    days: 90,
    sales: [],
    range: { low: 4000, high: 5500, count: 3, condition: 'very-good' },
  };

  const serverAnswersByAddress = () => {
    window.fetch = jest.fn(url => {
      const body = `${url}`.includes('/api/capeswap/price-check?')
        ? SIX_SALES
        : `${url}`.includes('/api/capeswap/recent-sales?')
        ? RECENT
        : null;
      return Promise.resolve({ ok: !!body, json: () => Promise.resolve(body) });
    });
  };
  const asked = part => window.fetch.mock.calls.some(([url]) => `${url}`.includes(part));

  const renderForm = options =>
    render(
      <EditListingPricingAndStockForm
        intl={fakeIntl}
        dispatch={() => null}
        onSubmit={v => v}
        marketplaceCurrency="USD"
        listingMinimumPriceSubUnits={0}
        unitType="item"
        listingType={{ listingType: 'sell-new-products', stockType: 'oneItem' }}
        saveActionMsg="Save price"
        updated={false}
        updateInProgress={false}
        disabled={false}
        ready={false}
        listingId={LISTING_ID}
      />,
      options
    );

  it('switch off: the step is as before, with the 90-day hint and no "Price it right"', async () => {
    serverAnswersByAddress();
    renderForm(OFF);
    expect(await screen.findByTestId('capeswap-recent-sales-hint')).toHaveTextContent(
      'In Very Good, this item sold for $40 to $55 on CapeSwap in the last 90 days (3 sales).'
    );
    expect(screen.queryByTestId(BOX)).toBeNull();
    expect(asked('price-check')).toBe(false);
  });

  it('switch on: "Price it right" under the price, before the money box, without the 90-day hint', async () => {
    const user = userEvent.setup();
    serverAnswersByAddress();
    renderForm(ON);
    const box = screen.getByTestId(BOX);
    const line = await screen.findByTestId(YOUR_PRICE);
    expect(asked(`price-check?listingId=${LISTING_ID}`)).toBe(true);
    // Under the price field and above "Buyers see one simple price ..."
    const priceField = screen.getByRole('textbox', { name: 'Price' });
    const feeNote = screen.getByText(/Buyers see one simple price/);
    expect(priceField.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(box.compareDocumentPosition(feeNote) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // One range on the step, not two
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(screen.queryByTestId('capeswap-recent-sales-hint')).toBeNull();
    expect(screen.getByTestId('capeswap-price-it-right-suggested')).toHaveTextContent(
      'Suggested range: $46 to $52, from 6 sales.'
    );

    // The line follows the price as it is typed
    expect(line).toBeEmptyDOMElement();
    await user.type(priceField, '48');
    await waitFor(() => expect(line).toHaveTextContent('Your price is in line with recent sales.'));
    await user.clear(priceField);
    await user.type(priceField, '70');
    await waitFor(() => expect(line).toHaveTextContent('Your price is above recent sales.'));
  });
});
