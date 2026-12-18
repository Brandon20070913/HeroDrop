import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import configCapeSwapProhibited from '../../config/configCapeSwapProhibited';
import configCapeSwapSellerHelp from '../../config/configCapeSwapSellerHelp';

import ProhibitedItemsPage, { prohibitedSections } from './ProhibitedItemsPage';

const { screen } = testingLibrary;
const en = require('../../translations/en.json');

const sectionKey = (id, part) => `HeroDrop.prohibitedItems.section.${id}.${part}`;

// Brandon's list (Dec 18 2026), in his order
const GROUPS = [
  'bootlegs',
  'recasts',
  'unlicensed',
  'digital',
  'stolen',
  'notInHand',
  'weapons',
  'adult',
];

// Words never used about an item or a seller (owner's rule)
const BANNED = /authentic|verified|official|licensed|guaranteed real/i;

describe('ProhibitedItemsPage (fix #39)', () => {
  it('shows one heading and its text per group, in order, and no lawyer note', () => {
    render(<ProhibitedItemsPage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'HeroDrop.prohibitedItems.title'
    );
    const headings = screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent);
    expect(headings).toEqual(GROUPS.map(id => sectionKey(id, 'title')));
    // Each group's text is under its heading
    GROUPS.forEach(id => {
      const heading = screen.getByRole('heading', { name: sectionKey(id, 'title') });
      expect(heading.closest('section')).toHaveTextContent(sectionKey(id, 'text'));
    });
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.prohibitedItems.draftNote')).not.toBeInTheDocument();
  });

  it('keeps the "Ask us first" link to Customer Service', () => {
    render(<ProhibitedItemsPage />, { messages: en });
    expect(screen.getByText('Not sure about an item?', { exact: false })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ask us first' })).toHaveAttribute(
      'href',
      '/customer-service'
    );
  });

  it('links rights owners to their help page', () => {
    render(<ProhibitedItemsPage />, { messages: en });
    expect(screen.getByRole('link', { name: 'Report a listing' })).toHaveAttribute(
      'href',
      '/help/rights-owners'
    );
  });

  it('has a heading and a plain text in the words file for every group', () => {
    expect(configCapeSwapProhibited.sections).toEqual(GROUPS);
    expect(prohibitedSections({ messages: en })).toEqual(GROUPS);
    GROUPS.forEach(id => {
      expect(en[sectionKey(id, 'title')]).toEqual(expect.any(String));
      expect(en[sectionKey(id, 'text')]).toEqual(expect.any(String));
      expect(en[sectionKey(id, 'text')]).not.toMatch(BANNED);
    });
    expect(en['HeroDrop.prohibitedItems.draftNote']).toBeUndefined();
    // A section with no heading is left out, never shown as a bare id
    expect(prohibitedSections({ messages: en }, { sections: ['bootlegs', 'missing'] })).toEqual([
      'bootlegs',
    ]);
  });

  it("names the groups of Brandon's list", () => {
    const titles = GROUPS.map(id => en[sectionKey(id, 'title')]).join(' | ');
    expect(titles).toEqual(
      'Counterfeits and bootlegs | Recasts | Fan-made and custom items without a license | ' +
        "Digital codes and copies | Stolen goods | Items you don't have in hand | " +
        'Real weapons | Adult content'
    );
  });

  it('Seller help names the same groups', () => {
    const question = configCapeSwapSellerHelp.questions.find(q => q.id === 'what-not-to-sell');
    const answer = question.answer.join(' ');
    expect(answer).toContain("[What you can't sell](prohibitedItems)");
    [
      'counterfeits and bootlegs',
      'recasts',
      'without a license',
      'digital codes and copies',
    ].forEach(words => expect(answer).toContain(words));
    expect(question.check).toBeUndefined();
  });
});
