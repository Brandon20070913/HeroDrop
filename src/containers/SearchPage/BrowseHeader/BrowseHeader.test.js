import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import messages from '../../../translations/en.json';
import configMegaMenu from '../../../config/configMegaMenu';
import { parse } from '../../../util/urlHelpers';

import BrowseHeader, {
  getCategoryPath,
  isDealsSearch,
  comicFeaturePageNameId,
} from './BrowseHeader';

const { screen, within } = testingLibrary;

const categoryConfiguration = {
  key: 'categoryLevel',
  scope: 'public',
  categories: [
    {
      id: 'comics',
      name: 'Comics',
      subcategories: [{ id: 'golden-age', name: 'Golden age', subcategories: [] }],
    },
    { id: 'statues', name: 'Statues', subcategories: [] },
  ],
};

describe('getCategoryPath', () => {
  it('is empty when no category is picked', () => {
    expect(getCategoryPath(categoryConfiguration, {})).toEqual([]);
    expect(getCategoryPath(categoryConfiguration, { pub_universe: 'marvel' })).toEqual([]);
    expect(getCategoryPath(undefined, { pub_categoryLevel1: 'comics' })).toEqual([]);
  });

  it('follows the picked category down its levels', () => {
    expect(getCategoryPath(categoryConfiguration, { pub_categoryLevel1: 'comics' })).toEqual([
      { id: 'comics', name: 'Comics', params: { pub_categoryLevel1: 'comics' } },
    ]);

    expect(
      getCategoryPath(categoryConfiguration, {
        pub_categoryLevel1: 'comics',
        pub_categoryLevel2: 'golden-age',
      })
    ).toEqual([
      { id: 'comics', name: 'Comics', params: { pub_categoryLevel1: 'comics' } },
      {
        id: 'golden-age',
        name: 'Golden age',
        params: { pub_categoryLevel1: 'comics', pub_categoryLevel2: 'golden-age' },
      },
    ]);
  });

  it('stops at a category the owner has not made', () => {
    expect(getCategoryPath(categoryConfiguration, { pub_categoryLevel1: 'unknown' })).toEqual([]);
    expect(
      getCategoryPath(categoryConfiguration, {
        pub_categoryLevel1: 'statues',
        pub_categoryLevel2: 'golden-age',
      })
    ).toEqual([{ id: 'statues', name: 'Statues', params: { pub_categoryLevel1: 'statues' } }]);
  });
});

// Pre-launch fix 4: the "Deals" menu item opens Shop all with the lowest price first
describe('isDealsSearch', () => {
  it('is the page that would be "Shop all", sorted by the lowest price', () => {
    expect(isDealsSearch({ sort: '-price' })).toBe(true);
    // Other filters keep it "Deals": the page would say "Shop all" for them too
    expect(isDealsSearch({ sort: '-price', pub_universe: 'marvel', price: '0,50' })).toBe(true);
  });

  it('is not any other sort, or no sort at all', () => {
    expect(isDealsSearch({})).toBe(false);
    expect(isDealsSearch(undefined)).toBe(false);
    expect(isDealsSearch({ sort: 'price' })).toBe(false);
    expect(isDealsSearch({ sort: 'createdAt' })).toBe(false);
  });

  it('gives way to searched words, a picked category and the list of sold items', () => {
    expect(isDealsSearch({ sort: '-price', keywords: 'batman' })).toBe(false);
    expect(isDealsSearch({ sort: '-price', keywords: '   ' })).toBe(true);
    expect(isDealsSearch({ sort: '-price' }, { hasCategory: true })).toBe(false);
    expect(isDealsSearch({ sort: '-price' }, { soldView: true })).toBe(false);
  });
});

// The "Key issues", "Variant covers", "First appearances" and "Signed comics" menu items'
// pages were headed "Comics"
describe('comicFeaturePageNameId', () => {
  const KEY_ISSUES_ID = 'HeroDrop.megaMenu.comics.top.keyIssues';
  const KEY_ISSUES = { pub_categoryLevel1: 'comics', pub_comicFeatures: 'has_any:key-issue' };

  it('names each page after the menu link that opens it', () => {
    const comics = configMegaMenu.menus.find(menu => menu.id === 'comics');
    const linkOf = (columnId, linkId) =>
      comics.columns.find(column => column.id === columnId).links.find(l => l.id === linkId).link;
    const pageNameOf = (columnId, linkId) =>
      comicFeaturePageNameId(parse(linkOf(columnId, linkId).split('?')[1]));

    expect(pageNameOf('top', 'keyIssues')).toBe(KEY_ISSUES_ID);
    expect(pageNameOf('top', 'variants')).toBe('HeroDrop.megaMenu.comics.top.variants');
    expect(pageNameOf('hot', 'firstAppearances')).toBe(
      'HeroDrop.megaMenu.comics.hot.firstAppearances'
    );
    expect(pageNameOf('hot', 'signedComics')).toBe('HeroDrop.megaMenu.comics.hot.signedComics');
    // "Marvel key issues" and "Graded key issues" are the Key issues page with a filter picked
    expect(pageNameOf('hot', 'marvelKeyIssues')).toBe(KEY_ISSUES_ID);
    expect(pageNameOf('hot', 'gradedKeyIssues')).toBe(KEY_ISSUES_ID);
    // Every name is a text the site has
    ['keyIssues', 'variants'].forEach(id =>
      expect(messages[`HeroDrop.megaMenu.comics.top.${id}`]).toBeTruthy()
    );
    ['firstAppearances', 'signedComics'].forEach(id =>
      expect(messages[`HeroDrop.megaMenu.comics.hot.${id}`]).toBeTruthy()
    );
  });

  it('keeps the name with other filters picked on the page', () => {
    expect(comicFeaturePageNameId({ ...KEY_ISSUES, pub_universe: 'marvel' })).toBe(KEY_ISSUES_ID);
    expect(comicFeaturePageNameId({ ...KEY_ISSUES, pub_grading: 'graded', price: '0,50' })).toBe(
      KEY_ISSUES_ID
    );
    // Written the other ways the filter writes it
    expect(comicFeaturePageNameId({ pub_comicFeatures: 'has_all:key-issue' })).toBe(KEY_ISSUES_ID);
    expect(comicFeaturePageNameId({ pub_comicFeatures: 'key-issue' })).toBe(KEY_ISSUES_ID);
    expect(comicFeaturePageNameId({ pub_comicFeatures: 'has_all:signed' })).toBe(
      'HeroDrop.megaMenu.comics.hot.signedComics'
    );
  });

  it('is nothing for no feature, two features or a feature without a menu link', () => {
    expect(comicFeaturePageNameId(undefined)).toBe(null);
    expect(comicFeaturePageNameId({ pub_categoryLevel1: 'comics' })).toBe(null);
    expect(comicFeaturePageNameId({ pub_comicFeatures: 'has_any:key-issue,signed' })).toBe(null);
    expect(comicFeaturePageNameId({ pub_comicFeatures: 'has_any:variant-cover,signed' })).toBe(
      null
    );
    expect(comicFeaturePageNameId({ pub_comicFeatures: 'has_any:' })).toBe(null);
    expect(comicFeaturePageNameId({ pub_comicFeatures: 'has_any:cgc-graded' })).toBe(null);
    // Not a name taken from the code's own object
    expect(comicFeaturePageNameId({ pub_comicFeatures: 'has_any:constructor' })).toBe(null);
    expect(comicFeaturePageNameId({ pub_comicFeatures: 'has_any:toString' })).toBe(null);
  });

  it('gives way to searched words', () => {
    expect(comicFeaturePageNameId({ ...KEY_ISSUES, keywords: 'batman' })).toBe(null);
    expect(comicFeaturePageNameId({ pub_comicFeatures: 'signed', address: 'Boston' })).toBe(null);
    expect(comicFeaturePageNameId({ ...KEY_ISSUES, keywords: '   ' })).toBe(KEY_ISSUES_ID);
  });
});

describe('BrowseHeader', () => {
  it('is called "Key issues" on the Key issues page, with "Comics" one step back', () => {
    const categoryPath = getCategoryPath(categoryConfiguration, { pub_categoryLevel1: 'comics' });
    render(
      <BrowseHeader
        featurePageNameId="HeroDrop.megaMenu.comics.top.keyIssues"
        categoryPath={categoryPath}
        resultsCount={3}
        listingsAreLoaded
      />,
      {
        messages,
      }
    );

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Key issues');
    const nav = screen.getByRole('navigation', { name: 'Breadcrumb' });
    const steps = within(nav).getAllByRole('listitem');
    expect(steps.map(step => step.textContent)).toEqual([
      'Home',
      'Shop all',
      'Comics',
      'Key issues',
    ]);
    expect(within(nav).getByRole('link', { name: 'Comics' })).toHaveAttribute(
      'href',
      '/s?pub_categoryLevel1=comics'
    );
    expect(steps[3]).toHaveAttribute('aria-current', 'page');
  });

  it('keeps the searched words as the title on the Key issues page', () => {
    const categoryPath = getCategoryPath(categoryConfiguration, { pub_categoryLevel1: 'comics' });
    render(
      <BrowseHeader
        featurePageNameId="HeroDrop.megaMenu.comics.top.keyIssues"
        categoryPath={categoryPath}
        keywords="batman"
      />,
      { messages }
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Results for “batman” in Comics'
    );
    expect(screen.queryByText('Key issues')).not.toBeInTheDocument();
  });

  it('is called after the menu link on the other Comics menu pages too', () => {
    const categoryPath = getCategoryPath(categoryConfiguration, { pub_categoryLevel1: 'comics' });
    [
      ['HeroDrop.megaMenu.comics.top.variants', 'Variant covers'],
      ['HeroDrop.megaMenu.comics.hot.firstAppearances', 'First appearances'],
      ['HeroDrop.megaMenu.comics.hot.signedComics', 'Signed comics'],
    ].forEach(([id, name]) => {
      const { unmount } = render(
        <BrowseHeader featurePageNameId={id} categoryPath={categoryPath} resultsCount={3} />,
        { messages }
      );
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(name);
      const nav = screen.getByRole('navigation', { name: 'Breadcrumb' });
      expect(
        within(nav)
          .getAllByRole('listitem')
          .map(step => step.textContent)
      ).toEqual(['Home', 'Shop all', 'Comics', name]);
      unmount();
    });
  });

  it('is called "Deals" on the Deals page, with "Shop all" one step back', () => {
    render(<BrowseHeader deals resultsCount={3} listingsAreLoaded />, { messages });

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Deals');
    const nav = screen.getByRole('navigation', { name: 'Breadcrumb' });
    const steps = within(nav).getAllByRole('listitem');
    expect(steps.map(step => step.textContent)).toEqual(['Home', 'Shop all', 'Deals']);
    expect(within(nav).getByRole('link', { name: 'Shop all' })).toHaveAttribute('href', '/s');
    expect(steps[2]).toHaveAttribute('aria-current', 'page');
  });

  it('keeps the category or the searched words as the title on a lowest-price search', () => {
    const categoryPath = getCategoryPath(categoryConfiguration, { pub_categoryLevel1: 'comics' });
    const { unmount } = render(<BrowseHeader deals categoryPath={categoryPath} />, { messages });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Comics');
    expect(screen.queryByText('Deals')).not.toBeInTheDocument();
    unmount();

    render(<BrowseHeader deals keywords="batman" />, { messages });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Results for “batman”');
    expect(screen.queryByText('Deals')).not.toBeInTheDocument();
  });

  it('shows "Shop all", the result count and the sort options', () => {
    render(
      <BrowseHeader
        categoryPath={[]}
        resultsCount={8}
        listingsAreLoaded
        sortByComponent={<span>sort options</span>}
      />
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'HeroDrop.browse.shopAll' })
    ).toBeInTheDocument();
    expect(screen.getByText('MainPanelHeader.foundResults')).toBeInTheDocument();
    expect(screen.getByText('sort options')).toBeInTheDocument();

    // Breadcrumb: Home / Shop all, where the last step is the page itself and not a link
    const breadcrumb = screen.getByRole('navigation', { name: 'HeroDrop.browse.breadcrumbLabel' });
    const links = within(breadcrumb).getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveTextContent('HeroDrop.browse.home');
    expect(links[0]).toHaveAttribute('href', '/');
    const steps = within(breadcrumb).getAllByRole('listitem');
    expect(steps).toHaveLength(2);
    expect(steps[1]).toHaveTextContent('HeroDrop.browse.shopAll');
    expect(steps[1]).toHaveAttribute('aria-current', 'page');
  });

  it('names the page after the picked category and links back up the path', () => {
    const categoryPath = getCategoryPath(categoryConfiguration, {
      pub_categoryLevel1: 'comics',
      pub_categoryLevel2: 'golden-age',
    });
    render(<BrowseHeader categoryPath={categoryPath} resultsCount={1} listingsAreLoaded />);

    expect(screen.getByRole('heading', { level: 1, name: 'Golden age' })).toBeInTheDocument();

    const breadcrumb = screen.getByRole('navigation', { name: 'HeroDrop.browse.breadcrumbLabel' });
    const links = within(breadcrumb).getAllByRole('link');
    expect(links.map(link => link.getAttribute('href'))).toEqual([
      '/',
      '/s',
      '/s?pub_categoryLevel1=comics',
    ]);
    expect(links[2]).toHaveTextContent('Comics');
    const steps = within(breadcrumb).getAllByRole('listitem');
    expect(steps[3]).toHaveTextContent('Golden age');
    expect(steps[3]).toHaveAttribute('aria-current', 'page');
  });

  // User friction X7: after a word search the heading said "Shop all"
  it('names the page after the searched words', () => {
    render(
      <BrowseHeader categoryPath={[]} keywords=" batman " resultsCount={2} listingsAreLoaded />,
      { messages }
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'Results for “batman”' })
    ).toBeInTheDocument();
    const breadcrumb = screen.getByRole('navigation', { name: 'Breadcrumb' });
    const links = within(breadcrumb).getAllByRole('link');
    expect(links.map(link => link.getAttribute('href'))).toEqual(['/', '/s']);
    expect(links[1]).toHaveTextContent('Shop all');
    const steps = within(breadcrumb).getAllByRole('listitem');
    expect(steps[2]).toHaveTextContent('Results for “batman”');
    expect(steps[2]).toHaveAttribute('aria-current', 'page');
  });

  it('keeps the picked category in the title and the path of a word search', () => {
    const categoryPath = getCategoryPath(categoryConfiguration, { pub_categoryLevel1: 'comics' });
    render(
      <BrowseHeader
        categoryPath={categoryPath}
        keywords="batman"
        resultsCount={1}
        listingsAreLoaded
      />,
      { messages }
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'Results for “batman” in Comics' })
    ).toBeInTheDocument();
    const breadcrumb = screen.getByRole('navigation', { name: 'Breadcrumb' });
    const links = within(breadcrumb).getAllByRole('link');
    expect(links.map(link => link.getAttribute('href'))).toEqual([
      '/',
      '/s',
      '/s?pub_categoryLevel1=comics',
    ]);
    const steps = within(breadcrumb).getAllByRole('listitem');
    expect(steps[3]).toHaveTextContent('Results for “batman”');
  });

  it('stays "Shop all" when the search words are blank', () => {
    render(<BrowseHeader categoryPath={[]} keywords="   " resultsCount={8} listingsAreLoaded />, {
      messages,
    });
    expect(screen.getByRole('heading', { level: 1, name: 'Shop all' })).toBeInTheDocument();
  });

  it('says the search is running in place of the count', () => {
    render(<BrowseHeader categoryPath={[]} resultsCount={8} listingsAreLoaded searchInProgress />);

    expect(screen.getByText('MainPanelHeader.loadingResults')).toBeInTheDocument();
    expect(screen.queryByText('MainPanelHeader.foundResults')).not.toBeInTheDocument();
  });
});
