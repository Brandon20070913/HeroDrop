import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import WhyCapeSwapPage from './WhyCapeSwapPage';

const { screen, act } = testingLibrary;

// The header loads parts of itself a moment later, so the render waits for that
const renderPage = async () => {
  await act(async () => {
    render(<WhyCapeSwapPage />);
  });
};

describe('WhyCapeSwapPage', () => {
  it('explains each perk', async () => {
    await renderPage();
    expect(
      screen.getByRole('heading', { level: 1, name: 'HeroDrop.whyCapeSwapPage.title' })
    ).toBeInTheDocument();
    const titles = screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent);
    expect(titles).toEqual(
      expect.arrayContaining([
        'HeroDrop.perks.guarantee.title',
        'HeroDrop.perks.freeToList.title',
        // Trust rebuild 3-1: the seller badges in place of the Trusted Seller badge
        'HeroDrop.perks.sellerBadges.title',
        'HeroDrop.perks.shipping.title',
        'HeroDrop.whyCapeSwapPage.rules.title',
      ])
    );
    expect(screen.getByText('HeroDrop.perks.guarantee.more')).toBeInTheDocument();
  });

  it('links to the fees page and the shipping and refund rules', async () => {
    await renderPage();
    const hrefOf = name => screen.getByRole('link', { name }).getAttribute('href');
    expect(hrefOf('HeroDrop.whyCapeSwapPage.rules.fees')).toBe('/p/fees');
    expect(hrefOf('HeroDrop.whyCapeSwapPage.rules.shipping')).toBe('/p/shipping');
    expect(hrefOf('HeroDrop.whyCapeSwapPage.rules.returns')).toBe('/p/returns-and-refunds');
    expect(hrefOf('HeroDrop.whyCapeSwapPage.rules.help')).toBe('/customer-service');
    expect(hrefOf('HeroDrop.whyCapeSwapPage.link.fees')).toBe('/p/fees');
    expect(hrefOf('HeroDrop.whyCapeSwapPage.link.shipping')).toBe('/p/shipping');
    expect(hrefOf('HeroDrop.whyCapeSwapPage.link.returns')).toBe('/p/returns-and-refunds');
    expect(hrefOf('HeroDrop.whyCapeSwapPage.link.reportProblem')).toBe(
      '/customer-service#report-problem'
    );
  });
});
