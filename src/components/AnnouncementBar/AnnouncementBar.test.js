import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import AnnouncementBar, { topBarMessageIds } from './AnnouncementBar';

// The offer as it is on the site, with a last day far away so this test does not expire.
jest.mock('../../config/heroDropPromo', () => ({
  on: true,
  code: 'GRANDOPENING',
  percentOff: 10,
  maxDiscountInCents: 4000,
  endDate: '2999-12-31',
  timeZone: 'America/Los_Angeles',
}));

const { screen, userEvent, act, fireEvent } = testingLibrary;

const OFFER_KEY = 'GRANDOPENING|2999-12-31';
const MESSAGE_MS = 5000;
const isHidden = () => document.documentElement.classList.contains('hdPromoBarClosed');

const words = {
  'HeroDrop.topBar.offer': 'Grand opening: {percent}% off your first purchase, up to {max}.',
  'HeroDrop.topBar.guarantee': 'Every order is covered by the CapeSwap Guarantee.',
  'HeroDrop.topBar.label': 'Offers and the CapeSwap Guarantee',
  'HeroDrop.promo.shopNow': 'Shop now',
};

// What the browser answers when asked whether the visitor wants reduced motion
const setReducedMotion = wantsLess => {
  window.matchMedia = jest.fn(query => ({
    matches: wantsLess && query.includes('prefers-reduced-motion'),
    media: query,
  }));
};

const message = id => document.querySelector(`[data-message="${id}"]`);
const isShowing = id => message(id).classList.contains('active');
const wait = ms => act(() => jest.advanceTimersByTime(ms));

describe('AnnouncementBar', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('hdPromoBarClosed');
    setReducedMotion(false);
  });

  afterEach(() => {
    jest.useRealTimers();
    delete window.matchMedia;
  });

  it('has the offer with its numbers and a "Shop now" link, and the Guarantee', () => {
    render(<AnnouncementBar offerIsOn showGuarantee />, { messages: words });

    const bar = screen.getByRole('complementary', { name: 'Offers and the CapeSwap Guarantee' });
    expect(bar).toBeInTheDocument();
    expect(message('offer')).toHaveTextContent(
      'Grand opening: 10% off your first purchase, up to $40. Shop now'
    );
    expect(message('guarantee')).toHaveTextContent(
      'Every order is covered by the CapeSwap Guarantee.'
    );
    expect(screen.getByRole('link', { name: 'Shop now' })).toHaveAttribute('href', '/s');
    expect(isShowing('offer')).toBe(true);
    expect(isShowing('guarantee')).toBe(false);
  });

  it('takes turns every 5 seconds, and stands still while the mouse is over it', () => {
    jest.useFakeTimers();
    render(<AnnouncementBar offerIsOn showGuarantee />, { messages: words });

    wait(MESSAGE_MS - 1);
    expect(isShowing('offer')).toBe(true);
    wait(1);
    expect(isShowing('guarantee')).toBe(true);
    wait(MESSAGE_MS);
    expect(isShowing('offer')).toBe(true);

    fireEvent.mouseEnter(screen.getByRole('complementary'));
    wait(MESSAGE_MS * 3);
    expect(isShowing('offer')).toBe(true);

    fireEvent.mouseLeave(screen.getByRole('complementary'));
    wait(MESSAGE_MS);
    expect(isShowing('guarantee')).toBe(true);
  });

  it('stands still while a link in it has keyboard focus', () => {
    jest.useFakeTimers();
    render(<AnnouncementBar offerIsOn showGuarantee />, { messages: words });

    fireEvent.focus(screen.getByRole('link', { name: 'Shop now' }));
    wait(MESSAGE_MS * 2);
    expect(isShowing('offer')).toBe(true);
  });

  it('never changes by itself when the device asks for reduced motion', () => {
    jest.useFakeTimers();
    setReducedMotion(true);
    render(<AnnouncementBar offerIsOn showGuarantee />, { messages: words });

    wait(MESSAGE_MS * 3);
    expect(isShowing('offer')).toBe(true);
  });

  it('shows only the Guarantee while the offer is off, and nothing with both off', () => {
    jest.useFakeTimers();
    const { unmount } = render(<AnnouncementBar offerIsOn={false} showGuarantee />, {
      messages: words,
    });
    expect(message('offer')).toBeNull();
    expect(isShowing('guarantee')).toBe(true);
    wait(MESSAGE_MS * 2);
    expect(isShowing('guarantee')).toBe(true);
    unmount();

    render(<AnnouncementBar offerIsOn={false} showGuarantee={false} />, { messages: words });
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('closes, and remembers that it was closed', async () => {
    render(<AnnouncementBar offerIsOn showGuarantee />);

    await userEvent.click(screen.getByRole('button', { name: 'HeroDrop.topBar.close' }));

    expect(isHidden()).toBe(true);
    expect(window.localStorage.getItem('heroDropPromoBarClosed')).toEqual(OFFER_KEY);
  });

  it('stays closed on the next page for a visitor who closed it', () => {
    window.localStorage.setItem('heroDropPromoBarClosed', OFFER_KEY);
    render(<AnnouncementBar offerIsOn showGuarantee />);

    expect(isHidden()).toBe(true);
  });

  it('shows again when a different offer starts', () => {
    window.localStorage.setItem('heroDropPromoBarClosed', 'SPRING|2026-04-30');
    render(<AnnouncementBar offerIsOn showGuarantee />);

    expect(isHidden()).toBe(false);
  });

  it('"Shop now" remembers the code, so checkout can fill it in', async () => {
    render(<AnnouncementBar offerIsOn showGuarantee />, { messages: words });

    await userEvent.click(screen.getByRole('link', { name: 'Shop now' }));

    expect(window.localStorage.getItem('heroDropPromoCode')).toEqual(OFFER_KEY);
  });
});

describe('topBarMessageIds()', () => {
  it('lists the offer first, then the Guarantee, each only while it is on', () => {
    expect(topBarMessageIds({ offerIsOn: true, showGuarantee: true })).toEqual([
      'offer',
      'guarantee',
    ]);
    expect(topBarMessageIds({ offerIsOn: false, showGuarantee: true })).toEqual(['guarantee']);
    expect(topBarMessageIds({ offerIsOn: true, showGuarantee: false })).toEqual(['offer']);
    expect(topBarMessageIds({ offerIsOn: false, showGuarantee: false })).toEqual([]);
  });
});
