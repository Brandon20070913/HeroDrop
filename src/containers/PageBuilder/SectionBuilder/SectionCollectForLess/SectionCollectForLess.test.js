import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import { isGrandOpeningPromoOn } from '../../../../util/heroDropPromo';

import SectionCollectForLess from './SectionCollectForLess';

// The offer's dates are tested with the offer itself. Here each test says whether it is on.
jest.mock('../../../../util/heroDropPromo', () => ({
  ...jest.requireActual('../../../../util/heroDropPromo'),
  isGrandOpeningPromoOn: jest.fn(),
}));

const { screen, within } = testingLibrary;

const KEY = 'HeroDrop.homeSections.collectForLess';

const BUTTON_KEY = 'HeroDrop.homeSections.buildYourCollection.button';

// The first list is the four tiles; the second is the shortcut buttons under them
const tileLinks = () => {
  const list = screen.getAllByRole('list')[0];
  return within(list)
    .getAllByRole('link')
    .map(link => [link.textContent, link.getAttribute('href')]);
};

describe('SectionCollectForLess', () => {
  afterEach(() => {
    isGrandOpeningPromoOn.mockReset();
  });

  it('shows the title, the line, SEE ALL lowest price first, and four tiles', () => {
    isGrandOpeningPromoOn.mockReturnValue(true);
    render(<SectionCollectForLess sectionId="collect-for-less" />);

    const section = screen.getByRole('region', {
      name: `${KEY}.titleLine1 ${KEY}.titleLine2`,
    });
    expect(within(section).getByText(`${KEY}.text`)).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: `${KEY}.seeAllLabel` })).toHaveAttribute(
      'href',
      '/s?sort=-price'
    );

    expect(tileLinks()).toEqual([
      [`${KEY}.tile.giftsUnder50`, '/s?price=0,50'],
      [`${KEY}.tile.under25`, '/s?price=0,25'],
      [`${KEY}.tile.openBox`, '/s?pub_box=opened,no-box'],
      [`${KEY}.tile.bundles`, '/s?pub_categoryLevel1=bundles-lots'],
    ]);
  });

  it('the pictures are decoration, loaded as they come into view', () => {
    isGrandOpeningPromoOn.mockReturnValue(true);
    const { container } = render(<SectionCollectForLess />);
    const images = container.querySelectorAll('img');
    expect(images).toHaveLength(4);
    images.forEach(img => {
      expect(img).toHaveAttribute('alt', '');
      expect(img).toHaveAttribute('loading', 'lazy');
      expect(img.getAttribute('src')).toMatch(/^\/static\/home\/collect-.+\.jpg$/);
    });
  });

  it('has no grand opening tile: the big grand opening block is right above it', () => {
    isGrandOpeningPromoOn.mockReturnValue(true);
    const { unmount } = render(<SectionCollectForLess />);
    const whileOn = tileLinks();
    expect(screen.queryByText(`${KEY}.tile.grandOpening.text`)).not.toBeInTheDocument();
    unmount();

    isGrandOpeningPromoOn.mockReturnValue(false);
    render(<SectionCollectForLess />);
    expect(tileLinks()).toEqual(whileOn);
  });

  it('shows the Build Your Collection shortcut buttons under the tiles', () => {
    isGrandOpeningPromoOn.mockReturnValue(true);
    render(<SectionCollectForLess />);

    const buttons = screen.getByRole('list', { name: `${KEY}.moreWays` });
    expect(
      within(buttons)
        .getAllByRole('link')
        .map(link => [link.textContent, link.getAttribute('href')])
    ).toEqual([
      [`📦${BUTTON_KEY}.stillSealed`, '/s?pub_box=sealed'],
      [`🧱${BUTTON_KEY}.legoSets`, '/s?pub_categoryLevel1=lego-sets'],
      [`📈${BUTTON_KEY}.collectionWorth`, '/signup'],
    ]);
  });
});
