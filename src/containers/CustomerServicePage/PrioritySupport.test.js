/**
 * Trust rebuild (6-3): the Legend perk, Priority support on the Customer Service page.
 */
import React from 'react';
import '@testing-library/jest-dom';

import { createCurrentUser } from '../../util/testData';
import {
  renderWithProviders as render,
  testingLibrary,
  withTrustSwitches,
} from '../../util/testHelpers';
import en from '../../translations/en.json';

import PrioritySupport from './PrioritySupport';

const { screen } = testingLibrary;

const stateWith = rank => ({
  user: {
    currentUser: createCurrentUser('me', {
      profile: { firstName: 'M', lastName: 'C', metadata: rank ? { rank } : {} },
    }),
  },
});

const renderBox = rank =>
  render(<PrioritySupport email="help@example.com" />, {
    initialState: stateWith(rank),
    messages: en,
  });

describe('Priority support', () => {
  withTrustSwitches({ ranks: true });

  it('a Legend sees it, with an email marked as priority in its subject', () => {
    renderBox({ level: 'legend', seller: 'legend', buyer: 'rookie' });
    expect(screen.getByRole('heading', { name: 'Priority support' })).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Email priority support' });
    expect(link).toHaveAttribute(
      'href',
      `mailto:help@example.com?subject=${encodeURIComponent('[Priority] Help request')}`
    );
  });

  it('a Hero, a Rookie or a member with no rank does not', () => {
    [{ level: 'hero', seller: 'hero', buyer: 'rookie' }, { level: 'rookie' }, null].forEach(
      rank => {
        const { unmount } = renderBox(rank);
        expect(screen.queryByText('Priority support')).toBeNull();
        unmount();
      }
    );
  });
});

describe('Priority support with ranks switched off', () => {
  withTrustSwitches({ ranks: false });

  it('nobody sees it', () => {
    renderBox({ level: 'legend', seller: 'legend', buyer: 'rookie' });
    expect(screen.queryByText('Priority support')).toBeNull();
  });
});
