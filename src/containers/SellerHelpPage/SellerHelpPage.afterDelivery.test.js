/**
 * Launch basics, Build 5: while it is on, "How do I get paid?" on Seller help and the Customer
 * Service page says the payout is counted from delivery. Off = the answer of today.
 */
import React, { act } from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import en from '../../translations/en.json';
import configCapeSwapSellerHelp from '../../config/configCapeSwapSellerHelp';
import configHeroDropHelp from '../../config/configHeroDropHelp';
import CustomerServicePage from '../CustomerServicePage/CustomerServicePage';
import SellerHelpPage from './SellerHelpPage';

const { screen } = testingLibrary;

const stateWith = on => ({
  capeswapLaunchBasics: {
    switches: { payoutAfterDelivery: on },
    settings: { payoutFromVersion: on ? 3 : null },
  },
});
const [[sellerOld, sellerNew]] = Object.entries(configCapeSwapSellerHelp.afterDeliveryLines);
const [[helpOld, helpNew]] = Object.entries(configHeroDropHelp.afterDeliveryLines);

// The lines hold [links](...), shown as words: compare the words only
const words = line => line.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');

describe('Build 5: how sellers get paid, on the help pages', () => {
  it('the new lines say 3 days after delivery and keep the 14-day fallback', () => {
    [sellerNew, helpNew].forEach(line => {
      expect(line).toContain('3 days after tracking shows it delivered');
      expect(line).toContain("it's complete 14 days after the seller marks it shipped");
    });
    [sellerOld, helpOld].forEach(line =>
      expect(line).toContain('or 14 days after the seller marks it shipped, whichever comes first')
    );
  });

  it('Seller help shows the new line while Build 5 is on', () => {
    render(<SellerHelpPage />, { messages: en, initialState: stateWith(true) });
    expect(screen.getByText(words(sellerNew))).toBeInTheDocument();
    expect(screen.queryByText(words(sellerOld))).toBeNull();
    expect(
      screen.getByText(
        'Click "I\'ve shipped this order" on the sale page and add the carrier and tracking number.'
      )
    ).toBeInTheDocument();
  });

  it('Seller help keeps the line of today while Build 5 is off', () => {
    render(<SellerHelpPage />, { messages: en, initialState: stateWith(false) });
    expect(screen.getByText(words(sellerOld))).toBeInTheDocument();
    expect(screen.queryByText(words(sellerNew))).toBeNull();
  });

  it('the Customer Service page follows the switch too', async () => {
    let view;
    await act(async () => {
      view = render(<CustomerServicePage />, { initialState: stateWith(true) });
    });
    expect(view.container.textContent).toContain(words(helpNew));
    expect(view.container.textContent).not.toContain(words(helpOld));
  });
});
