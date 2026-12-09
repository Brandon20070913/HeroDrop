import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import SalesReport from './SalesReport';

const { screen, userEvent } = testingLibrary;

describe('SalesReport (fix #35)', () => {
  it('offers this year and last year, and links to the tax answer', async () => {
    render(<SalesReport />);
    const buttons = await screen.findAllByRole('button', { name: 'HeroDrop.salesReport.download' });
    expect(buttons).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'HeroDrop.salesReport.taxLink' })).toHaveAttribute(
      'href',
      '/customer-service#tax-form'
    );
  });

  it('says so when the sales could not be read', async () => {
    const user = userEvent.setup();
    render(<SalesReport />);
    const [thisYear] = await screen.findAllByRole('button', {
      name: 'HeroDrop.salesReport.download',
    });
    await user.click(thisYear);
    expect(await screen.findByText('HeroDrop.salesReport.failed')).toBeInTheDocument();
  });
});
