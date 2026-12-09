import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import configCapeSwapProhibited from '../../config/configCapeSwapProhibited';

import ProhibitedItemsPage, { prohibitedSections } from './ProhibitedItemsPage';

const { screen } = testingLibrary;

describe('ProhibitedItemsPage (fix #39)', () => {
  it('shows the six headings from the config, in order, and the lawyer note', () => {
    render(<ProhibitedItemsPage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'HeroDrop.prohibitedItems.title'
    );
    const headings = screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent);
    expect(headings).toEqual(
      configCapeSwapProhibited.sections.map(id => `HeroDrop.prohibitedItems.section.${id}.title`)
    );
    expect(screen.getByRole('note')).toHaveTextContent('HeroDrop.prohibitedItems.draftNote');
  });

  it('every section in the config has its heading in the words file', () => {
    const messages = require('../../translations/en.json');
    expect(configCapeSwapProhibited.sections).toHaveLength(6);
    expect(prohibitedSections({ messages })).toEqual(configCapeSwapProhibited.sections);
    // A section with no heading is left out, never shown as a bare id
    expect(prohibitedSections({ messages }, { sections: ['bootlegs', 'missing'] })).toEqual([
      'bootlegs',
    ]);
  });
});
