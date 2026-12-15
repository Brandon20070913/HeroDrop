import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import messages from '../../translations/en.json';

import GrandOpeningTermsPage from './GrandOpeningTermsPage';

// The offer as it is on the site, with a last day far away so this test does not expire
jest.mock('../../config/heroDropPromo', () => ({
  on: true,
  code: 'GRANDOPENING',
  percentOff: 10,
  maxDiscountInCents: 4000,
  endDate: '2999-07-31',
  timeZone: 'America/Los_Angeles',
}));

const { screen, act, within } = testingLibrary;

// The header loads parts of itself a moment later, so the render waits for that
const renderPage = async () => {
  await act(async () => {
    render(<GrandOpeningTermsPage />, { messages });
  });
};

describe('GrandOpeningTermsPage', () => {
  it('lists the terms with the numbers and the last day from the settings', async () => {
    await renderPage();

    expect(
      screen.getByRole('heading', { level: 1, name: 'Grand opening offer' })
    ).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'The terms' });
    const terms = within(list)
      .getAllByRole('listitem')
      .map(item => item.textContent);
    expect(terms).toEqual(
      expect.arrayContaining([
        'First purchase only: it works on your first order on CapeSwap.',
        'One per buyer.',
        '10% off the item price, up to $40. Shipping is not discounted.',
        'Ends July 31, 2999, at the end of the day, US Pacific time.',
        'Use code GRANDOPENING at checkout.',
        // User friction Q6: every kind of discount, as the server's one-discount rule
        "Can't be combined with other discounts (Gold, a creator code, or a seller's sale, code or bundle). An order gets one discount: whichever saves you more.",
      ])
    );
    expect(terms).toHaveLength(6);
    // No placeholder is left in the page
    expect(document.body.textContent).not.toMatch(/\[END DATE\]|TBD|\{/);
  });

  it('has a "Shop now" button while the offer is on', async () => {
    await renderPage();
    // The top bar above the header has its own "Shop now" link too
    const button = screen
      .getAllByRole('link', { name: 'Shop now' })
      .find(link => link.classList.contains('button'));
    expect(button).toHaveAttribute('href', '/s');
  });
});
