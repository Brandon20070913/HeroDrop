import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { types as sdkTypes } from '../../util/sdkLoader';
import { useAiFeatures } from '../../util/capeswapAi';
import { postJson } from '../../util/capeswapOneTap';

import PackingGuide from './PackingGuide';

jest.mock('../../util/capeswapAi', () => ({
  ...jest.requireActual('../../util/capeswapAi'),
  useAiFeatures: jest.fn(),
}));
jest.mock('../../util/capeswapOneTap', () => ({
  ...jest.requireActual('../../util/capeswapOneTap'),
  postJson: jest.fn(),
}));

const { screen, waitFor } = testingLibrary;
const { Money, UUID } = sdkTypes;

const statue = cents => ({
  id: new UUID('statue-1'),
  attributes: {
    title: 'Sideshow Darth Vader',
    publicData: { categoryLevel1: 'statues' },
    price: new Money(cents, 'USD'),
  },
});

describe('How to pack this', () => {
  it('shows the rule steps for a statue over $500 and the AI tips', async () => {
    useAiFeatures.mockReturnValue({ packingGuide: true });
    postJson.mockResolvedValue({ ok: true, tips: ['Bag the cape so it does not crease.'] });
    render(<PackingGuide listing={statue(90000)} variant="card" />);
    expect(screen.getByText('HeroDrop.packing.step.statue')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.packing.step.signature')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByText('Bag the cape so it does not crease.')).toBeInTheDocument()
    );
  });

  it('still shows the steps when the AI is not available, and nothing when the switch is off', async () => {
    useAiFeatures.mockReturnValue({ packingGuide: true });
    postJson.mockResolvedValue({ ok: false, error: 'off' });
    const { unmount } = render(<PackingGuide listing={statue(4000)} variant="card" />);
    expect(screen.getByText('HeroDrop.packing.step.statue')).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.packing.step.signature')).toBe(null);
    unmount();
    useAiFeatures.mockReturnValue({ packingGuide: false });
    render(<PackingGuide listing={statue(4000)} variant="card" />);
    expect(screen.queryByText('HeroDrop.packing.readyTitle')).toBe(null);
  });
});
