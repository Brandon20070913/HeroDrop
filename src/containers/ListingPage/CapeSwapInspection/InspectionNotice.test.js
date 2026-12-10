/**
 * Trust rebuild (1-8): the CapeSwap Verified line under the buy buttons. Display only, and off
 * until CapeSwap has an inspection service. Every price here is made up for the test only.
 */
import React from 'react';
import '@testing-library/jest-dom';

import {
  renderWithProviders as render,
  testingLibrary,
  withTrustSwitches,
} from '../../../util/testHelpers';
import { types as sdkTypes } from '../../../util/sdkLoader';
import settings from '../../../config/configCapeSwapTrust';
import messages from '../../../translations/en.json';

import InspectionNotice from './InspectionNotice';

const { Money } = sdkTypes;
const { screen, userEvent } = testingLibrary;

const usd = cents => new Money(cents, 'USD');

const renderNotice = (price, show = true) =>
  render(<InspectionNotice price={price} show={show} />, { messages });

describe('inspection notice on the listing page (1-8)', () => {
  describe('while the switch is off, as it ships', () => {
    it('is off in the settings', () => {
      expect(settings.switches.verifiedNotice).toBe(false);
    });

    it('says nothing about inspection, even on an expensive item', () => {
      const { container } = renderNotice(usd(250000));
      expect(container).toBeEmptyDOMElement();
      expect(screen.queryByText(/inspect|CapeSwap Verified/i)).toBeNull();
    });
  });

  describe('while the switch is on', () => {
    withTrustSwitches({ verifiedNotice: true });

    it('shows one line from the inspection price up, closed at first', async () => {
      renderNotice(usd(30000));
      const button = screen.getByRole('button', {
        name: /CapeSwap Verified: inspected by our team before it ships to you\. How it works/,
      });
      expect(button).toHaveAttribute('aria-expanded', 'false');
      expect(screen.getByText(/Required for items priced/)).not.toBeVisible();

      await userEvent.click(button);
      expect(button).toHaveAttribute('aria-expanded', 'true');
      const panel = document.getElementById(button.getAttribute('aria-controls'));
      expect(panel).toBeVisible();
      expect(panel).toHaveTextContent(
        'Required for items priced $300 or more. The seller ships to CapeSwap first.'
      );
      const steps = screen.getByRole('list', { name: 'How an inspected order gets to you' });
      expect(steps).toHaveTextContent('Seller ships→CapeSwap inspects (1 to 2 days)→Ships to you');
      expect(panel).toHaveTextContent('Inspection fee: $15, paid by the buyer.');
      expect(panel).toHaveTextContent(
        'If it fails inspection, your order is cancelled and you are refunded in full.'
      );

      await userEvent.click(button);
      expect(button).toHaveAttribute('aria-expanded', 'false');
      expect(panel).not.toBeVisible();
    });

    it('is not on items below the inspection price', () => {
      const { container } = renderNotice(usd(29999));
      expect(container).toBeEmptyDOMElement();
    });

    it('is not on the seller’s own listing, a listing that isn’t live, or another currency', () => {
      expect(renderNotice(usd(50000), false).container).toBeEmptyDOMElement();
      expect(renderNotice(new Money(50000, 'EUR')).container).toBeEmptyDOMElement();
      expect(renderNotice(null).container).toBeEmptyDOMElement();
    });

    it('follows the numbers in the settings', async () => {
      const before = { ...settings.inspection };
      Object.assign(settings.inspection, { minPrice: 500, fee: 20, minDays: 2, maxDays: 2 });
      try {
        expect(renderNotice(usd(30000)).container).toBeEmptyDOMElement();
        renderNotice(usd(50000));
        await userEvent.click(screen.getByRole('button', { name: /CapeSwap Verified/ }));
        expect(screen.getByText(/Required for items priced \$500 or more/)).toBeVisible();
        expect(screen.getByText('CapeSwap inspects (2 days)')).toBeInTheDocument();
        expect(screen.getByText('Inspection fee: $20, paid by the buyer.')).toBeInTheDocument();
      } finally {
        Object.assign(settings.inspection, before);
      }
    });
  });
});
