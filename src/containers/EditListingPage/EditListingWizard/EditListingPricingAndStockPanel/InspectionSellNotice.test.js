/**
 * Trust rebuild (4-5): the CapeSwap Verified box under the price on the sell form. Display only,
 * and off until CapeSwap has an inspection service. Every price here is made up for the test.
 */
import React from 'react';
import '@testing-library/jest-dom';

import { fakeIntl } from '../../../../util/testData';
import {
  renderWithProviders as render,
  testingLibrary,
  withTrustSwitches,
} from '../../../../util/testHelpers';
import settings from '../../../../config/configCapeSwapTrust';
import en from '../../../../translations/en.json';

import EditListingPricingAndStockForm from './EditListingPricingAndStockForm';

const { screen, userEvent } = testingLibrary;

const PRICE = 'EditListingPricingAndStockForm.pricePerProduct';
const messages = { ...en, [PRICE]: PRICE };

const renderForm = () =>
  render(
    <EditListingPricingAndStockForm
      intl={fakeIntl}
      dispatch={() => null}
      onSubmit={jest.fn()}
      marketplaceCurrency="USD"
      listingMinimumPriceSubUnits={0}
      unitType="item"
      listingType={{ listingType: 'sell-new-products', stockType: 'oneItem' }}
      saveActionMsg="Save price"
      updated={false}
      updateInProgress={false}
      disabled={false}
      ready={false}
    />,
    { messages }
  );

const notice = () => screen.queryByTestId('capeswap-inspection-sell-notice');

const typePrice = async (user, text) => {
  const box = screen.getByRole('textbox', { name: PRICE });
  await user.clear(box);
  await user.type(box, text);
};

describe('inspection notice on the sell form (4-5)', () => {
  describe('while the switch is off, as it ships', () => {
    it('is off in the settings', () => {
      expect(settings.switches.verifiedSellNotice).toBe(false);
    });

    it('says nothing about inspection, even at a high price', async () => {
      const user = userEvent.setup();
      renderForm();
      await typePrice(user, '2500');
      expect(notice()).toBeNull();
      expect(screen.queryByText(/inspect|CapeSwap Verified/i)).toBeNull();
    });
  });

  describe('while the switch is on', () => {
    withTrustSwitches({ verifiedSellNotice: true });

    it('appears at the inspection price and goes away below it', async () => {
      const user = userEvent.setup();
      renderForm();
      expect(notice()).toBeNull();

      await typePrice(user, '299.99');
      expect(notice()).toBeNull();

      await typePrice(user, '300');
      expect(notice()).toHaveTextContent('This item ships through CapeSwap Verified');
      expect(notice()).toHaveTextContent(
        'Items priced $300 or more go to our inspection center first. You get a prepaid label to the center. If the item matches your listing, we send it on, and your payout is released when the buyer receives it.'
      );
      // Inside a polite live region, so a screen reader hears it come and go
      expect(notice().parentElement).toHaveAttribute('aria-live', 'polite');

      await typePrice(user, '250');
      expect(notice()).toBeNull();
    });

    it('uses the same threshold as the listing page', async () => {
      const before = settings.inspection.minPrice;
      settings.inspection.minPrice = 500;
      try {
        const user = userEvent.setup();
        renderForm();
        await typePrice(user, '300');
        expect(notice()).toBeNull();
        await typePrice(user, '500');
        expect(notice()).toHaveTextContent('Items priced $500 or more');
      } finally {
        settings.inspection.minPrice = before;
      }
    });
  });
});
