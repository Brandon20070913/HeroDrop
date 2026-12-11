import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import configCapeSwapGradingGuide from '../../config/configCapeSwapGradingGuide';
import GradingGuideLink from '../../components/CapeSwapTrust/GradingGuideLink';

import GradingGuidePage, { tabFromSearch } from './GradingGuidePage';

const { screen, within, fireEvent } = testingLibrary;

const GRADES = ['new-sealed', 'like-new', 'very-good', 'good', 'fair'];

describe('GradingGuidePage (trust rebuild 2-2)', () => {
  it('puts the "pick the lower one" rule first, then the five grades of the first tab', () => {
    render(<GradingGuidePage />);
    const headings = screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent);
    expect(headings[0]).toBe('HeroDrop.gradingGuide.rule.title');
    expect(screen.getByText('HeroDrop.gradingGuide.rule.text')).toBeInTheDocument();

    const grades = screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent);
    expect(grades).toEqual(GRADES.map(g => `HeroDrop.grades.${g}.name`));
    // Each grade: its definition, what it allows and 3 photo spots, empty until photos are added
    const likeNew = screen.getByRole('region', { name: 'HeroDrop.grades.like-new.name' });
    expect(within(likeNew).getByText('HeroDrop.grades.like-new.definition')).toBeInTheDocument();
    expect(within(likeNew).getAllByRole('listitem')).toHaveLength(3);
    expect(within(likeNew).getAllByText('HeroDrop.gradingGuide.photoToCome')).toHaveLength(3);
    expect(
      within(likeNew).getByText('HeroDrop.gradingGuide.comics.like-new.photo2')
    ).toBeInTheDocument();
  });

  it('has a tab for each category, with a DRAFT tag on every tab but Comics', () => {
    render(<GradingGuidePage />);
    const tabs = screen.getByRole('group', { name: 'HeroDrop.gradingGuide.tabsLabel' });
    const buttons = within(tabs).getAllByRole('button');
    expect(buttons).toHaveLength(configCapeSwapGradingGuide.tabs.length);
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'true');
    expect(within(buttons[0]).queryByText('HeroDrop.gradingGuide.draftTag')).toBeNull();
    buttons
      .slice(1)
      .forEach(b =>
        expect(within(b).getByText('HeroDrop.gradingGuide.draftTag')).toBeInTheDocument()
      );
    expect(screen.queryByText('HeroDrop.gradingGuide.draftNote')).toBeNull();

    fireEvent.click(buttons[3]);
    expect(buttons[3]).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('HeroDrop.gradingGuide.draftNote')).toBeInTheDocument();
    expect(
      screen.getByText('HeroDrop.gradingGuide.trading-cards.fair.allowed1')
    ).toBeInTheDocument();
  });

  it('shows the box table and the graded table, with no claim that CapeSwap checks anything', () => {
    render(<GradingGuidePage />);
    const box = screen.getByRole('region', { name: 'HeroDrop.gradingGuide.box.title' });
    expect(within(box).getAllByRole('row')).toHaveLength(4);
    const graded = screen.getByRole('region', { name: 'HeroDrop.gradingGuide.graded.title' });
    expect(within(graded).getAllByRole('row')).toHaveLength(4);
    expect(
      within(graded).getByText('HeroDrop.gradingGuide.graded.cert.example')
    ).toBeInTheDocument();
  });

  it('opens the tab named in the address, or the first one', () => {
    const tabs = configCapeSwapGradingGuide.tabs;
    expect(tabFromSearch('?category=lego-sets', tabs).id).toBe('lego-sets');
    expect(tabFromSearch('?category=nope', tabs).id).toBe('comics');
    expect(tabFromSearch('', tabs).id).toBe('comics');
  });
});

describe('GradingGuideLink (trust rebuild 2-2)', () => {
  it('opens the guide on the listing category tab', () => {
    render(<GradingGuideLink categoryId="cosplay-props" />);
    expect(screen.getByRole('link', { name: 'HeroDrop.gradingGuide.link' })).toHaveAttribute(
      'href',
      '/grading-guide?category=everything-else'
    );
  });

  it('opens in a new tab from the sell form, and says so', () => {
    render(<GradingGuideLink categoryId="comics" newTab />);
    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', '/grading-guide?category=comics');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveTextContent('HeroDrop.gradingGuide.linkNewTab');
  });
});
