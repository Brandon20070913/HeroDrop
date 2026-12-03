import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';

import SectionFooter from './SectionFooter';

const { screen, within } = testingLibrary;

// In tests every text is shown as its own key
const SOCIAL_LABEL = 'HeroDrop.footer.socialLabel';
const NEWSLETTER_TITLE = 'HeroDrop.footer.newsletterTitle';
const NEWSLETTER_BUTTON = 'HeroDrop.footer.newsletterButton';
const DISCLAIMER = 'HeroDrop.footer.disclaimer';

const socialLink = (platform, url) => ({
  blockType: 'socialMediaLink',
  link: { fieldType: 'socialMediaLink', platform, url },
});

// The same shape as the footer content saved in Console
const footerFromConsole = {
  sectionId: 'footer',
  sectionType: 'footer',
  numberOfColumns: 3,
  slogan: { fieldType: 'text', content: 'A slogan from Console.' },
  copyright: { fieldType: 'text', content: '© A copyright line from Console.' },
  socialMediaLinks: [
    socialLink('instagram', 'https://www.instagram.com/example/'),
    socialLink('twitter', 'https://x.com/example'),
    socialLink('youtube', 'https://www.youtube.com/@example'),
  ],
  blocks: [
    {
      blockId: 'help',
      blockType: 'footerBlock',
      text: {
        fieldType: 'markdown',
        content: '**Help**\n\n- [Terms of Service](/terms-of-service)\n- [About](/p/about)',
      },
    },
  ],
};

// The small print holds two links inside one sentence, so this one text is given in full
const messages = {
  'HeroDrop.footer.newsletterSmallPrint': 'You agree to our {termsLink} and {privacyLink}.',
};

// Addresses are passed in here, so the tests do not depend on what configHeroDrop.js holds today
const renderFooter = (props = {}) =>
  render(<SectionFooter {...footerFromConsole} newsletterUrl="" redditUrl="" {...props} />, {
    messages,
  });

describe('SectionFooter', () => {
  it('shows one text tile per Console social link, in Console order', () => {
    renderFooter();

    const social = screen.getByRole('navigation', { name: SOCIAL_LABEL });
    const tiles = within(social).getAllByRole('link');
    expect(tiles.map(tile => tile.textContent)).toEqual(['Instagram', 'X', 'YouTube']);
    expect(tiles[0]).toHaveAttribute('href', 'https://www.instagram.com/example/');
    expect(tiles[0]).toHaveAttribute('target', '_blank');
    expect(tiles[0]).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('adds a Reddit tile only when a Reddit address is set', () => {
    renderFooter({ redditUrl: 'https://www.reddit.com/r/example/' });

    const reddit = screen.getByRole('link', { name: 'Reddit' });
    expect(reddit).toHaveAttribute('href', 'https://www.reddit.com/r/example/');
  });

  it('leaves out a social link with an unknown network or an unsafe address', () => {
    renderFooter({
      socialMediaLinks: [
        socialLink('myspace', 'https://myspace.example.com/'),
        socialLink('facebook', 'javascript:alert(1)'),
        socialLink('tiktok', 'https://www.tiktok.com/@example'),
      ],
    });

    const social = screen.getByRole('navigation', { name: SOCIAL_LABEL });
    const tiles = within(social).getAllByRole('link');
    expect(tiles.map(tile => tile.textContent)).toEqual(['TikTok']);
  });

  it('hides the newsletter side until a sign-up address is set', () => {
    renderFooter();

    expect(screen.queryByText(NEWSLETTER_TITLE)).not.toBeInTheDocument();
    expect(screen.queryByText(NEWSLETTER_BUTTON)).not.toBeInTheDocument();
  });

  it('hides the newsletter side when the address is not a full web address', () => {
    renderFooter({ newsletterUrl: 'example.com/newsletter' });

    expect(screen.queryByText(NEWSLETTER_BUTTON)).not.toBeInTheDocument();
  });

  it('shows the newsletter button and the small print links when the address is set', () => {
    renderFooter({ newsletterUrl: 'https://example.com/newsletter' });

    expect(screen.getByText(NEWSLETTER_TITLE)).toBeInTheDocument();
    const button = screen.getByText(NEWSLETTER_BUTTON).closest('a');
    expect(button).toHaveAttribute('href', 'https://example.com/newsletter');
    expect(button).toHaveAttribute('target', '_blank');

    const terms = screen.getByText('HeroDrop.footer.termsLink').closest('a');
    const privacy = screen.getByText('HeroDrop.footer.privacyLink').closest('a');
    expect(terms).toHaveAttribute('href', '/terms-of-service');
    expect(privacy).toHaveAttribute('href', '/privacy-policy');
  });

  it('leaves the red band out when there is nothing to put in it', () => {
    renderFooter({ socialMediaLinks: [] });

    expect(screen.queryByRole('navigation', { name: SOCIAL_LABEL })).not.toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.footer.followTitle')).not.toBeInTheDocument();
    // The gray part is still there
    expect(screen.getByText(DISCLAIMER)).toBeInTheDocument();
  });

  it('shows the wordmark, the Console texts, the Console links and the disclaimer', () => {
    renderFooter();

    expect(screen.getByText('HERODROP')).toBeInTheDocument();
    expect(screen.getByText('A slogan from Console.')).toBeInTheDocument();
    expect(screen.getByText('© A copyright line from Console.')).toBeInTheDocument();
    expect(screen.getByText(DISCLAIMER)).toBeInTheDocument();

    const column = screen.getByRole('navigation', { name: 'help' });
    expect(within(column).getByText('Help')).toBeInTheDocument();
    expect(within(column).getByRole('link', { name: 'Terms of Service' })).toHaveAttribute(
      'href',
      '/terms-of-service'
    );
    expect(within(column).getByRole('link', { name: 'About' })).toHaveAttribute('href', '/p/about');
  });
});
