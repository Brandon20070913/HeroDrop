/**
 * CapeSwap anti-swap round 2: on an order of $150 or more the claim form asks for the unboxing
 * video, and while the switch is on it says claim photos must be original.
 */
import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import en from '../../../translations/en.json';

import DisputeModal from './DisputeModal';

const { screen } = testingLibrary;

beforeAll(() => {
  const root = document.createElement('div');
  root.id = 'portal-root';
  document.body.appendChild(root);
});

const renderModal = props =>
  render(
    <DisputeModal
      id="DisputeModal"
      isOpen
      onCloseModal={() => {}}
      onManageDisableScrolling={() => {}}
      onDisputeOrder={() => {}}
      claimsOrder
      {...props}
    />,
    { messages: en }
  );

describe('Claim form, anti-swap round 2', () => {
  it('asks for the unboxing video on an order of $150 or more', () => {
    renderModal({ valueVideo: true, antiSwap: true });
    expect(
      screen.getByText(/This order is \$150 or more\. A claim for missing parts/)
    ).toBeInTheDocument();
    expect(screen.getByText('Original photos only.')).toBeInTheDocument();
  });

  it('keeps the sealed words on a sealed item', () => {
    renderModal({ sealedItem: true, valueVideo: true, antiSwap: true });
    expect(screen.getByText(/This item was factory sealed/)).toBeInTheDocument();
    expect(screen.queryByText(/This order is \$150 or more/)).toBeNull();
  });

  it('says nothing new while the switch is off', () => {
    renderModal({});
    expect(screen.queryByText(/This order is \$150 or more/)).toBeNull();
    expect(screen.queryByText('Original photos only.')).toBeNull();
  });
});
