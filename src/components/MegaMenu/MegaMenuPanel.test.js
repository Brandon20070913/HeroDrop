import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { loadMegaMenuPhoto, peekMegaMenuPhoto } from './megaMenuPhoto';

import MegaMenuPanel from './MegaMenuPanel';

jest.mock('./megaMenuPhoto', () => ({
  loadMegaMenuPhoto: jest.fn(),
  peekMegaMenuPhoto: jest.fn(),
}));

const { screen } = testingLibrary;

const menu = { id: 'comics', emoji: '📚', promo: { id: 'promo', buttonLink: '/s' } };
const builtWith = parts => ({
  id: 'comics',
  layout: 'columns',
  emoji: '📚',
  shopAllLink: '/s?pub_categoryLevel1=comics',
  shopAllText: 'Shop all comics',
  columns: [],
  chips: [],
  tiles: [],
  ...parts,
});

describe('MegaMenuPanel', () => {
  beforeEach(() => {
    loadMegaMenuPhoto.mockImplementation(() => () => Promise.resolve(null));
    peekMegaMenuPhoto.mockImplementation(() => ({ done: true, listing: null }));
  });

  it('draws the link columns next to "Shop all" and the promo card', () => {
    const built = builtWith({
      columns: [
        { key: 'top', title: 'Top categories', links: [{ key: 'a', href: '/s?a', text: 'A' }] },
      ],
    });
    const { container } = render(<MegaMenuPanel id="p" menu={menu} built={built} />);
    expect(screen.getByRole('link', { name: 'A' })).toHaveAttribute('href', '/s?a');
    expect(container.querySelector('.card')).not.toHaveClass('cardCompact');
  });

  it('is a small card, not a wide empty panel, when a menu has no links', () => {
    const { container } = render(<MegaMenuPanel id="p" menu={menu} built={builtWith({})} />);
    expect(container.querySelector('.card')).toHaveClass('cardCompact');
    expect(container.querySelector('.body')).toHaveClass('bodyCompact');
    expect(screen.getByRole('link', { name: /Shop all comics/ })).toBeInTheDocument();
  });
});
