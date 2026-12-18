import React from 'react';
import '@testing-library/jest-dom';

import {
  getHostedConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../../../util/testHelpers';

import SectionFooter from './SectionFooter';
import {
  getConsoleGroups,
  getFilterGroups,
  getOutsideUrl,
  getSecureUrl,
  getSocialLinks,
  withCurrentYear,
} from './SectionFooter.helpers';

// Premium is switched off for these tests, whichever way the real switch stands.
// SectionFooter.premium.test.js has the footer with Premium switched on.
jest.mock('../../../../config/configHeroDropPremium', () => ({
  __esModule: true,
  default: { premiumOn: false },
}));

// The links to the policy pages are switched off too. SectionFooter.policy.test.js has the
// footer with them switched on.
jest.mock('../../../../config/configHeroDropPolicy', () => ({
  __esModule: true,
  default: { linksOn: false, pages: {} },
}));

const { screen, within, userEvent } = testingLibrary;

// In tests every text is shown as its own key
const LINKS_LABEL = 'HeroDrop.footer.linksLabel';
const SOCIAL_LABEL = 'HeroDrop.footer.socialLabel';
const NEWSLETTER_TITLE = 'HeroDrop.footer.newsletterTitle';
const NEWSLETTER_BUTTON = 'HeroDrop.footer.newsletterButton';
const DISCLAIMER = 'HeroDrop.footer.disclaimer';

const socialLink = (platform, url) => ({
  blockType: 'socialMediaLink',
  link: { fieldType: 'socialMediaLink', platform, url },
});

const footerBlock = (blockId, content) => ({
  blockId,
  blockType: 'footerBlock',
  text: { fieldType: 'markdown', content },
});

// The same shape as the footer content saved in Console today:
// one block of links that has no heading
const footerFromConsole = {
  sectionId: 'footer',
  sectionType: 'footer',
  numberOfColumns: 3,
  slogan: { fieldType: 'text', content: 'A slogan from Console.' },
  copyright: { fieldType: 'text', content: '© A copyright line from Console.' },
  socialMediaLinks: [
    socialLink('instagram', 'https://www.instagram.com/example/'),
    socialLink('tiktok', 'https://www.tiktok.com/@example'),
    socialLink('youtube', 'https://www.youtube.com/@example'),
  ],
  blocks: [
    footerBlock(
      'terms-and-privacy',
      '- [Terms of Service](/terms-of-service)\n- [Privacy Policy](/privacy-policy)'
    ),
  ],
};

// A "select one" listing field that shoppers can filter by
const filterField = (key, label, options) => ({
  key,
  label,
  scope: 'public',
  schemaType: 'enum',
  enumOptions: options.map(([option, optionLabel]) => ({ option, label: optionLabel })),
  filterConfig: { indexForSearch: true, label, group: 'primary' },
  showConfig: { label, isDetail: true },
  saveConfig: { label, isRequired: false },
});

const universeField = filterField('universe', 'Universe', [
  ['marvel', 'Marvel'],
  ['dc', 'DC'],
  ['star-wars', 'Star Wars'],
]);
const conditionField = filterField('condition', 'Condition', [
  ['new-sealed', 'New or sealed'],
  ['like-new', 'Like new'],
]);

// Settings in the shape Console sends them: two categories, the category filter switched on,
// and the two listing fields the footer reads
const hostedConfig = (overrides = {}) => {
  const base = getHostedConfiguration();
  return {
    ...base,
    categories: {
      categories: [
        { id: 'comics', name: 'Comics', subcategories: [] },
        { id: 'action-figures', name: 'Action figures', subcategories: [] },
      ],
    },
    listingFields: { listingFields: [universeField, conditionField] },
    search: {
      ...base.search,
      mainSearch: { searchType: 'keywords' },
      categoryFilter: { enabled: true, schemaType: 'category' },
    },
    ...overrides,
  };
};

// A social link's label holds the name of its network, so that text is given in full
const messages = {
  'HeroDrop.footer.socialLinkLabel': 'HeroDrop on {platform}',
  'HeroDrop.footer.copyright': '© {year} HeroDrop',
};

// Addresses are passed in here, so the tests do not depend on what configHeroDrop.js (and the
// REACT_APP_SOCIAL_* settings it reads) holds today
const renderFooter = (props = {}, config = hostedConfig()) =>
  render(<SectionFooter {...footerFromConsole} newsletterUrl="" socialUrls={{}} {...props} />, {
    messages,
    config,
  });

// All four social settings set
const allSocialUrls = {
  tiktok: 'https://www.tiktok.com/@capeswap',
  youtube: 'https://www.youtube.com/@capeswap',
  reddit: 'https://www.reddit.com/r/capeswap/',
  discord: 'https://discord.gg/capeswap',
};

const getLinksNav = () => screen.getByRole('navigation', { name: LINKS_LABEL });

// Each group has one button (its heading on a phone). The group is the box around its heading.
const getGroupTitles = () =>
  within(getLinksNav())
    .getAllByRole('button')
    .map(button => button.textContent);
const getGroup = title =>
  within(getLinksNav())
    .getByRole('button', { name: title })
    .closest('h3').parentElement;
const getGroupLinks = title =>
  within(getGroup(title))
    .getAllByRole('link')
    .map(link => [link.textContent, link.getAttribute('href')]);

describe('SectionFooter', () => {
  describe('row 1: About, Help, Sell', () => {
    it('shows the starter groups while Console has no block that begins with a heading', () => {
      renderFooter();

      expect(getGroupTitles().slice(0, 3)).toEqual([
        'HeroDrop.footer.group.about',
        'HeroDrop.footer.group.help',
        'HeroDrop.footer.group.sell',
      ]);
      expect(getGroupLinks('HeroDrop.footer.group.about')).toEqual([
        ['HeroDrop.footer.link.about', '/p/about'],
        ['HeroDrop.footer.link.howItWorks', '/p/about#how-it-works'],
        ['HeroDrop.footer.link.buyerRules', '/terms-of-service'],
      ]);
      expect(getGroupLinks('HeroDrop.footer.group.help')).toEqual([
        ['HeroDrop.footer.link.customerService', '/customer-service'],
        ['HeroDrop.footer.link.translate', '/translate'],
        ['HeroDrop.footer.link.favorites', '/favorites'],
        ['HeroDrop.footer.link.cart', '/cart'],
      ]);
      expect(getGroupLinks('HeroDrop.footer.group.sell')).toEqual([
        ['HeroDrop.footer.link.startSelling', '/l/new'],
      ]);
    });

    it('does not show a Console block without a heading as a group', () => {
      renderFooter();

      // "Terms of Service" and "Privacy Policy" are in the small print, written in code
      const nav = getLinksNav();
      expect(within(nav).queryByRole('link', { name: 'Terms of Service' })).toBeNull();
      expect(within(nav).queryByRole('link', { name: 'Privacy Policy' })).toBeNull();
    });

    it('leaves out a starter link to a page the site does not have, and a group left empty', () => {
      renderFooter({
        starterGroups: [
          {
            id: 'about',
            title: 'HeroDrop.footer.group.about',
            links: [
              { label: 'HeroDrop.footer.link.about', page: 'CMSPage', params: { pageId: 'about' } },
              { label: 'A page that was never built', page: 'NoSuchPage' },
            ],
          },
          {
            id: 'help',
            title: 'HeroDrop.footer.group.help',
            links: [{ label: 'Another page that was never built', page: 'AlsoNoSuchPage' }],
          },
        ],
      });

      expect(getGroupTitles()).not.toContain('HeroDrop.footer.group.help');
      expect(getGroupLinks('HeroDrop.footer.group.about')).toEqual([
        ['HeroDrop.footer.link.about', '/p/about'],
      ]);
    });

    it('shows the Console groups instead, once Console has blocks that begin with a heading', () => {
      renderFooter({
        blocks: [
          footerBlock(
            'about',
            '## About\n\n- [About HeroDrop](/p/about)\n- [Shipping](/p/shipping)\n- [Not a real link](javascript:alert(1))'
          ),
          footerBlock('help', '**Help**\n\n- [Contact us](mailto:help@example.com)'),
          footerBlock('legal', '- [Terms of Service](/terms-of-service)'),
        ],
      });

      expect(getGroupTitles().slice(0, 2)).toEqual(['About', 'Help']);
      expect(getGroupTitles()).not.toContain('HeroDrop.footer.group.sell');
      expect(getGroupLinks('About')).toEqual([
        ['About HeroDrop', '/p/about'],
        ['Shipping', '/p/shipping'],
      ]);
      expect(getGroupLinks('Help')).toEqual([['Contact us', 'mailto:help@example.com']]);
    });
  });

  describe('row 2: Universes, Categories, Condition', () => {
    it('builds the three groups from the listing settings, each link with its filter on', () => {
      renderFooter();

      expect(getGroupTitles().slice(3)).toEqual([
        'HeroDrop.footer.group.universes',
        'HeroDrop.footer.group.categories',
        'HeroDrop.footer.group.condition',
      ]);
      expect(getGroupLinks('HeroDrop.footer.group.universes')).toEqual([
        ['Marvel', '/s?pub_universe=marvel'],
        ['DC', '/s?pub_universe=dc'],
        ['Star Wars', '/s?pub_universe=star-wars'],
        ['HeroDrop.footer.link.allUniverses', '/s'],
      ]);
      expect(getGroupLinks('HeroDrop.footer.group.categories')).toEqual([
        ['Comics', '/s?pub_categoryLevel1=comics'],
        ['Action figures', '/s?pub_categoryLevel1=action-figures'],
        ['HeroDrop.footer.link.allCategories', '/s'],
      ]);
      expect(getGroupLinks('HeroDrop.footer.group.condition')).toEqual([
        ['New or sealed', '/s?pub_condition=new-sealed'],
        ['Like new', '/s?pub_condition=like-new'],
      ]);
    });

    it('shows universe names as plain words, never as pictures', () => {
      renderFooter();

      const group = getGroup('HeroDrop.footer.group.universes');
      expect(group.querySelectorAll('img')).toHaveLength(0);
      within(group)
        .getAllByRole('link')
        .forEach(link => expect(link.querySelector('svg')).toBeNull());
    });

    it('leaves out a group whose setting is missing', () => {
      // No universe field, no condition field, no categories
      renderFooter({}, getHostedConfiguration());

      expect(getGroupTitles()).toEqual([
        'HeroDrop.footer.group.about',
        'HeroDrop.footer.group.help',
        'HeroDrop.footer.group.sell',
      ]);
    });

    it('leaves out the categories when the category filter is switched off', () => {
      const base = hostedConfig();
      renderFooter(
        {},
        {
          ...base,
          search: { ...base.search, categoryFilter: { enabled: false, schemaType: 'category' } },
        }
      );

      expect(getGroupTitles().slice(3)).toEqual([
        'HeroDrop.footer.group.universes',
        'HeroDrop.footer.group.condition',
      ]);
    });
  });

  describe('link groups on a phone', () => {
    it('starts with every group closed, and opens and closes a group when its row is tapped', async () => {
      const user = userEvent.setup();
      renderFooter();

      const buttons = within(getLinksNav()).getAllByRole('button');
      expect(buttons).toHaveLength(6);
      buttons.forEach(button => expect(button).toHaveAttribute('aria-expanded', 'false'));

      const about = screen.getByRole('button', { name: 'HeroDrop.footer.group.about' });
      const list = document.getElementById(about.getAttribute('aria-controls'));
      expect(list).toContainElement(screen.getByText('HeroDrop.footer.link.about'));
      expect(list).not.toHaveClass('linksOpen');

      await user.click(about);
      expect(about).toHaveAttribute('aria-expanded', 'true');
      expect(list).toHaveClass('linksOpen');

      // Opening one group leaves the others as they were
      const help = screen.getByRole('button', { name: 'HeroDrop.footer.group.help' });
      expect(help).toHaveAttribute('aria-expanded', 'false');
      await user.click(help);
      expect(about).toHaveAttribute('aria-expanded', 'true');
      expect(help).toHaveAttribute('aria-expanded', 'true');

      await user.click(about);
      expect(about).toHaveAttribute('aria-expanded', 'false');
      expect(list).not.toHaveClass('linksOpen');
    });

    it('gives every list its own ID', () => {
      renderFooter();

      const ids = within(getLinksNav())
        .getAllByRole('button')
        .map(button => button.getAttribute('aria-controls'));
      expect(new Set(ids).size).toBe(ids.length);
      ids.forEach(id => expect(document.getElementById(id)).not.toBeNull());
    });
  });

  describe('brand block', () => {
    it('shows the CAPESWAP sticker as a link to the home page, and the Console slogan', () => {
      renderFooter();

      const logo = screen.getByText('CAPESWAP').closest('a');
      expect(logo).toHaveAttribute('href', '/');
      expect(screen.getByText('A slogan from Console.')).toBeInTheDocument();
    });

    it('shows Instagram from Console and leaves out its TikTok and YouTube links', () => {
      renderFooter();

      const social = screen.getByRole('navigation', { name: SOCIAL_LABEL });
      const links = within(social).getAllByRole('link');
      expect(links.map(link => link.getAttribute('title'))).toEqual(['Instagram']);
      expect(links[0]).toHaveAttribute('href', 'https://www.instagram.com/example/');
      // The old name's accounts typed in Console are never linked
      expect(document.querySelector('a[href*="tiktok.com/@example"]')).toBeNull();
      expect(document.querySelector('a[href*="youtube.com/@example"]')).toBeNull();
    });

    it('adds TikTok, YouTube, Reddit and Discord after Console links, each from its setting', () => {
      renderFooter({ socialUrls: allSocialUrls });

      const social = screen.getByRole('navigation', { name: SOCIAL_LABEL });
      const links = within(social).getAllByRole('link');
      expect(links.map(link => link.getAttribute('title'))).toEqual([
        'Instagram',
        'TikTok',
        'YouTube',
        'Reddit',
        'Discord',
      ]);
      expect(links.map(link => link.getAttribute('href'))).toEqual([
        'https://www.instagram.com/example/',
        'https://www.tiktok.com/@capeswap',
        'https://www.youtube.com/@capeswap',
        'https://www.reddit.com/r/capeswap/',
        'https://discord.gg/capeswap',
      ]);

      links.forEach(link => {
        // Each link opens in a new tab
        expect(link).toHaveAttribute('target', '_blank');
        expect(link).toHaveAttribute('rel', 'noopener noreferrer');
        // Each link is an icon alone: no words to see, one picture
        expect(link).toHaveTextContent('');
        expect(link.querySelectorAll('svg')).toHaveLength(1);
      });
    });

    it('gives each icon link a label that says where it goes', () => {
      renderFooter({ socialUrls: allSocialUrls });

      const social = screen.getByRole('navigation', { name: SOCIAL_LABEL });
      const links = within(social).getAllByRole('link');
      expect(links.map(link => link.getAttribute('aria-label'))).toEqual([
        'HeroDrop on Instagram',
        'HeroDrop on TikTok',
        'HeroDrop on YouTube',
        'HeroDrop on Reddit',
        'HeroDrop on Discord',
      ]);
      expect(screen.getByRole('link', { name: 'HeroDrop on Instagram' })).toBe(links[0]);
    });

    it('shows only the networks whose setting is a full https:// address', () => {
      renderFooter({
        socialUrls: {
          tiktok: '',
          youtube: 'http://www.youtube.com/@capeswap',
          reddit: 'reddit.com/r/capeswap',
          discord: '  https://discord.gg/capeswap  ',
        },
      });

      const social = screen.getByRole('navigation', { name: SOCIAL_LABEL });
      const links = within(social).getAllByRole('link');
      expect(links.map(link => link.getAttribute('title'))).toEqual(['Instagram', 'Discord']);
      expect(links[1]).toHaveAttribute('href', 'https://discord.gg/capeswap');
    });

    it('leaves out a social link with an unknown network or an unsafe address', () => {
      renderFooter({
        socialMediaLinks: [
          socialLink('myspace', 'https://myspace.example.com/'),
          socialLink('facebook', 'javascript:alert(1)'),
          socialLink('instagram', 'https://www.instagram.com/example/'),
        ],
      });

      const social = screen.getByRole('navigation', { name: SOCIAL_LABEL });
      const links = within(social).getAllByRole('link');
      expect(links.map(link => link.getAttribute('title'))).toEqual(['Instagram']);
      expect(links[0]).toHaveAttribute('href', 'https://www.instagram.com/example/');
    });

    it('leaves the row of icons out when there is no social link', () => {
      renderFooter({ socialMediaLinks: [] });
      expect(screen.queryByRole('navigation', { name: SOCIAL_LABEL })).not.toBeInTheDocument();
    });

    it('hides the newsletter part until a sign-up address is set', () => {
      renderFooter();

      expect(screen.queryByText(NEWSLETTER_TITLE)).not.toBeInTheDocument();
      expect(screen.queryByText(NEWSLETTER_BUTTON)).not.toBeInTheDocument();
    });

    it('hides the newsletter part when the address is not a full web address', () => {
      renderFooter({ newsletterUrl: 'example.com/newsletter' });

      expect(screen.queryByText(NEWSLETTER_TITLE)).not.toBeInTheDocument();
      expect(screen.queryByText(NEWSLETTER_BUTTON)).not.toBeInTheDocument();
    });

    it('shows the newsletter title and button when the address is set', () => {
      renderFooter({ newsletterUrl: 'https://example.com/newsletter' });

      expect(screen.getByText(NEWSLETTER_TITLE)).toBeInTheDocument();
      const button = screen.getByText(NEWSLETTER_BUTTON).closest('a');
      expect(button).toHaveAttribute('href', 'https://example.com/newsletter');
      expect(button).toHaveAttribute('target', '_blank');
      expect(button).toHaveAttribute('rel', 'noopener noreferrer');
    });
  });

  describe('small print', () => {
    it('shows the Console copyright line, the two legal links and the disclaimer', () => {
      renderFooter();

      expect(screen.getByText('© A copyright line from Console.')).toBeInTheDocument();
      expect(screen.getByText('HeroDrop.footer.privacyLink').closest('a')).toHaveAttribute(
        'href',
        '/privacy-policy'
      );
      expect(screen.getByText('HeroDrop.footer.termsLink').closest('a')).toHaveAttribute(
        'href',
        '/terms-of-service'
      );
      expect(screen.getByText(DISCLAIMER)).toBeInTheDocument();
    });

    it("puts this year in Console's copyright line, so it never goes out of date", () => {
      const year = new Date().getFullYear();
      renderFooter({
        copyright: { fieldType: 'text', content: '© 2026 CapeSwap. All rights reserved.' },
      });

      expect(screen.getByText(`© ${year} CapeSwap. All rights reserved.`)).toBeInTheDocument();
    });

    it("writes the copyright line itself, with this year, when Console's is empty", () => {
      renderFooter({ copyright: { fieldType: 'text', content: '  ' } });

      expect(screen.getByText(`© ${new Date().getFullYear()} HeroDrop`)).toBeInTheDocument();
    });

    it('holds no badge and no picture besides the icons', () => {
      const { container } = renderFooter();
      expect(container.querySelectorAll('img')).toHaveLength(0);
    });
  });
});

describe('SectionFooter helpers', () => {
  describe('withCurrentYear', () => {
    it('changes the year after ©, (c) or Copyright to this year', () => {
      expect(withCurrentYear('© 2026 CapeSwap. All rights reserved.', 2031)).toBe(
        '© 2031 CapeSwap. All rights reserved.'
      );
      expect(withCurrentYear('©2025 CapeSwap', 2027)).toBe('©2027 CapeSwap');
      expect(withCurrentYear('(c) 2026 CapeSwap', 2027)).toBe('(c) 2027 CapeSwap');
      expect(withCurrentYear('Copyright 2026 CapeSwap', 2027)).toBe('Copyright 2027 CapeSwap');
    });
    it('leaves a line without a year, and other numbers, as they are', () => {
      expect(withCurrentYear('© CapeSwap', 2027)).toBe('© CapeSwap');
      expect(withCurrentYear('CapeSwap, since 2026', 2027)).toBe('CapeSwap, since 2026');
      expect(withCurrentYear(null, 2027)).toBe(null);
    });
  });

  describe('getOutsideUrl', () => {
    it('takes a full web address only', () => {
      expect(getOutsideUrl('https://example.com/news')).toBe('https://example.com/news');
      expect(getOutsideUrl('  http://example.com  ')).toBe('http://example.com');
      expect(getOutsideUrl('example.com')).toBeNull();
      expect(getOutsideUrl('/p/newsletter')).toBeNull();
      expect(getOutsideUrl('javascript:alert(1)')).toBeNull();
      expect(getOutsideUrl('')).toBeNull();
      expect(getOutsideUrl(undefined)).toBeNull();
    });
  });

  describe('getSecureUrl', () => {
    it('takes a full https:// address only', () => {
      expect(getSecureUrl('https://discord.gg/abc')).toBe('https://discord.gg/abc');
      expect(getSecureUrl('  https://www.tiktok.com/@a  ')).toBe('https://www.tiktok.com/@a');
      expect(getSecureUrl('http://www.reddit.com/r/a')).toBeNull();
      expect(getSecureUrl('www.youtube.com/@a')).toBeNull();
      expect(getSecureUrl('https://')).toBeNull();
      expect(getSecureUrl('javascript:alert(1)')).toBeNull();
      expect(getSecureUrl('')).toBeNull();
      expect(getSecureUrl(undefined)).toBeNull();
    });
  });

  describe('getSocialLinks', () => {
    it('takes nothing as an empty list', () => {
      expect(getSocialLinks(undefined, {})).toEqual([]);
      expect(getSocialLinks(null, undefined)).toEqual([]);
    });

    it('keeps Instagram as Console has it, and drops TikTok and YouTube from Console', () => {
      const fromConsole = [
        socialLink('instagram', 'https://www.instagram.com/capeswap.official/'),
        socialLink('tiktok', 'https://www.tiktok.com/@drophero.official?lang=en'),
        socialLink('youtube', 'https://www.youtube.com/@HeroDrop.official'),
      ];
      expect(getSocialLinks(fromConsole, {}).map(link => [link.name, link.href])).toEqual([
        ['Instagram', 'https://www.instagram.com/capeswap.official/'],
      ]);
    });

    it('uses the setting address in place of a Console one', () => {
      const links = getSocialLinks(
        [
          socialLink('tiktok', 'https://www.tiktok.com/@drophero.official'),
          socialLink('instagram', 'https://www.instagram.com/example/'),
        ],
        { tiktok: 'https://www.tiktok.com/@capeswap', discord: 'https://discord.gg/abc' }
      );
      expect(links.map(link => [link.name, link.href])).toEqual([
        ['Instagram', 'https://www.instagram.com/example/'],
        ['TikTok', 'https://www.tiktok.com/@capeswap'],
        ['Discord', 'https://discord.gg/abc'],
      ]);
      links.forEach(link => expect(typeof link.Icon).toBe('function'));
    });

    it('shows Reddit and Discord only when set', () => {
      const names = urls => getSocialLinks([], urls).map(link => link.name);
      expect(names({})).toEqual([]);
      expect(names({ reddit: 'https://www.reddit.com/r/a/' })).toEqual(['Reddit']);
      expect(names({ discord: 'https://discord.gg/a' })).toEqual(['Discord']);
      expect(names(allSocialUrls)).toEqual(['TikTok', 'YouTube', 'Reddit', 'Discord']);
    });
  });

  describe('getConsoleGroups', () => {
    it('reads a heading written in any of the usual ways', () => {
      const groups = getConsoleGroups([
        footerBlock('a', '## About\n- [One](/one)'),
        footerBlock('b', '**Help**\n\n- [Two](/two)'),
        footerBlock('c', '\n\n### **Sell**\n- [Three](/three)'),
        footerBlock('d', '__Shop__\n[Four](/four)'),
        footerBlock('e', '# Closed heading #\n* [Five](/five)'),
      ]);

      expect(groups.map(group => group.title)).toEqual([
        'About',
        'Help',
        'Sell',
        'Shop',
        'Closed heading',
      ]);
      expect(groups.map(group => group.links.map(link => link.href))).toEqual([
        ['/one'],
        ['/two'],
        ['/three'],
        ['/four'],
        ['/five'],
      ]);
    });

    it('gives every group its own ID', () => {
      const groups = getConsoleGroups([
        footerBlock('a', '## About\n- [One](/one)'),
        footerBlock('b', 'No heading\n- [Skipped](/skipped)'),
        footerBlock('c', '## Help\n- [Two](/two)'),
      ]);
      expect(groups.map(group => group.id)).toEqual(['console-0', 'console-2']);
    });

    it('skips a block without a heading, and a block without a link', () => {
      expect(
        getConsoleGroups([
          footerBlock('a', '- [Terms of Service](/terms-of-service)'),
          footerBlock('b', 'Just a sentence.\n\n- [One](/one)'),
          footerBlock('c', '## Heading alone'),
          footerBlock('d', '## Heading\n\nWords but no link.'),
          footerBlock('e', ''),
          { blockId: 'f', blockType: 'footerBlock' },
        ])
      ).toEqual([]);
      expect(getConsoleGroups(undefined)).toEqual([]);
      expect(getConsoleGroups(null)).toEqual([]);
    });

    it('keeps links to this site, full web addresses and email addresses, and drops the rest', () => {
      const [group] = getConsoleGroups([
        footerBlock(
          'a',
          [
            '## Help',
            '- [A page](/p/shipping)',
            '- [A part of a page](/p/about#how-it-works)',
            '- [Another site](https://example.com/help "Help")',
            '- [Email](mailto:help@example.com)',
            '- [**Bold words**](/p/bold)',
            '- [Script](javascript:alert(1))',
            '- [Another site in disguise](//example.com)',
            '- [No address at all](shipping)',
            '- [Data](data:text/html,hello)',
          ].join('\n')
        ),
      ]);

      expect(group.links.map(link => [link.label, link.href])).toEqual([
        ['A page', '/p/shipping'],
        ['A part of a page', '/p/about#how-it-works'],
        ['Another site', 'https://example.com/help'],
        ['Email', 'mailto:help@example.com'],
        ['Bold words', '/p/bold'],
      ]);
    });
  });

  describe('getFilterGroups', () => {
    // The settings in the shape the site works with, after they are merged
    const appConfig = {
      listing: { listingFields: [universeField, conditionField] },
      categoryConfiguration: {
        key: 'categoryLevel',
        scope: 'public',
        categoryLevelKeys: ['categoryLevel1'],
        categories: [{ id: 'comics', name: 'Comics', subcategories: [] }],
      },
      search: {
        defaultFilters: [
          {
            key: 'categoryLevel',
            schemaType: 'category',
            scope: 'public',
            isNestedEnum: true,
            nestedParams: ['categoryLevel1'],
          },
        ],
      },
    };

    it('builds one link per option, with the filter in the address', () => {
      const groups = getFilterGroups(appConfig);

      expect(groups.map(group => group.id)).toEqual(['universes', 'categories', 'condition']);
      expect(groups[0].links).toEqual([
        { key: 'marvel', label: 'Marvel', search: '?pub_universe=marvel' },
        { key: 'dc', label: 'DC', search: '?pub_universe=dc' },
        { key: 'star-wars', label: 'Star Wars', search: '?pub_universe=star-wars' },
      ]);
      expect(groups[1].links).toEqual([
        { key: 'comics', label: 'Comics', search: '?pub_categoryLevel1=comics' },
      ]);
      expect(groups[2].links.map(link => link.search)).toEqual([
        '?pub_condition=new-sealed',
        '?pub_condition=like-new',
      ]);
      // "All universes" and "All categories", but no "All" under Condition
      expect(groups.map(group => !!group.allLabel)).toEqual([true, true, false]);
    });

    it('leaves out a field that shoppers cannot filter by', () => {
      const notAFilter = { ...universeField, filterConfig: { indexForSearch: false } };
      const freeText = { ...conditionField, schemaType: 'text' };
      const groups = getFilterGroups({
        ...appConfig,
        listing: { listingFields: [notAFilter, freeText] },
      });

      expect(groups.map(group => group.id)).toEqual(['categories']);
    });

    it('reads other field IDs when they are given', () => {
      const groups = getFilterGroups(
        { listing: { listingFields: [{ ...universeField, key: 'franchise' }] } },
        { universeFieldKey: 'franchise', conditionFieldKey: 'state' }
      );

      expect(groups.map(group => group.id)).toEqual(['universes']);
      expect(groups[0].links[0].search).toBe('?pub_franchise=marvel');
    });

    it('gives nothing when there are no settings', () => {
      expect(getFilterGroups(undefined)).toEqual([]);
      expect(getFilterGroups({})).toEqual([]);
    });
  });
});
