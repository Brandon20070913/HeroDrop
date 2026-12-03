import React from 'react';
import '@testing-library/jest-dom';

import {
  getHostedConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../util/testHelpers';

import ShopMenuBar from './ShopMenuBar';

const { screen, within } = testingLibrary;

// The order the owner gave the links in Console.
// "secondary" links (dropdown) and "primary" links (top bar) are mixed on purpose.
const customLinks = [
  { group: 'secondary', type: 'internal', text: 'Statues', href: '/s?pub_categoryLevel1=statues' },
  { group: 'primary', type: 'internal', text: 'Deals', href: '/s?sort=price' },
  { group: 'secondary', type: 'external', text: 'Blog', href: 'https://blog.example.com' },
  { group: 'primary', type: 'internal', text: 'About', href: '/p/about' },
];
const configWithLinks = { ...getHostedConfiguration(), topbar: { customLinks } };

// In tests every text is shown as its own key
const STRIP_TEXT = 'HeroDrop.guaranteeStrip';
const MENU_LABEL = 'HeroDrop.shopMenu.label';

describe('ShopMenuBar', () => {
  it('shows every Console link in Console order', () => {
    render(<ShopMenuBar showGuaranteeStrip={false} />, { config: configWithLinks });

    const menu = screen.getByRole('navigation', { name: MENU_LABEL });
    const links = within(menu).getAllByRole('link');
    expect(links.map(link => link.textContent)).toEqual(['Statues', 'Deals', 'Blog', 'About']);
  });

  it('sends each link to the right address', () => {
    render(<ShopMenuBar showGuaranteeStrip={false} />, { config: configWithLinks });

    const hrefOf = name => screen.getByRole('link', { name }).getAttribute('href');
    expect(hrefOf('Statues')).toEqual('/s?pub_categoryLevel1=statues');
    expect(hrefOf('Deals')).toEqual('/s?sort=price');
    expect(hrefOf('Blog')).toEqual('https://blog.example.com');
    expect(hrefOf('About')).toEqual('/p/about');
  });

  it('marks only the link named exactly "Deals"', () => {
    const links = [
      ...customLinks,
      { group: 'primary', type: 'internal', text: 'Deals of the week', href: '/s?sort=createdAt' },
    ];
    render(<ShopMenuBar showGuaranteeStrip={false} />, {
      config: { ...getHostedConfiguration(), topbar: { customLinks: links } },
    });

    expect(screen.getByRole('link', { name: 'Deals' })).toHaveClass('dealsLink');
    expect(screen.getByRole('link', { name: 'Statues' })).not.toHaveClass('dealsLink');
    expect(screen.getByRole('link', { name: 'Deals of the week' })).not.toHaveClass('dealsLink');
  });

  it('shows the guarantee strip only when it is switched on', () => {
    const { unmount } = render(<ShopMenuBar showGuaranteeStrip={true} />, {
      config: configWithLinks,
    });
    expect(screen.getByText(STRIP_TEXT)).toBeInTheDocument();
    unmount();

    render(<ShopMenuBar showGuaranteeStrip={false} />, { config: configWithLinks });
    expect(screen.queryByText(STRIP_TEXT)).not.toBeInTheDocument();
  });

  it('leaves the menu row out when Console has no links', () => {
    render(<ShopMenuBar showGuaranteeStrip={true} />);

    expect(screen.queryByRole('navigation', { name: MENU_LABEL })).not.toBeInTheDocument();
    expect(screen.getByText(STRIP_TEXT)).toBeInTheDocument();
  });

  it('shows nothing at all with no links and the strip switched off', () => {
    const { container } = render(<ShopMenuBar showGuaranteeStrip={false} />);

    expect(container).toBeEmptyDOMElement();
  });
});
