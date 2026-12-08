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

const tileLinks = () => {
  const list = screen.getByRole('list');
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
      [`${KEY}.tile.grandOpening${KEY}.tile.grandOpening.text`, '/s'],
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

  it('while the grand opening offer is off, a fresh drops tile takes its place', () => {
    isGrandOpeningPromoOn.mockReturnValue(false);
    render(<SectionCollectForLess />);

    const links = tileLinks();
    expect(links[0]).toEqual([`${KEY}.tile.fresh`, '/s?sort=createdAt']);
    expect(links).toHaveLength(4);
    expect(screen.queryByText(`${KEY}.tile.grandOpening.text`)).not.toBeInTheDocument();
  });
});
