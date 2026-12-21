/**
 * CapeSwap anti-swap round 2, gap 5: Seller Protection in a few lines (home page). Off = nothing.
 */
import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import en from '../../translations/en.json';

import SellerProtectionBand from './SellerProtectionBand';

const { screen } = testingLibrary;

const stateWith = antiSwap => ({
  capeswapSealed: { sealed: { on: true, antiSwap } },
  capeswapLaunchBasics: { switches: { sellerProtection: true } },
});

describe('the Seller Protection band', () => {
  it('lists the three promises and links to Seller Protection while on', () => {
    render(<SellerProtectionBand />, { messages: en, initialState: stateWith(true) });
    expect(screen.getByText('You inspect every return before any refund.')).toBeInTheDocument();
    expect(
      screen.getByText('Swapped returns are denied, and scammers are banned.')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Optional: sell items of $150 or more to trusted buyers only.')
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'How Seller Protection works' })).toHaveAttribute(
      'href',
      '/seller-protection'
    );
    expect(document.body.textContent).not.toMatch(
      /authentic|verified|official|licensed|guaranteed real|marvel|star wars|disney|harry potter/i
    );
  });

  it('shows nothing while off', () => {
    render(<SellerProtectionBand />, { messages: en, initialState: stateWith(false) });
    expect(screen.queryByText('Seller Protection')).toBeNull();
  });
});
