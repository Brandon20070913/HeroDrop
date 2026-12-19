import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import SalesReport from './SalesReport';

const { screen, userEvent } = testingLibrary;

// The component reads the seller's sales through dispatch: each test says what it answers
let mockDispatch = () => Promise.reject(new Error('no sdk'));
jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useDispatch: () => mockDispatch,
}));

const sale = (id, createdAt, steps) => ({
  id: { uuid: id },
  attributes: {
    createdAt: new Date(createdAt),
    transitions: steps.map(transition => ({ transition })),
    lineItems: [],
    payoutTotal: { amount: 1000, currency: 'USD' },
  },
  relationships: { listing: { data: { id: { uuid: `listing-${id}` } } } },
});
const COMPLETED = [
  'transition/confirm-payment',
  'transition/mark-delivered',
  'transition/complete',
];
const answer = txs => () => Promise.resolve({ txs, titles: {} });

describe('SalesReport (fix #35, fix round 3)', () => {
  beforeEach(() => {
    window.URL.createObjectURL = jest.fn(() => 'blob:x');
    window.URL.revokeObjectURL = jest.fn();
  });

  it('offers only the years that have a completed sale, and links to the tax answer', async () => {
    mockDispatch = answer([
      sale('a', '2026-03-02T15:00:00', COMPLETED),
      sale('b', '2026-05-02T15:00:00', COMPLETED),
      // Paid but never completed: no 2025 button
      sale('c', '2025-11-02T15:00:00', ['transition/confirm-payment']),
    ]);
    render(<SalesReport />);
    const buttons = await screen.findAllByRole('button', { name: 'HeroDrop.salesReport.download' });
    expect(buttons).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'HeroDrop.salesReport.taxLink' })).toHaveAttribute(
      'href',
      '/customer-service#tax-form'
    );
    const user = userEvent.setup();
    await user.click(buttons[0]);
    expect(await screen.findByText('HeroDrop.salesReport.done')).toBeInTheDocument();
  });

  it('offers no download, and says so, while there are no completed sales', async () => {
    mockDispatch = answer([sale('c', '2025-11-02T15:00:00', ['transition/confirm-payment'])]);
    render(<SalesReport />);
    expect(await screen.findByText('HeroDrop.salesReport.noneYet')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'HeroDrop.salesReport.download' })
    ).not.toBeInTheDocument();
  });

  it('says so when the sales could not be read, and can try again', async () => {
    mockDispatch = () => Promise.reject(new Error('down'));
    render(<SalesReport />);
    expect(await screen.findByText('HeroDrop.salesReport.failed')).toBeInTheDocument();
    mockDispatch = answer([sale('a', '2026-03-02T15:00:00', COMPLETED)]);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'HeroDrop.salesReport.retry' }));
    expect(
      await screen.findAllByRole('button', { name: 'HeroDrop.salesReport.download' })
    ).toHaveLength(1);
  });
});
