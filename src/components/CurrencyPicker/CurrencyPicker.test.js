import React from 'react';
import '@testing-library/jest-dom';

import { types as sdkTypes } from '../../util/sdkLoader';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { useIntl } from '../../util/reactIntl';
import { fetchExchangeRates } from '../../util/api';
import {
  DisplayCurrencyProvider,
  useEstimateFormatter,
} from '../../context/displayCurrencyContext';

import CurrencyPicker from './CurrencyPicker';

// A small list of its own, so these tests do not change when the owner edits the real one.
jest.mock('../../config/configDisplayCurrency', () => ({
  on: true,
  baseCurrency: 'USD',
  pinned: ['USD', 'CAD'],
  currencies: [
    { code: 'USD', name: 'US Dollar', flag: 'us' },
    { code: 'CAD', name: 'Canadian Dollar', flag: 'ca' },
    { code: 'EUR', name: 'Euro', flag: 'eu' },
    { code: 'JPY', name: 'Japanese Yen', flag: 'jp' },
    { code: 'MXN', name: 'Mexican Peso', flag: 'mx' },
    { code: 'CLP', name: 'Chilean Peso', flag: 'cl' },
  ],
  storageKey: 'testDisplayCurrency',
}));

jest.mock('../../util/api', () => ({
  ...jest.requireActual('../../util/api'),
  fetchExchangeRates: jest.fn(),
}));

const settings = require('../../config/configDisplayCurrency');

const { screen, within, waitFor, userEvent } = testingLibrary;
const { Money } = sdkTypes;

// Today's rates. The source has no rate for the yen.
const RATES = {
  base: 'USD',
  date: '2026-12-04',
  rates: { CAD: 1.4, EUR: 0.9, MXN: 19.7, CLP: 1000 },
};

// A price somewhere on the page: the estimate when there is one, the real price otherwise
const Price = () => {
  const intl = useIntl();
  const formatEstimate = useEstimateFormatter(intl);
  return <p data-testid="price">{formatEstimate(new Money(15000, 'USD')) || '$150'}</p>;
};

const renderPicker = () =>
  render(
    <DisplayCurrencyProvider>
      <CurrencyPicker />
      <Price />
    </DisplayCurrencyProvider>
  );

const getButton = () => screen.getByRole('button', { name: 'HeroDrop.currency.buttonLabel' });
const optionTexts = dialog =>
  within(dialog)
    .queryAllByRole('listitem')
    .map(item => item.textContent);

const openPicker = async user => {
  await user.click(getButton());
  return screen.getByRole('dialog', { name: 'HeroDrop.currency.title' });
};

describe('CurrencyPicker', () => {
  beforeEach(() => {
    window.localStorage.clear();
    settings.on = true;
    fetchExchangeRates.mockReset();
    fetchExchangeRates.mockResolvedValue(RATES);
  });

  it('shows the base currency on its button and keeps the pop-up closed', () => {
    renderPicker();
    expect(getButton()).toHaveTextContent('USD');
    expect(getButton()).toHaveAttribute('aria-haspopup', 'dialog');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('price')).toHaveTextContent('$150');
    // Nothing is fetched until a visitor needs rates
    expect(fetchExchangeRates).not.toHaveBeenCalled();
  });

  it('lists the pinned currencies first, then the rest from A to Z, without those that have no rate', async () => {
    const user = userEvent.setup();
    renderPicker();
    const dialog = await openPicker(user);

    await waitFor(() => expect(optionTexts(dialog)).toHaveLength(5));
    expect(optionTexts(dialog)).toEqual([
      'US DollarUSD',
      'Canadian DollarCAD',
      'Chilean PesoCLP',
      'EuroEUR',
      'Mexican PesoMXN',
    ]);
    expect(within(dialog).getByRole('button', { name: /US Dollar/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(within(dialog).getByRole('button', { name: /Euro/ })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
  });

  it('filters the list while typing, and clears the search with its button', async () => {
    const user = userEvent.setup();
    renderPicker();
    const dialog = await openPicker(user);
    await waitFor(() => expect(optionTexts(dialog)).toHaveLength(5));

    const search = within(dialog).getByRole('textbox', { name: 'HeroDrop.currency.searchLabel' });
    expect(
      within(dialog).queryByRole('button', { name: 'HeroDrop.currency.clearSearch' })
    ).toBeNull();

    await user.type(search, 'peso');
    expect(optionTexts(dialog)).toEqual(['Chilean PesoCLP', 'Mexican PesoMXN']);

    await user.click(within(dialog).getByRole('button', { name: 'HeroDrop.currency.clearSearch' }));
    expect(search).toHaveValue('');
    expect(search).toHaveFocus();
    expect(optionTexts(dialog)).toHaveLength(5);

    await user.type(search, 'zzz');
    expect(optionTexts(dialog)).toEqual([]);
    expect(within(dialog).getByText('HeroDrop.currency.noResults')).toBeInTheDocument();
  });

  it('shows prices in the picked currency and remembers the choice', async () => {
    const user = userEvent.setup();
    renderPicker();
    const dialog = await openPicker(user);

    await user.click(await within(dialog).findByRole('button', { name: /Canadian Dollar/ }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(getButton()).toHaveTextContent('CAD');
    expect(screen.getByTestId('price')).toHaveTextContent('CA$210.00');
    expect(window.localStorage.getItem('testDisplayCurrency')).toEqual('CAD');
  });

  it('uses the remembered choice after a reload', async () => {
    window.localStorage.setItem('testDisplayCurrency', 'EUR');
    renderPicker();

    await waitFor(() => expect(getButton()).toHaveTextContent('EUR'));
    expect(screen.getByTestId('price')).toHaveTextContent('€135.00');
    expect(fetchExchangeRates).toHaveBeenCalledTimes(1);
  });

  it('goes back to the real prices when the base currency is picked again', async () => {
    window.localStorage.setItem('testDisplayCurrency', 'EUR');
    const user = userEvent.setup();
    renderPicker();
    await waitFor(() => expect(getButton()).toHaveTextContent('EUR'));

    const dialog = await openPicker(user);
    await user.click(within(dialog).getByRole('button', { name: /US Dollar/ }));

    expect(getButton()).toHaveTextContent('USD');
    expect(screen.getByTestId('price')).toHaveTextContent('$150');
    expect(window.localStorage.getItem('testDisplayCurrency')).toEqual('USD');
  });

  it('shows US dollars only when the rates cannot be loaded', async () => {
    fetchExchangeRates.mockRejectedValue(new Error('no rates'));
    window.localStorage.setItem('testDisplayCurrency', 'CAD');
    const user = userEvent.setup();
    renderPicker();

    await waitFor(() => expect(fetchExchangeRates).toHaveBeenCalledTimes(1));
    expect(getButton()).toHaveTextContent('USD');
    expect(screen.getByTestId('price')).toHaveTextContent('$150');

    const dialog = await openPicker(user);
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'HeroDrop.currency.ratesFailed'
    );
    expect(optionTexts(dialog)).toEqual(['US DollarUSD']);
    // Opening the pop-up tried once more
    expect(fetchExchangeRates).toHaveBeenCalledTimes(2);
  });

  it('shows US dollars for a remembered currency that has no rate', async () => {
    window.localStorage.setItem('testDisplayCurrency', 'JPY');
    renderPicker();

    await waitFor(() => expect(fetchExchangeRates).toHaveBeenCalledTimes(1));
    expect(getButton()).toHaveTextContent('USD');
    expect(screen.getByTestId('price')).toHaveTextContent('$150');
  });

  it('can be used with the keyboard', async () => {
    const user = userEvent.setup();
    renderPicker();
    const dialog = await openPicker(user);
    await waitFor(() => expect(optionTexts(dialog)).toHaveLength(5));

    const search = within(dialog).getByRole('textbox', { name: 'HeroDrop.currency.searchLabel' });
    search.focus();

    // Down from the search box lands on the first currency; right moves to the next one
    await user.keyboard('{ArrowDown}');
    expect(within(dialog).getByRole('button', { name: /US Dollar/ })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(within(dialog).getByRole('button', { name: /Canadian Dollar/ })).toHaveFocus();
    await user.keyboard('{End}');
    expect(within(dialog).getByRole('button', { name: /Mexican Peso/ })).toHaveFocus();

    // One match left: Enter in the search box picks it
    await user.click(search);
    await user.type(search, 'euro{Enter}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(getButton()).toHaveTextContent('EUR');
  });

  it('closes with its close button without changing anything', async () => {
    const user = userEvent.setup();
    renderPicker();
    const dialog = await openPicker(user);

    await user.click(within(dialog).getByRole('button', { name: 'HeroDrop.currency.close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(getButton()).toHaveTextContent('USD');
    expect(window.localStorage.getItem('testDisplayCurrency')).toBeNull();
  });

  it('draws nothing while the feature is switched off', () => {
    settings.on = false;
    window.localStorage.setItem('testDisplayCurrency', 'CAD');
    renderPicker();

    expect(screen.queryByRole('button', { name: 'HeroDrop.currency.buttonLabel' })).toBeNull();
    expect(screen.getByTestId('price')).toHaveTextContent('$150');
    expect(fetchExchangeRates).not.toHaveBeenCalled();
  });

  it('draws nothing outside the app wrapper', () => {
    render(<CurrencyPicker />);
    expect(screen.queryByRole('button', { name: 'HeroDrop.currency.buttonLabel' })).toBeNull();
  });
});
