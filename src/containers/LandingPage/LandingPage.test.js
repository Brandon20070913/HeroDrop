import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import { LandingPageComponent, withGrandOpeningSection } from './LandingPage';

const { waitFor } = testingLibrary;

describe('LandingPage', () => {
  it('renders the Fallback page on error', async () => {
    const errorMessage = 'LandingPage failed';
    let e = new Error(errorMessage);
    e.type = 'error';
    e.name = 'Test';

    const { getByText } = render(
      <LandingPageComponent pageAssetsData={null} inProgress={false} error={e} />
    );

    await waitFor(() => {
      expect(getByText('Oops, something went wrong!')).toBeInTheDocument();
      expect(getByText(errorMessage)).toBeInTheDocument();
    });
  });

  it('renders given pageAssetsData', async () => {
    const data = {
      sections: [
        {
          sectionType: 'columns',
          sectionId: 'test-section',
          numColumns: 1,
          title: { fieldType: 'heading2', content: 'Landing page' },
          description: {
            fieldType: 'paragraph',
            content: 'This is the description of the section',
          },
          blocks: [
            {
              blockType: 'defaultBlock',
              blockId: 'test-block',
              title: { fieldType: 'heading3', content: 'Block title here' },
              text: {
                fieldType: 'markdown',
                content: `**Lorem ipsum** dolor sit amet, consectetur adipiscing elit. Nulla orci nisi, lobortis sit amet posuere et, vulputate sit amet neque. Nam a est id lectus viverra sagittis. Proin sed imperdiet lorem. Duis aliquam fermentum purus, tincidunt venenatis felis gravida in. Sed imperdiet mi vitae consequat rhoncus. Sed velit leo, porta at lorem ac, iaculis fermentum leo. Morbi tellus orci, bibendum id ante vel, hendrerit efficitur lectus. Proin vitae condimentum justo. Phasellus finibus nisi quis neque feugiat, ac auctor ipsum suscipit.`,
              },
            },
          ],
        },
      ],
    };

    const { getByText } = render(
      <LandingPageComponent
        pageAssetsData={{ landingPage: { data } }}
        inProgress={false}
        error={null}
      />
    );

    await waitFor(() => {
      // Expect following texts to be found from rendered UI (inside <body>)
      expect(getByText('Landing page')).toBeInTheDocument();
      expect(getByText('This is the description of the section')).toBeInTheDocument();
      expect(getByText('Block title here')).toBeInTheDocument();
      expect(getByText('Lorem ipsum')).toBeInTheDocument();
    });
  });
});

describe('withGrandOpeningSection(): where the grand opening block goes on the home page', () => {
  const section = (sectionType, sectionId) => ({ sectionType, sectionId, sectionName: sectionId });
  const ids = pageData => pageData.sections.map(s => s.sectionId);

  it('puts the block right after the section with the ID "hero"', () => {
    const page = {
      meta: { pageTitle: 'Home' },
      sections: [section('columns', 'top'), section('hero', 'hero'), section('listings', 'new')],
    };
    const result = withGrandOpeningSection(page, true);

    expect(ids(result)).toEqual(['top', 'hero', 'grand-opening', 'new']);
    expect(result.sections[2]).toEqual({
      sectionType: 'heroDropGrandOpening',
      sectionId: 'grand-opening',
      sectionName: 'Grand opening offer',
    });
    // The rest of the page data is kept, and the page from Console is not changed itself
    expect(result.meta).toEqual({ pageTitle: 'Home' });
    expect(ids(page)).toEqual(['top', 'hero', 'new']);
  });

  it('puts it after the first section when that one is a hero without the ID', () => {
    const page = { sections: [section('hero', 'section-1'), section('columns', 'section-2')] };
    expect(ids(withGrandOpeningSection(page, true))).toEqual([
      'section-1',
      'grand-opening',
      'section-2',
    ]);
  });

  it('puts it first on a page that does not start with a hero', () => {
    const page = { sections: [section('columns', 'a'), section('listings', 'b')] };
    expect(ids(withGrandOpeningSection(page, true))).toEqual(['grand-opening', 'a', 'b']);
  });

  it('adds nothing when Console already has a "grand-opening" section: that one is the place', () => {
    const page = { sections: [section('hero', 'hero'), section('columns', 'grand-opening')] };
    expect(withGrandOpeningSection(page, true)).toBe(page);
  });

  it('adds nothing while the offer is off or over', () => {
    const page = { sections: [section('hero', 'hero')] };
    expect(withGrandOpeningSection(page, false)).toBe(page);
  });

  it('leaves a page without sections, or no page at all, as it is', () => {
    const empty = { sections: [] };
    expect(withGrandOpeningSection(empty, true)).toBe(empty);
    expect(withGrandOpeningSection(undefined, true)).toBe(undefined);
    expect(withGrandOpeningSection(null, true)).toBe(null);
    expect(withGrandOpeningSection({}, true)).toEqual({});
  });
});
