import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from './testHelpers';
import messages from '../translations/en.json';
import { isEbayReminderDue, isFromEbay, EBAY_REMINDER_KEY } from './capeswapSoldElsewhere';
import EbayReminder from '../containers/ManageListingsPage/EbayReminder';

const { screen, userEvent } = testingLibrary;

const listingOf = (state, source) => ({
  id: { uuid: `listing-${state}-${source}` },
  type: 'ownListing',
  attributes: {
    title: 'Item',
    state,
    privateData: source ? { capeswapAi: { source } } : {},
  },
});

const userWith = reminder => ({
  id: { uuid: 'user-1' },
  type: 'currentUser',
  attributes: { profile: { privateData: reminder ? { [EBAY_REMINDER_KEY]: reminder } : {} } },
});

describe('Sold somewhere else (fix #32)', () => {
  it('knows the listings that came from the eBay import', () => {
    expect(isFromEbay(listingOf('published', 'ebay'))).toBe(true);
    expect(isFromEbay(listingOf('published', 'snap'))).toBe(false);
    expect(isFromEbay(listingOf('published'))).toBe(false);
  });

  it('brings the eBay reminder back once a week until it is turned off', () => {
    const now = new Date('2026-12-08T12:00:00Z');
    expect(isEbayReminderDue(undefined, now)).toBe(true);
    expect(isEbayReminderDue({ seenAt: '2026-12-05T12:00:00Z' }, now)).toBe(false);
    expect(isEbayReminderDue({ seenAt: '2026-12-01T12:00:00Z' }, now)).toBe(true);
    expect(isEbayReminderDue({ seenAt: '2026-12-01T12:00:00Z', off: true }, now)).toBe(false);
  });

  it('shows "Also on eBay?" only for open listings from eBay, and hides it on "Got it"', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <EbayReminder listings={[listingOf('published', 'snap')]} currentUser={userWith()} />,
      { messages }
    );
    expect(container).toBeEmptyDOMElement();

    render(
      <EbayReminder
        listings={[listingOf('closed', 'ebay'), listingOf('published', 'ebay')]}
        currentUser={userWith()}
      />,
      { messages }
    );
    expect(screen.getByRole('heading', { name: 'Also on eBay?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Got it' }));
    expect(screen.queryByRole('heading', { name: 'Also on eBay?' })).toBeNull();
  });

  it('stays away when turned off', () => {
    const { container } = render(
      <EbayReminder
        listings={[listingOf('published', 'ebay')]}
        currentUser={userWith({ off: true })}
      />,
      { messages }
    );
    expect(container).toBeEmptyDOMElement();
  });
});
