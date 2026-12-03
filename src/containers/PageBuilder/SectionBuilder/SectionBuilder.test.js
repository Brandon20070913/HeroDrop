import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';

import SectionBuilder from './SectionBuilder';

const { screen, within } = testingLibrary;

const heroSection = sectionId => ({
  sectionType: 'hero',
  sectionId,
  sectionName: 'Marketplace introduction',
  title: { fieldType: 'heading1', content: 'Console hero title' },
  description: { fieldType: 'paragraph', content: 'Console hero description.' },
  callToAction: { fieldType: 'internalButtonLink', content: 'Shop all', href: '/s' },
  // The owner's picture and white text color are not used by the cream panel
  appearance: { fieldType: 'customAppearance', textColor: 'white', backgroundColor: '#000000' },
});

const bannerSection = extra => ({
  sectionType: 'columns',
  sectionId: 'grand-opening',
  sectionName: 'Banner',
  title: { fieldType: 'heading2', content: 'Console banner title' },
  description: { fieldType: 'paragraph', content: 'Console banner text.' },
  callToAction: { fieldType: 'internalButtonLink', content: 'Shop the opening', href: '/s' },
  appearance: { fieldType: 'defaultAppearance' },
  ...extra,
});

const columnsSection = {
  sectionType: 'columns',
  sectionId: 'why',
  sectionName: 'Why',
  numColumns: 2,
  title: { fieldType: 'heading2', content: 'Console section title.' },
  description: { fieldType: 'paragraph', content: 'Console section description.' },
  callToAction: { fieldType: 'internalButtonLink', content: 'Start selling', href: '/l/new' },
  appearance: { fieldType: 'defaultAppearance' },
  blocks: [
    {
      blockType: 'defaultBlock',
      blockId: 'one',
      title: { fieldType: 'heading3', content: 'Block one' },
      text: { fieldType: 'markdown', content: 'Text of block one.' },
      callToAction: { fieldType: 'internalButtonLink', content: 'Read more', href: '/p/about' },
    },
    {
      blockType: 'defaultBlock',
      blockId: 'two',
      title: { fieldType: 'heading3', content: 'Block two' },
      text: { fieldType: 'markdown', content: 'Text of block two.' },
    },
  ],
};

describe('SectionBuilder, HeroDrop looks', () => {
  it('shows the section with the ID "hero" as the cream panel with the Sell card', () => {
    render(<SectionBuilder sections={[heroSection('hero')]} />);

    // The words on the panel are the ones from Console
    expect(
      screen.getByRole('heading', { level: 1, name: 'Console hero title' })
    ).toBeInTheDocument();
    expect(screen.getByText('Console hero description.')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.home.eyebrow')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Shop all' })).toHaveAttribute('href', '/s');

    // The yellow card opens the new listing page
    const sellCard = screen.getByText('HeroDrop.home.sellCard.title').closest('a');
    expect(sellCard).toHaveAttribute('href', '/l/new');
    expect(within(sellCard).getByText('HeroDrop.home.sellCard.label')).toBeInTheDocument();
    expect(within(sellCard).getByText('HeroDrop.home.sellCard.text')).toBeInTheDocument();
  });

  it('gives a hero section without that ID the shared look, with no Sell card', () => {
    render(<SectionBuilder sections={[heroSection('')]} />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Console hero title' })
    ).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.home.eyebrow')).not.toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.home.sellCard.title')).not.toBeInTheDocument();
  });

  it('shows the section with the ID "grand-opening" as the banner with the sticker', () => {
    render(<SectionBuilder sections={[bannerSection()]} />);

    expect(screen.getByText('HeroDrop.announcement.label')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Console banner title' })
    ).toBeInTheDocument();
    expect(screen.getByText('Console banner text.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Shop the opening' })).toHaveAttribute('href', '/s');
  });

  it('shows no banner when the "grand-opening" section has no title and no description', () => {
    const { container } = render(
      <SectionBuilder sections={[bannerSection({ title: {}, description: {} })]} />
    );

    expect(container.querySelector('section')).toBeNull();
    expect(screen.queryByText('HeroDrop.announcement.label')).not.toBeInTheDocument();
  });

  it('gives any other section the heading row and its blocks as cards', () => {
    render(<SectionBuilder sections={[columnsSection]} />);

    // The title and the description share the heading row, with the section button
    const header = screen.getByRole('heading', { level: 2 }).closest('header');
    expect(within(header).getByText('Console section title.')).toBeInTheDocument();
    expect(within(header).getByText('Console section description.')).toBeInTheDocument();
    expect(within(header).getByRole('link', { name: 'Start selling' })).toHaveAttribute(
      'href',
      '/l/new'
    );

    // Each block is a card
    const cards = document.querySelectorAll('.blockCard');
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByRole('heading', { level: 3, name: 'Block one' })).toBeVisible();
    expect(within(cards[0]).getByRole('link', { name: 'Read more' })).toHaveAttribute(
      'href',
      '/p/about'
    );
  });
});
