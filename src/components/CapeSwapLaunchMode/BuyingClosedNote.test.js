/**
 * CapeSwap launch switch (LAUNCH_MODE), in the browser: the "Buying opens ..." note, the rule
 * that a page without the server's answer counts as open, and the top bar's message list.
 */
import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import {
  formatBuyingOpens,
  isBuyingClosedError,
  isBuyingClosedInState,
} from '../../util/capeswapLaunchMode';
import { topBarMessageIds } from '../AnnouncementBar/AnnouncementBar';
import BuyingClosedNote from './BuyingClosedNote';

const { screen } = testingLibrary;

const closed = {
  capeswapLaunchMode: { launch: { mode: 'sellers_only', buyingOpens: '2027-01-20' } },
};
const open = { capeswapLaunchMode: { launch: { mode: 'open', buyingOpens: '2027-01-20' } } };

describe('launch switch in the browser', () => {
  it('counts buying as closed only when the server said sellers_only', () => {
    expect(isBuyingClosedInState(closed)).toBe(true);
    expect(isBuyingClosedInState(open)).toBe(false);
    // Tests and the style guide have no answer: open, so their pages stay as they were
    expect(isBuyingClosedInState({})).toBe(false);
  });

  it('writes the day as a calendar day, never moved by a time zone', () => {
    const intl = { formatDate: (d, o) => new Intl.DateTimeFormat('en-US', o).format(d) };
    expect(formatBuyingOpens(intl, '2027-01-20')).toBe('January 20');
    expect(formatBuyingOpens(intl, 'soon')).toBe(null);
  });

  it('knows the server refusal', () => {
    expect(isBuyingClosedError({ apiErrors: [{ data: { code: 'capeswap-buying-closed' } }] })).toBe(
      true
    );
    expect(isBuyingClosedError({ name: 'BuyingClosed' })).toBe(true);
    expect(isBuyingClosedError({ status: 500 })).toBe(false);
  });

  it('puts "Buying opens" in the top bar in place of the offer while closed', () => {
    expect(topBarMessageIds({ offerIsOn: true, showGuarantee: true })).toEqual([
      'offer',
      'guarantee',
    ]);
    expect(topBarMessageIds({ offerIsOn: true, showGuarantee: true, buyingClosed: true })).toEqual([
      'buyingOpens',
      'guarantee',
    ]);
  });

  it('shows the day buying opens on an item', () => {
    render(<BuyingClosedNote place="item" />, {
      initialState: closed,
      messages: {
        'HeroDrop.launchMode.closed.title': 'Buying opens {date}',
        'HeroDrop.launchMode.closed.itemText': 'Sellers are listing now.',
      },
    });
    expect(screen.getByRole('status')).toHaveTextContent('Buying opens January 20');
    expect(screen.getByText('Sellers are listing now.')).toBeInTheDocument();
  });

  it('uses a heading on the checkout page', () => {
    render(<BuyingClosedNote place="checkout" />, { initialState: closed });
    expect(screen.getByRole('heading', { level: 2 })).toBeInTheDocument();
  });
});
