import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';

import SectionBuilder from '../SectionBuilder';

const { screen, within } = testingLibrary;

const TEXT = [
  '## For sellers',
  '',
  '- Listing an item is free.',
  '- HeroDrop keeps 5% of the item price. See [Shipping rules](/p/shipping).',
  '',
  '## Examples',
  '',
  '| Order | The buyer pays | The seller receives |',
  '| --- | --- | --- |',
  '| $100 item with $10 shipping | $115 | $105 |',
  '',
  '## How a claim works',
  '',
  '1. You report it.',
  '2. HeroDrop decides.',
  '',
  '---',
  '',
  'Questions? Contact us at [help@example.com](mailto:help@example.com).',
].join('\n');

const policySection = extra => ({
  sectionType: 'article',
  sectionId: 'policy',
  sectionName: 'Fees',
  title: { fieldType: 'heading1', content: 'Fees' },
  description: { fieldType: 'paragraph', content: 'Last updated December 4, 2026' },
  callToAction: { fieldType: 'none' },
  appearance: { fieldType: 'defaultAppearance' },
  blocks: [
    {
      blockType: 'defaultBlock',
      blockId: 'short-version',
      title: { fieldType: 'heading2', content: 'The short version' },
      text: { fieldType: 'markdown', content: 'Listing on HeroDrop is free.' },
    },
    {
      blockType: 'defaultBlock',
      blockId: 'text',
      title: { fieldType: 'heading2', content: '' },
      text: { fieldType: 'markdown', content: TEXT },
    },
  ],
  ...extra,
});

const renderSections = sections => render(<SectionBuilder sections={sections} />);

describe('SectionPolicy (HeroDrop policy pages)', () => {
  it('shows the title, the "Last updated" line and the summary box', () => {
    renderSections([policySection()]);

    expect(screen.getByRole('heading', { level: 1, name: 'Fees' })).toBeInTheDocument();
    expect(screen.getByText('Last updated December 4, 2026')).toBeInTheDocument();

    const summaryTitle = screen.getByRole('heading', { level: 2, name: 'The short version' });
    const summary = summaryTitle.parentElement;
    expect(summary).toHaveAttribute('id', 'short-version');
    expect(within(summary).getByText('Listing on HeroDrop is free.')).toBeInTheDocument();
  });

  it('builds the "On this page" list from the headings, and each link has its heading', () => {
    const { container } = renderSections([policySection()]);

    const nav = screen.getByRole('navigation', { name: 'HeroDrop.policy.onThisPage' });
    const links = within(nav).getAllByRole('link');
    expect(links.map(link => link.textContent)).toEqual([
      'For sellers',
      'Examples',
      'How a claim works',
    ]);
    expect(links.map(link => link.getAttribute('href'))).toEqual([
      '#for-sellers',
      '#examples',
      '#how-a-claim-works',
    ]);

    // Every link jumps to the heading with the same words
    links.forEach(link => {
      const target = container.querySelector(link.getAttribute('href'));
      expect(target).toBeInTheDocument();
      expect(target.tagName).toBe('H2');
      expect(target).toHaveTextContent(link.textContent);
    });

    // The summary's own heading is not on the list
    expect(within(nav).queryByText('The short version')).not.toBeInTheDocument();
  });

  it('draws a table in a box that scrolls sideways and can be reached with the keyboard', () => {
    renderSections([policySection()]);

    const box = screen.getByRole('region', { name: 'HeroDrop.table.label' });
    expect(box).toHaveAttribute('tabindex', '0');
    const table = within(box).getByRole('table');
    expect(within(table).getAllByRole('columnheader')).toHaveLength(3);
    expect(within(table).getByText('$115')).toBeInTheDocument();
  });

  it('draws numbered steps as a numbered list', () => {
    const { container } = renderSections([policySection()]);
    const steps = container.querySelectorAll('ol > li');
    expect(steps).toHaveLength(2);
    expect(steps[0]).toHaveTextContent('You report it.');
  });

  it('opens an email link in place and a page link inside the site', () => {
    renderSections([policySection()]);

    const mail = screen.getByRole('link', { name: 'help@example.com' });
    expect(mail).toHaveAttribute('href', 'mailto:help@example.com');
    expect(mail).not.toHaveAttribute('target');

    const pageLink = screen.getByRole('link', { name: 'Shipping rules' });
    expect(pageLink).toHaveAttribute('href', '/p/shipping');
    expect(pageLink).not.toHaveAttribute('target');
  });

  it('shows no list for a text with one heading, and no box without a summary block', () => {
    const section = policySection({
      blocks: [
        {
          blockType: 'defaultBlock',
          blockId: 'text',
          text: { fieldType: 'markdown', content: '## Only one\n\nSome text.' },
        },
      ],
    });
    renderSections([section]);

    expect(screen.queryByRole('navigation', { name: 'HeroDrop.policy.onThisPage' })).toBeNull();
    expect(screen.queryByText('The short version')).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Only one' })).toBeInTheDocument();
  });

  it('keeps the normal article look for an article section with another ID', () => {
    renderSections([policySection({ sectionId: 'about-us' })]);

    expect(screen.queryByRole('navigation', { name: 'HeroDrop.policy.onThisPage' })).toBeNull();
    // The text and its table are still there
    expect(screen.getByRole('heading', { level: 2, name: 'For sellers' })).not.toHaveAttribute(
      'id'
    );
    expect(screen.getByRole('table')).toBeInTheDocument();
  });

  it('keeps its own look for a section of another type with the ID "policy"', () => {
    const section = {
      ...policySection(),
      sectionType: 'columns',
      numColumns: 1,
    };
    renderSections([section]);
    expect(screen.queryByRole('navigation', { name: 'HeroDrop.policy.onThisPage' })).toBeNull();
  });
});
