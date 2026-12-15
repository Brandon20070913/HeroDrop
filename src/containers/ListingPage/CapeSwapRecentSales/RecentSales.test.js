/**
 * Trust rebuild (1-7): "usually sells for" by the price, the "Recent sales on CapeSwap" table,
 * the hint on the price step and "What is this item?" on the sell form. Every sale here is made
 * up for the test only.
 */
import React from 'react';
import '@testing-library/jest-dom';
import { renderToString } from 'react-dom/server';
import { Form as FinalForm } from 'react-final-form';

import {
  renderWithProviders as render,
  testingLibrary,
  TestProvider,
  withTrustSwitches,
} from '../../../util/testHelpers';
import messages from '../../../translations/en.json';
import { useRecentSales, clearRecentSalesForTests } from '../../../util/capeswapRecentSales';

import RecentSalesLine from './RecentSalesLine';
import RecentSalesTable from './RecentSalesTable';
import RecentSalesHint from '../../EditListingPage/EditListingWizard/EditListingPricingAndStockPanel/RecentSalesHint';
import ItemDetailsFields from '../../EditListingPage/EditListingWizard/CapeSwapItemDetails/ItemDetailsFields';

const { screen, userEvent, waitFor, within } = testingLibrary;

const ANSWER = {
  count: 4,
  days: 90,
  sales: [
    { soldOn: '2026-12-01', amount: 5500, facts: { condition: 'very-good', box: 'sealed' } },
    {
      soldOn: '2026-11-20',
      amount: 31000,
      facts: { condition: 'like-new', gradingCompany: 'cgc', gradeScore: '9.8' },
    },
    { soldOn: '2026-11-02', amount: 4000, facts: { condition: 'very-good', box: 'opened' } },
    { soldOn: '2026-10-15', amount: 4800, facts: {} },
  ],
  range: { low: 4000, high: 5500, count: 3, condition: 'very-good' },
};

const COMIC = {
  categoryLevel1: 'comics',
  itemIdentity: { brand: 'Image', line: 'Saga' },
  itemNumber: '1',
};
const FIGURE = { categoryLevel1: 'action-figures', itemNumber: 'F1234' };

describe('recent sale prices on the listing page (1-7)', () => {
  withTrustSwitches({ recentSales: true });
  afterEach(() => {
    delete window.fetch;
    clearRecentSalesForTests();
  });

  it('shows "usually sells for" by the price, with a link to the table', () => {
    render(<RecentSalesLine recentSales={ANSWER} />, { messages });
    const line = screen.getByTestId('capeswap-recent-sales-line');
    expect(line).toHaveTextContent('Very Good usually sells for $40 to $55 · See 4 recent sales');
    expect(screen.getByRole('link', { name: 'See 4 recent sales' })).toHaveAttribute(
      'href',
      '#recent-sales'
    );
  });

  it('shows only the link without enough sales in this condition, and nothing without sales', () => {
    const { unmount } = render(<RecentSalesLine recentSales={{ ...ANSWER, range: null }} />, {
      messages,
    });
    expect(screen.getByTestId('capeswap-recent-sales-line')).toHaveTextContent(
      'See 4 recent sales'
    );
    expect(screen.queryByText(/usually sells for/)).not.toBeInTheDocument();
    unmount();
    render(<RecentSalesLine recentSales={{ count: 0, days: 90, sales: [], range: null }} />, {
      messages,
    });
    expect(screen.queryByTestId('capeswap-recent-sales-line')).not.toBeInTheDocument();
  });

  it('shows the table: date sold, condition, box and price, newest first', () => {
    render(<RecentSalesTable recentSales={ANSWER} publicData={FIGURE} />, { messages });
    const section = screen.getByRole('region', { name: 'Recent sales on CapeSwap' });
    expect(section).toHaveAttribute('id', 'recent-sales');
    expect(section).toHaveTextContent('4 sales of the same item in the last 90 days.');
    const rows = within(section).getAllByRole('row');
    expect(rows[0]).toHaveTextContent('Date soldConditionBoxPrice');
    expect(rows[1]).toHaveTextContent('Dec 1, 2026Very GoodSealed$55');
    expect(rows[2]).toHaveTextContent('Nov 20, 2026CGC 9.8Not given$310');
    expect(rows[3]).toHaveTextContent('Nov 2, 2026Very GoodOpened$40');
    expect(rows[4]).toHaveTextContent('Oct 15, 2026Not givenNot given$48');
    expect(section).toHaveTextContent(
      'Only completed orders count. Cancelled and refunded orders are left out.'
    );
    // Nobody who sold or bought
    expect(section).not.toHaveTextContent(/seller:|buyer/i);
  });

  it('leaves the Box column out for a comic, which has no box', () => {
    render(<RecentSalesTable recentSales={ANSWER} publicData={COMIC} />, { messages });
    const section = screen.getByRole('region', { name: 'Recent sales on CapeSwap' });
    expect(section).toHaveTextContent('Matched on what the seller entered: Image · Saga · #1');
    const rows = within(section).getAllByRole('row');
    expect(rows[0]).toHaveTextContent(/^Date soldConditionPrice$/);
    expect(within(section).getAllByRole('columnheader')).toHaveLength(3);
    expect(rows[1]).toHaveTextContent(/^Dec 1, 2026Very Good\$55$/);
    expect(section).not.toHaveTextContent('Sealed');
  });

  it('hides the whole table with fewer than 3 sales', () => {
    render(
      <RecentSalesTable
        recentSales={{ count: 0, days: 90, sales: [], range: null }}
        publicData={COMIC}
      />,
      { messages }
    );
    expect(screen.queryByTestId('capeswap-recent-sales')).not.toBeInTheDocument();
  });

  const Both = ({ listingId }) => {
    const recentSales = useRecentSales(listingId);
    return (
      <>
        <RecentSalesLine recentSales={recentSales} />
        <RecentSalesTable recentSales={recentSales} publicData={COMIC} />
      </>
    );
  };

  it('asks the server once after the page is drawn, and nothing on the server', async () => {
    window.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ ok: true, available: true, ...ANSWER }),
      })
    );
    const html = renderToString(
      <TestProvider messages={messages}>
        <Both listingId="listing-1" />
      </TestProvider>
    );
    expect(html).not.toMatch(/Recent sales|usually sells/);
    render(<Both listingId="listing-1" />, { messages });
    await waitFor(() =>
      expect(screen.getByTestId('capeswap-recent-sales-line')).toBeInTheDocument()
    );
    expect(screen.getByTestId('capeswap-recent-sales')).toBeInTheDocument();
    expect(window.fetch).toHaveBeenCalledTimes(1);
    expect(window.fetch.mock.calls[0][0]).toMatch(
      /\/api\/capeswap\/recent-sales\?listingId=listing-1$/
    );
  });

  describe('while the switch is off', () => {
    withTrustSwitches({ recentSales: false });

    it('asks nothing and shows nothing', async () => {
      window.fetch = jest.fn();
      render(<Both listingId="listing-2" />, { messages });
      await new Promise(resolve => setTimeout(resolve, 10));
      expect(window.fetch).not.toHaveBeenCalled();
      expect(screen.queryByTestId('capeswap-recent-sales')).not.toBeInTheDocument();
    });
  });
});

describe('the recent sales hint on the price step (1-7 in 4-4)', () => {
  withTrustSwitches({ recentSales: true });

  it('shows the same range as the listing page', () => {
    render(<RecentSalesHint recentSales={ANSWER} />, { messages });
    expect(screen.getByTestId('capeswap-recent-sales-hint')).toHaveTextContent(
      'In Very Good, this item sold for $40 to $55 on CapeSwap in the last 90 days (3 sales).'
    );
  });

  it('shows a graded range by its score band', () => {
    render(
      <RecentSalesHint
        recentSales={{
          ...ANSWER,
          range: {
            low: 30000,
            high: 32000,
            count: 3,
            condition: 'graded',
            band: 'grade-9-5-to-9-9',
          },
        }}
      />,
      { messages }
    );
    expect(screen.getByTestId('capeswap-recent-sales-hint')).toHaveTextContent(
      'In Graded 9.5 to 9.9, this item sold for $300 to $320'
    );
  });

  it('shows nothing until there is real data', () => {
    render(<RecentSalesHint recentSales={{ ...ANSWER, range: null }} />, { messages });
    expect(screen.queryByTestId('capeswap-recent-sales-hint')).not.toBeInTheDocument();
  });
});

describe('"What is this item?" on the sell form (1-7)', () => {
  withTrustSwitches({ recentSales: true });

  const Boxes = ({ categoryId }) => {
    const intl = { messages, formatMessage: ({ id }, values = {}) => fill(messages[id], values) };
    return (
      <FinalForm
        onSubmit={() => {}}
        render={({ handleSubmit }) => (
          <form onSubmit={handleSubmit}>
            <ItemDetailsFields formId="test" intl={intl} categoryId={categoryId} />
            <button type="submit">Save</button>
          </form>
        )}
      />
    );
  };
  const fill = (text, values) =>
    `${text}`.replace(/\{(\w+)\}/g, (all, key) => (key in values ? values[key] : all));

  it('asks a comic for publisher, series, issue number and variant', async () => {
    const user = userEvent.setup();
    render(<Boxes categoryId="comics" />, { messages });
    const group = screen.getByRole('group', { name: 'What is this item?' });
    expect(within(group).getByLabelText('Publisher')).toBeInTheDocument();
    expect(within(group).getByLabelText('Series')).toBeInTheDocument();
    expect(within(group).getByLabelText('Issue number')).toBeInTheDocument();
    expect(within(group).getByLabelText('Variant or printing (optional)')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText('Publisher is needed to find sales of the same item.')
    ).toBeInTheDocument();
  });

  it('asks a LEGO set for its set number only, and other categories nothing', () => {
    const { unmount } = render(<Boxes categoryId="lego-sets" />, { messages });
    const group = screen.getByRole('group', { name: 'What is this item?' });
    expect(within(group).getAllByRole('textbox')).toHaveLength(1);
    expect(within(group).getByLabelText('Set number')).toBeInTheDocument();
    unmount();
    render(<Boxes categoryId="apparel" />, { messages });
    expect(screen.queryByRole('group', { name: 'What is this item?' })).not.toBeInTheDocument();
  });
});
