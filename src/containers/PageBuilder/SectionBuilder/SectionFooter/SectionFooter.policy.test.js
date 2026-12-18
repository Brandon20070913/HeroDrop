import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import configHeroDropPolicy from '../../../../config/configHeroDropPolicy';

import SectionFooter from './SectionFooter';

// The footer with the policy links switched on, whichever way the real switch stands.
jest.mock('../../../../config/configHeroDropPolicy', () => ({
  __esModule: true,
  default: {
    linksOn: true,
    pages: { fees: 'fees', shipping: 'shipping', returns: 'returns-and-refunds' },
  },
}));
// Premium is off here, so these tests do not depend on that switch either.
jest.mock('../../../../config/configHeroDropPremium', () => ({
  __esModule: true,
  default: { premiumOn: false },
}));

const { screen, within } = testingLibrary;

const renderFooter = () =>
  render(
    <SectionFooter
      sectionId="footer"
      sectionType="footer"
      numberOfColumns={3}
      socialMediaLinks={[]}
      blocks={[]}
      newsletterUrl=""
      socialUrls={{}}
    />
  );

// The links of the "Help" group, as [words, address]
const helpLinks = () => {
  const nav = screen.getByRole('navigation', { name: 'HeroDrop.footer.linksLabel' });
  const help = within(nav)
    .getByRole('button', { name: 'HeroDrop.footer.group.help' })
    .closest('h3').parentElement;
  return within(help)
    .getAllByRole('link')
    .map(link => [link.textContent, link.getAttribute('href')]);
};

// In tests every text is shown as its own key
describe('SectionFooter and the policy pages', () => {
  afterEach(() => {
    configHeroDropPolicy.linksOn = true;
  });

  it('starts the Help group with Customer Service, then Fees, Shipping rules, and Returns and refunds', () => {
    renderFooter();
    expect(helpLinks().slice(0, 4)).toEqual([
      ['HeroDrop.footer.link.customerService', '/customer-service'],
      ['HeroDrop.footer.link.fees', '/p/fees'],
      ['HeroDrop.footer.link.shippingRules', '/p/shipping'],
      ['HeroDrop.footer.link.returns', '/p/returns-and-refunds'],
    ]);
  });

  it('keeps the other Help links after them', () => {
    renderFooter();
    expect(helpLinks().map(link => link[0])).toContain('HeroDrop.footer.link.translate');
  });

  it('leaves the three links out while they are switched off', () => {
    configHeroDropPolicy.linksOn = false;
    renderFooter();
    const words = helpLinks().map(link => link[0]);
    expect(words).not.toContain('HeroDrop.footer.link.fees');
    expect(words).not.toContain('HeroDrop.footer.link.shippingRules');
    expect(words).not.toContain('HeroDrop.footer.link.returns');
    expect(words).toContain('HeroDrop.footer.link.translate');
  });
});
