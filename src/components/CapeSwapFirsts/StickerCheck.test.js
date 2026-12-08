import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import messages from '../../translations/en.json';
import StickerCheck from './StickerCheck';

const { screen, userEvent } = testingLibrary;

const brandField = {
  key: 'brand',
  enumOptions: [
    { option: 'hot-toys', label: 'Hot Toys' },
    { option: 'gsc', label: 'Good Smile Company' },
    { option: 'funko', label: 'Funko' },
  ],
};

const listingWith = (publicData, images = []) => ({
  id: { uuid: 'listing-1' },
  attributes: { publicData },
  images,
});

const show = (listing, options = {}) =>
  render(
    <StickerCheck
      listing={listing}
      listingFields={[brandField]}
      onManageDisableScrolling={() => null}
    />,
    { messages, ...options }
  );

describe('StickerCheck', () => {
  // The photo window opens in the page's portal
  beforeAll(() => {
    const root = document.createElement('div');
    root.id = 'portal-root';
    document.body.appendChild(root);
  });

  it('shows "Sticker shown", which opens the close-up, and the default tip', async () => {
    const user = userEvent.setup();
    const listing = listingWith({ brand: 'hot-toys', imageLabels: { p2: 'sticker' } }, [
      { id: { uuid: 'p1' }, attributes: { variants: {} } },
      { id: { uuid: 'p2' }, attributes: { variants: {} } },
    ]);
    show(listing);
    expect(screen.getByText('Checking a Hot Toys sticker')).toBeInTheDocument();
    expect(screen.getByText(/A real sticker is sharp and shiny/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sticker shown' }));
    expect(screen.getByRole('heading', { name: 'The sticker or seal' })).toBeInTheDocument();
  });

  it('says "No sticker" when the seller said so, and matches the brand by its label', () => {
    show(listingWith({ brand: 'gsc', noSticker: true }));
    expect(screen.getByText('No sticker')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sticker shown' })).not.toBeInTheDocument();
    expect(screen.getByText('Checking a Good Smile Company sticker')).toBeInTheDocument();
  });

  it('shows nothing for a brand that is not on the list, or while it is off', () => {
    const other = show(listingWith({ brand: 'funko' }));
    expect(other.container).toBeEmptyDOMElement();
    const off = show(listingWith({ brand: 'hot-toys' }), {
      initialState: { capeswapFirsts: { switches: { stickerCheck: false }, familyMode: false } },
    });
    expect(off.container).toBeEmptyDOMElement();
  });

  it('never says the item is authentic, verified or genuine', () => {
    const { container } = show(
      listingWith({ brand: 'hot-toys', imageLabels: { p1: 'sticker' } }, [
        { id: { uuid: 'p1' }, attributes: { variants: {} } },
      ])
    );
    expect(container.textContent).not.toMatch(/authentic|verified|genuine/i);
  });
});
