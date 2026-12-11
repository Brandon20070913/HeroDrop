/**
 * Trust rebuild 3-3: the claim form asks "What went wrong?". The answer is saved with the claim,
 * and only "Not as described" counts against the seller's Truth Teller badge.
 */
import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import configCapeSwapTrust from '../../../config/configCapeSwapTrust';

import DisputeModal from './DisputeModal';

const { screen, userEvent, waitFor } = testingLibrary;

beforeAll(() => {
  const root = document.createElement('div');
  root.id = 'portal-root';
  document.body.appendChild(root);
});

const renderModal = onDisputeOrder =>
  render(
    <DisputeModal
      id="DisputeModal"
      isOpen
      onCloseModal={() => {}}
      onManageDisableScrolling={() => {}}
      onDisputeOrder={onDisputeOrder}
    />
  );

describe('Claim form: what went wrong', () => {
  it('shows the five reasons and waits for one before sending', async () => {
    const user = userEvent.setup();
    const sent = [];
    renderModal(values => {
      sent.push(values);
    });

    configCapeSwapTrust.claimReasons.forEach(reason => {
      expect(screen.getByLabelText(`HeroDrop.claimReason.${reason}`)).toBeInTheDocument();
    });
    const submit = screen.getByRole('button', { name: 'DisputeModal.submit' });

    await user.type(screen.getByLabelText('DisputeModal.label'), 'The cover has a tear');
    expect(submit).toBeDisabled();

    await user.click(screen.getByLabelText('HeroDrop.claimReason.not-as-described'));
    expect(submit).toBeEnabled();
    await user.click(submit);
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      disputeReason: 'The cover has a tear',
      disputeReasonType: 'not-as-described',
    });
  });

  it('asks nothing extra while the switch is off', () => {
    const before = configCapeSwapTrust.switches.claimReason;
    configCapeSwapTrust.switches.claimReason = false;
    try {
      renderModal(() => {});
      expect(screen.queryByText('HeroDrop.claimReason.title')).not.toBeInTheDocument();
    } finally {
      configCapeSwapTrust.switches.claimReason = before;
    }
  });

  // Trust rebuild 6-3
  it('offers "Fake or bootleg" only while its switch is on', () => {
    expect(configCapeSwapTrust.claimReasons).toContain('fake');
    const before = configCapeSwapTrust.switches.fakeClaimReason;
    configCapeSwapTrust.switches.fakeClaimReason = true;
    try {
      const { unmount } = renderModal(() => {});
      expect(screen.getByLabelText('HeroDrop.claimReason.fake')).toBeInTheDocument();
      unmount();
      configCapeSwapTrust.switches.fakeClaimReason = false;
      renderModal(() => {});
      expect(screen.queryByLabelText('HeroDrop.claimReason.fake')).not.toBeInTheDocument();
      expect(screen.getByLabelText('HeroDrop.claimReason.damaged')).toBeInTheDocument();
    } finally {
      configCapeSwapTrust.switches.fakeClaimReason = before;
    }
  });
});
