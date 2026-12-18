import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { createCurrentUser } from '../../util/testData';
import { types as sdkTypes } from '../../util/sdkLoader';
import en from '../../translations/en.json';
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

  // The rule is 3 business days. A seller's own shorter promise from "Set up your shop" is
  // shown as their promise, not as a second CapeSwap rule.
  describe('the days to ship within', () => {
    const seller = shipDays =>
      createCurrentUser('seller-1', {
        profile: {
          firstName: 'Sample',
          lastName: 'Seller',
          displayName: 'Sample S',
          abbreviatedName: 'SS',
          publicData: shipDays ? { capeswapShop: { shipDays, returns: false } } : {},
        },
      });
    const show = (shipDays, options = {}) => {
      useAiFeatures.mockReturnValue({ packingGuide: true });
      postJson.mockResolvedValue({ ok: false, error: 'off' });
      return render(<PackingGuide listing={statue(4000)} variant="card" />, {
        initialState: { user: { currentUser: seller(shipDays) } },
        ...options,
      });
    };

    it('is marked as a CapeSwap rule for a seller who promised nothing shorter', () => {
      const { unmount } = show(null);
      expect(screen.getByText('HeroDrop.packing.step.shipDays')).toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.packing.step.shipPromise')).toBe(null);
      // The statue step, tracking and the days
      expect(screen.getAllByText('HeroDrop.packing.ruleTag').length).toBe(3);
      unmount();
      show(3);
      expect(screen.getByText('HeroDrop.packing.step.shipDays')).toBeInTheDocument();
      expect(screen.getAllByText('HeroDrop.packing.ruleTag').length).toBe(3);
    });

    it("is the seller's own promise, without the rule mark, when they promised fewer days", () => {
      show(1);
      expect(screen.getByText('HeroDrop.packing.step.shipPromise')).toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.packing.step.shipDays')).toBe(null);
      // Only the statue step and tracking are rules now
      expect(screen.getAllByText('HeroDrop.packing.ruleTag').length).toBe(2);
    });

    it('says so in plain words', () => {
      const { unmount } = show(1, { messages: en });
      const oneDay = screen.getByText(
        "Ship within 1 business day of the order being paid. That's your own promise to buyers."
      );
      expect(oneDay.closest('li')).not.toHaveTextContent('CapeSwap rule');
      unmount();
      show(2, { messages: en });
      expect(
        screen.getByText(
          "Ship within 2 business days of the order being paid. That's your own promise to buyers."
        )
      ).toBeInTheDocument();
      unmount();
      show(null, { messages: en });
      const rule = screen.getByText('Ship within 3 business days of the order being paid.');
      expect(rule.closest('li')).toHaveTextContent('CapeSwap rule');
    });
  });
});
