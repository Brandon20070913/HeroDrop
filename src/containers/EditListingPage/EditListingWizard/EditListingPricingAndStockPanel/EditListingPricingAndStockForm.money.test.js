import React from 'react';
import '@testing-library/jest-dom';

import { fakeIntl } from '../../../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';

import EditListingPricingAndStockForm from './EditListingPricingAndStockForm';
import { parseDollarsToCents } from './CapeSwapSellMoney';

// The money rules of the brief, whatever the real file says
jest.mock('../../../../config/configMoney', () => ({
  sellerFeePercent: 10,
  minimumSellerFeeInCents: 0,
  buyerFeePercent: 0,
  goldDiscountPercent: 3,
  goldYearlyPriceUsd: 300,
  premiumRewardsPercent: 2,
  freeAccountRewardsPercent: 0,
  grandOpeningPercentOff: 10,
  grandOpeningMaxDiscountInCents: 4000,
  grandOpeningEndDate: '2027-07-31',
}));

const { screen, userEvent, waitFor } = testingLibrary;

const SAVE = 'Save price';
const PRICE = 'EditListingPricingAndStockForm.pricePerProduct';

// The sentences as the site writes them, so the amounts can be read in the tests
const messages = {
  'HeroDrop.sell.money.buyersPay': 'Buyers pay',
  'HeroDrop.sell.money.fee': 'CapeSwap fee ({percent}%)',
  'HeroDrop.sell.money.youGet': 'You get',
  'HeroDrop.sell.money.plusShipping': '{amount} + shipping',
  'HeroDrop.sell.money.simplePrice':
    "Buyers see one simple price. CapeSwap's {percent}% fee comes out only when your item sells.",
  'HeroDrop.sell.money.takeHome.label': 'Want to take home a set amount?',
  'HeroDrop.sell.money.takeHome.result': 'List it at {price} to take home {amount} + shipping.',
  'HeroDrop.sell.money.takeHome.use': 'Use this price',
  'HeroDrop.sell.money.takeHome.invalid': 'Type an amount in dollars, like 94.50.',
};

const renderForm = (onSubmit = jest.fn()) => {
  render(
    <EditListingPricingAndStockForm
      intl={fakeIntl}
      dispatch={() => null}
      onSubmit={onSubmit}
      marketplaceCurrency="USD"
      listingMinimumPriceSubUnits={0}
      unitType="item"
      listingType={{ listingType: 'sell-new-products', stockType: 'oneItem' }}
      saveActionMsg={SAVE}
      updated={false}
      updateInProgress={false}
      disabled={false}
      ready={false}
    />,
    { messages }
  );
  return onSubmit;
};

// The take-home result sentence
const result = () => document.querySelector('[aria-live="polite"]');

const rows = () =>
  [...screen.getByTestId('capeswap-sell-breakdown').querySelectorAll('dl > div')].map(row => [
    row.querySelector('dt').textContent,
    row.querySelector('dd').textContent,
  ]);

describe('The sell form price step, CapeSwap money', () => {
  it('says how the fee works, before any price is typed', () => {
    renderForm();
    expect(
      screen.getByText(
        "Buyers see one simple price. CapeSwap's 10% fee comes out only when your item sells."
      )
    ).toBeInTheDocument();
    expect(screen.queryByTestId('capeswap-sell-breakdown')).toBeNull();
  });

  it('shows the live breakdown for $105: buyers pay $105.00, fee −$10.50, you get $94.50', async () => {
    const user = userEvent.setup();
    renderForm();
    await user.type(screen.getByRole('textbox', { name: PRICE }), '105');
    expect(rows()).toEqual([
      ['Buyers pay', '$105.00 + shipping'],
      ['CapeSwap fee (10%)', '−$10.50'],
      ['You get', '$94.50 + shipping'],
    ]);
  });

  it('keeps the cents right on a $9.99 item: fee −$1.00, you get $8.99', async () => {
    const user = userEvent.setup();
    renderForm();
    await user.type(screen.getByRole('textbox', { name: PRICE }), '9.99');
    expect(rows()).toEqual([
      ['Buyers pay', '$9.99 + shipping'],
      ['CapeSwap fee (10%)', '−$1.00'],
      ['You get', '$8.99 + shipping'],
    ]);
  });

  it('finds the price for a take-home amount, and "Use this price" puts it in the price box', async () => {
    const user = userEvent.setup();
    const onSubmit = renderForm();
    await user.type(
      screen.getByRole('textbox', { name: 'Want to take home a set amount?' }),
      '94.50'
    );
    expect(result()).toHaveTextContent('List it at $105.00 to take home $94.50 + shipping.');

    await user.click(screen.getByRole('button', { name: 'Use this price' }));
    await waitFor(() =>
      expect(rows()).toEqual([
        ['Buyers pay', '$105.00 + shipping'],
        ['CapeSwap fee (10%)', '−$10.50'],
        ['You get', '$94.50 + shipping'],
      ])
    );
    expect(screen.getByRole('textbox', { name: PRICE }).value).toMatch(/105/);

    // The price is saved like a typed one
    await user.click(screen.getByRole('button', { name: SAVE }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].price.amount).toBe(10500);
  });

  it('rounds up to the cent, so the seller never gets less than they asked for: $100 → $111.12', async () => {
    const user = userEvent.setup();
    renderForm();
    await user.type(
      screen.getByRole('textbox', { name: 'Want to take home a set amount?' }),
      '100'
    );
    expect(result()).toHaveTextContent('List it at $111.12 to take home $100.00 + shipping.');
  });

  it('says how to type an amount it cannot read, and Enter in the box never saves the form', async () => {
    const user = userEvent.setup();
    const onSubmit = renderForm();
    const box = screen.getByRole('textbox', { name: 'Want to take home a set amount?' });
    await user.type(box, 'lots{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('Type an amount in dollars, like 94.50.');
    expect(screen.queryByRole('button', { name: 'Use this price' })).toBeNull();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('parseDollarsToCents', () => {
  it('reads dollars and cents the way sellers type them', () => {
    expect(parseDollarsToCents('94.50')).toBe(9450);
    expect(parseDollarsToCents('$94.5')).toBe(9450);
    expect(parseDollarsToCents('1,094')).toBe(109400);
    expect(parseDollarsToCents(' 7 ')).toBe(700);
  });

  it('refuses what is not an amount above zero', () => {
    expect(parseDollarsToCents('')).toBe(null);
    expect(parseDollarsToCents('0')).toBe(null);
    expect(parseDollarsToCents('-5')).toBe(null);
    expect(parseDollarsToCents('9.999')).toBe(null);
    expect(parseDollarsToCents('ten')).toBe(null);
  });
});
