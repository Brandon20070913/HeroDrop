/**
 * Launch basics, Build 3: the seller ID badge is "ID checked", and tapping it shows its one
 * sentence. Off = the badge as before.
 */
import React, { act } from 'react';
import '@testing-library/jest-dom';

import { createUser } from '../../util/testData';
import {
  getHostedConfiguration,
  renderWithProviders as render,
  testingLibrary,
  withTrustSwitches,
} from '../../util/testHelpers';
import en from '../../translations/en.json';
import configCapeSwapSellerHelp from '../../config/configCapeSwapSellerHelp';
import BadgeGuidePage from '../../containers/BadgeGuidePage/BadgeGuidePage';
import SellerHelpPage from '../../containers/SellerHelpPage/SellerHelpPage';

import { SellerBadgeRow, SellerBadgeRules } from './SellerTrust';

const { screen, userEvent } = testingLibrary;

const SENTENCE = 'This seller confirmed their identity with our payment partner.';
const EARNED = { earned: true, have: null, need: null, note: null };
const notEarned = (have, need, note) => ({ earned: false, have, need, note });

const sellerWith = idBadge =>
  createUser('seller-1', {
    createdAt: new Date(Date.UTC(2017, 4, 1)),
    profile: {
      displayName: 'vaultkid',
      metadata: {
        sellerTrust: {
          sales: 48,
          positivePercent: 98,
          positiveOf: 20,
          reviewCount: 19,
          shipDays: 1,
          shipOrders: 20,
          claims90: 0,
          newSeller: false,
          badges: {
            'fan-favorite': notEarned(19, 20, 'reviews'),
            'id-verified': idBadge,
            'on-patrol': EARNED,
            speedster: EARNED,
            'team-up': notEarned(2, 3, 'repeat-buyers'),
            'truth-teller': EARNED,
          },
        },
      },
    },
  });

const stateWith = idChecked => ({ capeswapLaunchBasics: { switches: { idChecked } } });

describe('Launch basics, Build 3: "ID checked"', () => {
  withTrustSwitches({
    sellerBadges: true,
    badgeGuide: true,
    retireTrustedSeller: true,
  });

  it('shows "ID checked", and tapping it shows the sentence under the badges', async () => {
    const user = userEvent.setup();
    render(<SellerBadgeRow user={sellerWith(EARNED)} />, {
      messages: en,
      initialState: stateWith(true),
    });
    const button = screen.getByRole('button', { name: /ID checked/ });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText(SENTENCE)).not.toBeVisible();
    expect(screen.queryByText(/Secret Identity|ID verified/)).toBeNull();

    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(SENTENCE)).toBeVisible();
    expect(button.getAttribute('aria-controls')).toBe(screen.getByText(SENTENCE).closest('p').id);

    await user.click(button);
    expect(screen.getByText(SENTENCE)).not.toBeVisible();
    // No Stripe name or logo anywhere
    expect(document.body.textContent).not.toMatch(/Stripe/);
    expect(document.querySelector('img')).toBeNull();
  });

  it('shows nothing for a seller without the badge', () => {
    render(<SellerBadgeRow user={sellerWith(notEarned(null, null, 'not-verified'))} />, {
      messages: en,
      initialState: stateWith(true),
    });
    expect(screen.queryByRole('button', { name: /ID checked/ })).toBeNull();
    expect(screen.queryByText(SENTENCE)).toBeNull();
  });

  it('explains it with the same sentence in the badge rules, and says nothing when not earned', () => {
    // The seller's own view: the badges not earned yet are listed too
    render(
      <SellerBadgeRules user={sellerWith(notEarned(null, null, 'not-verified'))} showProgress />,
      {
        messages: en,
        initialState: stateWith(true),
      }
    );
    expect(screen.getByText('ID checked')).toBeInTheDocument();
    expect(screen.getByText(SENTENCE)).toBeInTheDocument();
    expect(screen.queryByText(/Not verified yet|Secret Identity|ID verified|Stripe/)).toBeNull();
  });

  it('uses the same name and sentence on the badge guide and on Seller help', async () => {
    await act(async () => {
      render(<BadgeGuidePage />, {
        config: getHostedConfiguration(),
        messages: en,
        initialState: stateWith(true),
      });
    });
    expect(screen.getByText('ID checked')).toBeInTheDocument();
    expect(screen.getByText(SENTENCE)).toBeInTheDocument();
    expect(screen.queryByText(/Secret Identity/)).toBeNull();
  });

  it('swaps the badge line on Seller help', () => {
    render(<SellerHelpPage />, { messages: en, initialState: stateWith(true) });
    expect(screen.getByText(`ID checked: ${SENTENCE}`)).toBeInTheDocument();
    expect(screen.queryByText(configCapeSwapSellerHelp.idBadgeLine)).toBeNull();
  });

  it('is still called "ID checked" while Build 3 is off, without the tap and its sentence', () => {
    render(
      <>
        <SellerBadgeRow user={sellerWith(EARNED)} />
        <SellerHelpPage />
      </>,
      { messages: en, initialState: stateWith(false) }
    );
    expect(screen.getByText('ID checked')).toBeInTheDocument();
    expect(screen.queryByText(/Secret Identity|ID verified/)).toBeNull();
    expect(screen.queryByRole('button', { name: /ID checked/ })).toBeNull();
    expect(screen.queryByText(SENTENCE)).toBeNull();
    expect(screen.getByText(configCapeSwapSellerHelp.idBadgeLine)).toBeInTheDocument();
  });
});
