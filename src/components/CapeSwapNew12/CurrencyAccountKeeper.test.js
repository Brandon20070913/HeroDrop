import React from 'react';
import '@testing-library/jest-dom';

import { createCurrentUser } from '../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { fetchExchangeRates } from '../../util/api';
import { DisplayCurrencyProvider, useDisplayCurrency } from '../../context/displayCurrencyContext';
import {
  accountCurrency,
  isCurrencyUnsaved,
  markCurrencyUnsaved,
  saveCurrencyToAccount,
} from '../../util/capeswapCurrencyAccount';

import CurrencyAccountKeeper from './CurrencyAccountKeeper';

// A small list of its own, so these tests do not change when the owner edits the real one.
jest.mock('../../config/configDisplayCurrency', () => ({
  on: true,
  baseCurrency: 'USD',
  pinned: ['USD', 'CAD'],
  currencies: [
    { code: 'USD', name: 'US Dollar', flag: 'us' },
    { code: 'CAD', name: 'Canadian Dollar', flag: 'ca' },
    { code: 'EUR', name: 'Euro', flag: 'eu' },
  ],
  storageKey: 'testDisplayCurrency',
}));

jest.mock('../../util/api', () => ({
  ...jest.requireActual('../../util/api'),
  fetchExchangeRates: jest.fn(),
}));

const { screen, waitFor, act } = testingLibrary;

const memberWith = privateData => {
  const user = createCurrentUser('member-1');
  return {
    ...user,
    attributes: { ...user.attributes, profile: { ...user.attributes.profile, privateData } },
  };
};

const Probe = () => {
  const { selected, setCurrency } = useDisplayCurrency();
  return (
    <>
      <p data-testid="selected">{selected}</p>
      <button type="button" onClick={() => setCurrency('EUR')}>
        pick euro
      </button>
    </>
  );
};

const renderKeeper = ({ on = true, currentUser = null } = {}) =>
  render(
    <DisplayCurrencyProvider>
      <Probe />
      <CurrencyAccountKeeper />
    </DisplayCurrencyProvider>,
    {
      initialState: {
        user: { currentUser },
        capeswapNew12: { switches: { currencyEveryDevice: on } },
      },
    }
  );

beforeEach(() => {
  window.localStorage.clear();
  fetchExchangeRates.mockResolvedValue({
    base: 'USD',
    date: '2026-12-14',
    rates: { CAD: 1.4, EUR: 0.9 },
  });
});

describe('CapeSwap new 12 (3): currency on every device', () => {
  it("shows the account's currency on a device that never picked one", async () => {
    renderKeeper({ currentUser: memberWith({ displayCurrency: 'CAD' }) });
    await waitFor(() => expect(screen.getByTestId('selected')).toHaveTextContent('CAD'));
    expect(window.localStorage.getItem('testDisplayCurrency')).toBe('CAD');
  });

  it("keeps this browser's newer choice over the account's", async () => {
    window.localStorage.setItem('testDisplayCurrency', 'EUR');
    markCurrencyUnsaved(true);
    renderKeeper({ currentUser: memberWith({ displayCurrency: 'CAD' }) });
    await waitFor(() => expect(screen.getByTestId('selected')).toHaveTextContent('EUR'));
  });

  it('marks a pick for the account', async () => {
    renderKeeper({ currentUser: null });
    await act(async () => {
      screen.getByRole('button', { name: 'pick euro' }).click();
    });
    expect(screen.getByTestId('selected')).toHaveTextContent('EUR');
    expect(isCurrencyUnsaved()).toBe(true);
  });

  it('does nothing while the switch is off', async () => {
    renderKeeper({ on: false, currentUser: memberWith({ displayCurrency: 'CAD' }) });
    await waitFor(() => expect(screen.getByTestId('selected')).toHaveTextContent('USD'));
    await act(async () => {
      screen.getByRole('button', { name: 'pick euro' }).click();
    });
    expect(isCurrencyUnsaved()).toBe(false);
  });
});

describe('saveCurrencyToAccount', () => {
  it('saves to the account and clears the browser note once saved', async () => {
    markCurrencyUnsaved(true);
    const updateProfile = jest.fn(() => Promise.resolve({}));
    const dispatch = jest.fn();
    const getState = () => ({ user: { currentUser: memberWith({ familyMode: true }) } });
    await saveCurrencyToAccount('CAD', () => 'CAD')(dispatch, getState, {
      currentUser: { updateProfile },
    });
    expect(updateProfile).toHaveBeenCalledWith({ privateData: { displayCurrency: 'CAD' } });
    // The store's member has it at once, with the other private settings kept
    const stored = dispatch.mock.calls[0][0].payload;
    expect(stored.attributes.profile.privateData).toEqual({
      familyMode: true,
      displayCurrency: 'CAD',
    });
    expect(isCurrencyUnsaved()).toBe(false);
  });

  it('keeps the browser note when a newer pick came in while saving', async () => {
    markCurrencyUnsaved(true);
    const sdk = { currentUser: { updateProfile: () => Promise.resolve({}) } };
    const getState = () => ({ user: { currentUser: memberWith({}) } });
    await saveCurrencyToAccount('CAD', () => 'EUR')(jest.fn(), getState, sdk);
    expect(isCurrencyUnsaved()).toBe(true);
  });

  it('does nothing when signed out or for an unknown currency', async () => {
    const updateProfile = jest.fn(() => Promise.resolve({}));
    const sdk = { currentUser: { updateProfile } };
    await saveCurrencyToAccount('CAD')(jest.fn(), () => ({ user: {} }), sdk);
    await saveCurrencyToAccount('XYZ')(
      jest.fn(),
      () => ({ user: { currentUser: memberWith({}) } }),
      sdk
    );
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('reads only a usable currency from the account', () => {
    expect(accountCurrency(memberWith({ displayCurrency: 'CAD' }))).toBe('CAD');
    expect(accountCurrency(memberWith({ displayCurrency: 'XYZ' }))).toBe(null);
    expect(accountCurrency(null)).toBe(null);
  });
});
