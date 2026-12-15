import React from 'react';
import '@testing-library/jest-dom';

import {
  OLD_TRUST_LOOK,
  renderWithProviders as render,
  testingLibrary,
  withTrustSwitches,
} from '../../util/testHelpers';
import { createUser } from '../../util/testData';
import messages from '../../translations/en.json';

import BadgeCard from './BadgeCard';

const { screen, userEvent, within } = testingLibrary;

// The badge card shows only while the Trusted Seller badge is on
withTrustSwitches(OLD_TRUST_LOOK);

const earnedSeller = badgeStyle => {
  const user = createUser('seller-1');
  user.attributes.profile.metadata = {
    sellerStatus: 'trusted-seller',
    successfulSales: 12,
    qualifyingSales: 12,
  };
  user.attributes.profile.publicData = badgeStyle ? { badgeStyle } : {};
  return user;
};

describe('BadgeCard: the badge styles', () => {
  it('shows Keeper for a seller who saved an old style, and saves the style picked by its ID', async () => {
    const user = userEvent.setup();
    const onPick = jest.fn(() => Promise.resolve());
    render(<BadgeCard user={earnedSeller('iron-man')} onPick={onPick} />, { messages });

    expect(screen.getByText('Trusted Seller badge · Keeper')).toBeInTheDocument();
    const picker = screen.getByRole('group', { name: 'Pick your mini hero' });
    expect(within(picker).getByRole('button', { name: 'Keeper' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    await user.click(within(picker).getByRole('button', { name: 'Airmail' }));
    expect(onPick).toHaveBeenCalledWith('airmail');
    expect(screen.getByText('Trusted Seller badge · Airmail')).toBeInTheDocument();
    expect(within(picker).getByRole('button', { name: 'Airmail' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('shows the drawing of the saved style in the big badge', () => {
    const { container } = render(
      <BadgeCard user={earnedSeller('longbox')} onPick={() => Promise.resolve()} />,
      { messages }
    );
    expect(screen.getByText('Trusted Seller badge · Longbox')).toBeInTheDocument();
    expect(container.querySelector('img').getAttribute('src')).toBe('badge-ace.svg');
  });
});
