import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import AnnouncementBar from './AnnouncementBar';

// The offer as it is on the site, with a last day far away so this test does not expire.
jest.mock('../../config/heroDropPromo', () => ({
  on: true,
  code: 'GRANDOPENING',
  percentOff: 10,
  maxDiscountInCents: 2500,
  endDate: '2999-12-31',
  timeZone: 'America/Los_Angeles',
}));

const { screen, userEvent } = testingLibrary;

const OFFER_KEY = 'GRANDOPENING|2999-12-31';
const isHidden = () => document.documentElement.classList.contains('hdPromoBarClosed');

describe('AnnouncementBar', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('hdPromoBarClosed');
  });

  it('shows the sticker, the sentence with the percent and the code, and a "Shop now" link', () => {
    render(<AnnouncementBar />, {
      messages: {
        'HeroDrop.announcement.label': 'GRAND OPENING',
        'HeroDrop.promo.bar.text': '{percent}% off your first order with code {code}',
      },
    });

    const bar = screen.getByRole('complementary', { name: 'HeroDrop.promo.bar.label' });
    expect(bar).toHaveTextContent(
      /^GRAND OPENING\s*10% off your first order with code GRANDOPENING/
    );
    expect(screen.getByText('GRAND OPENING')).toHaveClass('ink', 'flat');
    expect(screen.getByRole('link', { name: 'HeroDrop.promo.shopNow' })).toHaveAttribute(
      'href',
      '/s'
    );
    expect(isHidden()).toBe(false);
  });

  it('closes, and remembers that it was closed', async () => {
    render(<AnnouncementBar />);

    await userEvent.click(screen.getByRole('button', { name: 'HeroDrop.promo.bar.close' }));

    expect(isHidden()).toBe(true);
    expect(window.localStorage.getItem('heroDropPromoBarClosed')).toEqual(OFFER_KEY);
  });

  it('stays closed on the next page for a visitor who closed it', () => {
    window.localStorage.setItem('heroDropPromoBarClosed', OFFER_KEY);
    render(<AnnouncementBar />);

    expect(isHidden()).toBe(true);
  });

  it('shows again when a different offer starts', () => {
    window.localStorage.setItem('heroDropPromoBarClosed', 'SPRING|2026-04-30');
    render(<AnnouncementBar />);

    expect(isHidden()).toBe(false);
  });

  it('"Shop now" remembers the code, so checkout can fill it in', async () => {
    render(<AnnouncementBar />);

    await userEvent.click(screen.getByRole('link', { name: 'HeroDrop.promo.shopNow' }));

    expect(window.localStorage.getItem('heroDropPromoCode')).toEqual(OFFER_KEY);
  });
});
