import React from 'react';
import '@testing-library/jest-dom';

import { fakeIntl } from '../../../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';

import TopbarMobileMenu from './TopbarMobileMenu';

const { screen, fireEvent, within } = testingLibrary;

const customLinks = [
  {
    group: 'primary',
    type: 'internal',
    text: 'Comics',
    href: '/s?pub_categoryLevel1=comics',
    route: { name: 'SearchPage', params: {}, to: { search: '?pub_categoryLevel1=comics' } },
  },
  {
    group: 'primary',
    type: 'internal',
    text: 'About',
    href: '/p/about',
    route: { name: 'CMSPage', params: { pageId: 'about' }, to: {} },
  },
];

const props = {
  isAuthenticated: false,
  currentUser: null,
  customLinks,
  showCreateListingsLink: true,
  marketplaceName: 'HeroDrop',
  intl: fakeIntl,
  onLogout: () => {},
};

// In tests every text is shown as its own key
const KEY = 'HeroDrop.megaMenu.comics';

describe('TopbarMobileMenu with shop bar menus', () => {
  it('shows an item with a menu as a drawer with the same links, and no promo card', () => {
    render(<TopbarMobileMenu {...props} />);

    const toggle = screen.getByRole('button', { name: 'Comics' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(`${KEY}.top.keyIssues`)).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const drawer = document.getElementById(toggle.getAttribute('aria-controls'));

    expect(within(drawer).getByRole('link', { name: /shopAll/ })).toHaveAttribute(
      'href',
      '/s?pub_categoryLevel1=comics'
    );
    expect(within(drawer).getByRole('link', { name: `${KEY}.top.graded` })).toHaveAttribute(
      'href',
      '/s?pub_categoryLevel1=comics&pub_gradingCompany=cgc,cbcs,psa,afa,other,beckett,sgc'
    );
    expect(within(drawer).getByRole('list', { name: `${KEY}.hot.title` })).toBeInTheDocument();
    expect(within(drawer).queryByText(`${KEY}.promo.title`)).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(screen.queryByText(`${KEY}.top.keyIssues`)).not.toBeInTheDocument();
  });

  it('keeps a link without a menu as a plain link', () => {
    render(<TopbarMobileMenu {...props} />);
    expect(screen.getByRole('link', { name: 'About' })).toHaveAttribute('href', '/p/about');
  });
});
