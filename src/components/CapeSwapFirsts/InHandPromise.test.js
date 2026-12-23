import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import messages from '../../translations/en.json';
import InHandPromise from './InHandPromise';

const { screen } = testingLibrary;

const listingWith = (attributes = {}, stock = 1) => ({
  id: { uuid: 'listing-1' },
  attributes: { state: 'published', publicData: { inHand: true }, metadata: {}, ...attributes },
  currentStock: { attributes: { quantity: stock } },
});

describe('InHandPromise', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows the ship-by date and, late in the day, the countdown', () => {
    // Tuesday, Dec 8, 2026, 8 pm in New York: 4 hours before the date moves
    jest.useFakeTimers().setSystemTime(new Date('2026-12-09T01:00:00Z'));
    render(<InHandPromise listing={listingWith()} timeZone="America/New_York" />, { messages });
    expect(screen.getByText('In hand · ships by Fri, Dec 11')).toBeInTheDocument();
    expect(screen.getByText('Order within 4 hrs 0 min to ship by Fri.')).toBeInTheDocument();
  });

  it('has no countdown in the morning, and nothing when sold out or off', () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-08T15:00:00Z'));
    const { container } = render(
      <InHandPromise listing={listingWith()} timeZone="America/New_York" />,
      { messages }
    );
    expect(container.textContent).toBe('In hand · ships by Fri, Dec 11');

    const soldOut = render(<InHandPromise listing={listingWith({}, 0)} />, { messages });
    expect(soldOut.container).toBeEmptyDOMElement();
    const off = render(<InHandPromise listing={listingWith()} />, {
      messages,
      initialState: { capeswapFirsts: { switches: { inHand: false }, familyMode: false } },
    });
    expect(off.container).toBeEmptyDOMElement();
  });

  it('tells the seller why the server closed their listing', () => {
    const closed = listingWith({
      state: 'closed',
      metadata: { inHandBlock: { words: 'pre-order', closed: true } },
    });
    render(<InHandPromise listing={closed} isOwnListing />, { messages });
    expect(screen.getByRole('status')).toHaveTextContent('it says “pre-order”');
  });

  it('says only "In hand" while buying is closed, and the date once it opens', () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-09T01:00:00Z'));
    const launch = mode => ({
      messages,
      initialState: { capeswapLaunchMode: { launch: { mode, buyingOpens: '2027-01-20' } } },
    });
    const closed = render(
      <InHandPromise listing={listingWith()} timeZone="America/New_York" />,
      launch('sellers_only')
    );
    expect(closed.container.textContent).toBe('In hand');
    closed.unmount();

    const open = render(
      <InHandPromise listing={listingWith()} timeZone="America/New_York" />,
      launch('open')
    );
    expect(open.container.textContent).toContain('In hand · ships by Fri, Dec 11');
  });
});
