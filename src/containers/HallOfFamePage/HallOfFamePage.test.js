/**
 * Trust rebuild (6-3): the Hall of Fame page. The list comes from the server.
 */
import React, { act } from 'react';
import '@testing-library/jest-dom';

import {
  getHostedConfiguration,
  renderWithProviders as render,
  testingLibrary,
  withTrustSwitches,
} from '../../util/testHelpers';
import en from '../../translations/en.json';

import HallOfFamePage from './HallOfFamePage';

const { screen, within } = testingLibrary;

const config = getHostedConfiguration();

const answer = body => {
  global.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve(body) }));
};

const renderPage = async () => {
  await act(async () => {
    render(<HallOfFamePage />, { config, messages: en });
  });
};

describe('Hall of Fame page', () => {
  withTrustSwitches({ ranks: true });
  const fetchBefore = global.fetch;
  afterEach(() => {
    global.fetch = fetchBefore;
  });

  it('lists Legend sellers and Legend collectors, each with the Legend frame and a profile link', async () => {
    answer({
      ok: true,
      available: true,
      sellers: [{ id: 's1', name: 'CollectorCave', initials: 'CC', image: null }],
      buyers: [{ id: 'b1', name: 'MintOnCard', initials: 'MC', image: null }],
    });
    await renderPage();
    expect(global.fetch).toHaveBeenCalledWith('/api/capeswap/hall-of-fame', expect.anything());
    expect(screen.getByRole('heading', { level: 1, name: 'Hall of Fame' })).toBeInTheDocument();

    const sellers = screen.getByRole('list', { name: 'Legend sellers' });
    const seller = within(sellers).getByRole('link');
    expect(seller).toHaveAttribute('href', '/u/s1');
    expect(seller).toHaveTextContent('@CollectorCave');
    expect(within(sellers).getByText('Legend rank')).toBeInTheDocument();

    const buyers = screen.getByRole('list', { name: 'Legend collectors' });
    expect(within(buyers).getByRole('link')).toHaveAttribute('href', '/u/b1');
    expect(
      screen.getByText(/Buyers are listed only if they choose to show their name/)
    ).toBeInTheDocument();
  });

  it('says so when there are no Legends yet', async () => {
    answer({ ok: true, available: true, sellers: [], buyers: [] });
    await renderPage();
    expect(screen.getByText('No Legend sellers yet.')).toBeInTheDocument();
    expect(screen.getByText('No Legend collectors listed yet.')).toBeInTheDocument();
  });

  it('says it is not ready while the server cannot read the list', async () => {
    answer({ ok: true, available: false, sellers: [], buyers: [] });
    await renderPage();
    expect(screen.getByRole('status')).toHaveTextContent("The Hall of Fame isn't ready yet.");
  });
});

describe('Hall of Fame page with ranks switched off', () => {
  withTrustSwitches({ ranks: false });

  it('is not found, and asks the server nothing', async () => {
    global.fetch = jest.fn();
    await renderPage();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Hall of Fame' })).toBeNull();
  });
});
