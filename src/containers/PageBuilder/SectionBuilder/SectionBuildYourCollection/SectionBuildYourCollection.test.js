import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import { createCurrentUser } from '../../../../util/testData';
import configHeroDropPremium from '../../../../config/configHeroDropPremium';

import SectionBuildYourCollection, { buttonLink } from './SectionBuildYourCollection';

const { screen, within } = testingLibrary;

const KEY = 'HeroDrop.homeSections.buildYourCollection.button';

const buttonsOf = () =>
  within(screen.getByRole('list'))
    .getAllByRole('link')
    .map(link => [link.textContent, link.getAttribute('href')]);

describe('buttonLink()', () => {
  it('a price search, a plain link, or nothing for a link that leaves the site', () => {
    expect(buttonLink({ maxPrice: 25 }, {})).toBe('/s?price=0,25');
    expect(buttonLink({ link: '/l/new' }, {})).toBe('/l/new');
    expect(buttonLink({ link: 'https://example.com' }, {})).toBe(null);
  });

  it("'collection': the visitor's own collection, or the sign-up page", () => {
    expect(buttonLink({ link: 'collection' }, { ownUserId: 'u-1' })).toBe('/u/u-1?tab=collection');
    expect(buttonLink({ link: 'collection' }, { ownUserId: null })).toBe('/signup');
  });

  it("'premium': the Premium page, hidden while Premium is off", () => {
    expect(buttonLink({ link: 'premium' }, { premiumOn: true })).toBe('/premium');
    expect(buttonLink({ link: 'premium' }, { premiumOn: false })).toBe(null);
  });
});

describe('SectionBuildYourCollection', () => {
  it('signed out: the title with the year and nine buttons', () => {
    render(<SectionBuildYourCollection sectionId="build-your-collection" />);

    expect(
      screen.getByRole('region', { name: 'HeroDrop.homeSections.buildYourCollection.title' })
    ).toBeInTheDocument();
    expect(buttonsOf()).toEqual([
      [`🔥${KEY}.freshDrops`, '/s?sort=createdAt'],
      [`💸${KEY}.under25`, '/s?price=0,25'],
      [`🎁${KEY}.giftsUnder50`, '/s?price=0,50'],
      [`📦${KEY}.stillSealed`, '/s?pub_box=sealed'],
      [`🧸${KEY}.looseDisplayed`, '/s?pub_box=opened,no-box'],
      [`🧱${KEY}.legoSets`, '/s?pub_categoryLevel1=lego-sets'],
      [`📈${KEY}.collectionWorth`, '/signup'],
      [`⭐${KEY}.goPremium`, '/premium'],
      [`🚀${KEY}.startSelling`, '/l/new'],
    ]);
  });

  it('hides Go Premium while Premium is switched off, and keeps the other eight', () => {
    const before = configHeroDropPremium.premiumOn;
    configHeroDropPremium.premiumOn = false;
    try {
      render(<SectionBuildYourCollection />);
      const ids = buttonsOf().map(([text]) => text);
      expect(ids).toHaveLength(8);
      expect(ids).not.toContain(`⭐${KEY}.goPremium`);
    } finally {
      configHeroDropPremium.premiumOn = before;
    }
  });

  it('signed in: the collection button opens their own collection', () => {
    const currentUser = createCurrentUser('me-1');
    render(<SectionBuildYourCollection />, {
      initialState: { auth: { isAuthenticated: true }, user: { currentUser } },
    });
    const worth = screen.getByRole('link', { name: `${KEY}.collectionWorth` });
    expect(worth).toHaveAttribute('href', '/u/me-1?tab=collection');
  });

  it('the emoji are pictures only', () => {
    const { container } = render(<SectionBuildYourCollection />);
    container.querySelectorAll('[aria-hidden="true"]').forEach(el => {
      expect(el.textContent.length).toBeLessThanOrEqual(2);
    });
  });
});
