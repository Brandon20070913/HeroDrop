import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import messages from '../../../../translations/en.json';

import SectionCapeSwapHero from './SectionCapeSwapHero';

const { screen, within } = testingLibrary;

describe('SectionCapeSwapHero', () => {
  it('says, in order: the headline, the line, three trust points and two buttons', () => {
    const { container } = render(<SectionCapeSwapHero sectionId="capeswap-hero" />, {
      messages,
    });

    const hero = container.querySelector('section#capeswap-hero');
    expect(
      within(hero).getByRole('heading', {
        level: 1,
        name: 'Buy and sell collectibles from the universes you love.',
      })
    ).toBeInTheDocument();
    expect(hero).toHaveTextContent(
      'Marvel, DC, Star Wars, Disney, Pixar, Harry Potter and LEGO. From fans, for fans.'
    );
    const points = within(hero)
      .getAllByRole('listitem')
      .map(item => item.textContent);
    expect(points).toEqual([
      'CapeSwap Guarantee',
      'No buyer fees',
      'Free to list, 10% when it sells',
    ]);
    // Each point has a small icon
    expect(hero.querySelectorAll('li svg')).toHaveLength(3);

    const links = within(hero).getAllByRole('link');
    expect(links.map(link => link.textContent)).toEqual(['Start selling', 'Shop now']);
    expect(links[0]).toHaveAttribute('href', '/sell');
    expect(links[1]).toHaveAttribute('href', '/s');

    // The words come in this order
    const text = hero.textContent;
    const order = ['Buy and sell', 'Marvel, DC', 'CapeSwap Guarantee', 'Start selling'];
    order.reduce((last, words) => {
      const at = text.indexOf(words);
      expect(at).toBeGreaterThan(last);
      return at;
    }, -1);
  });

  it('says "Browse listings" while buying is closed', () => {
    render(<SectionCapeSwapHero sectionId="capeswap-hero" />, {
      messages,
      initialState: {
        capeswapLaunchMode: { launch: { mode: 'sellers_only', buyingOpens: '2027-01-20' } },
      },
    });
    expect(screen.getByRole('link', { name: 'Browse listings' })).toHaveAttribute('href', '/s');
    expect(screen.queryByRole('link', { name: 'Shop now' })).toBeNull();
  });
});
