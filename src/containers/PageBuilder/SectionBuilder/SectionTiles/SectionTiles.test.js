import React from 'react';
import '@testing-library/jest-dom';

import {
  getHostedConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../../../util/testHelpers';
import messages from '../../../../translations/en.json';

import SectionTiles, { getUniverseTiles } from './SectionTiles';

const { screen, within } = testingLibrary;

// The "Universe" listing field as Console has it today: the options are in Console's own order,
// which is not the order of the tiles.
const universeField = extra => ({
  key: 'universe',
  scope: 'public',
  schemaType: 'enum',
  label: 'Universe',
  enumOptions: [
    { option: 'marvel', label: 'Marvel' },
    { option: 'dc', label: 'DC' },
    { option: 'star-wars', label: 'Star Wars' },
    { option: 'disney', label: 'Disney' },
    { option: 'pixar', label: 'Pixar' },
    { option: 'harry-potter', label: 'Harry Potter' },
    { option: 'image', label: 'Image' },
    { option: 'dark-horse', label: 'Dark Horse' },
    { option: 'indie', label: 'Indie' },
    { option: 'other', label: 'Other' },
  ],
  filterConfig: { indexForSearch: true, showFilter: true, group: 'primary' },
  saveConfig: { required: false },
  ...extra,
});

// The site's settings from Console, with the given listing fields added
const consoleSettings = (...fields) => {
  const hosted = getHostedConfiguration();
  return {
    ...hosted,
    listingFields: { listingFields: [...hosted.listingFields.listingFields, ...fields] },
  };
};

// The place the home page adds for the row when Console has no "tiles" section
const place = { sectionId: 'tiles', sectionType: 'heroDropTiles', sectionName: 'Universe tiles' };

const renderTiles = (props, config = consoleSettings(universeField())) =>
  render(<SectionTiles defaultClasses={{}} {...place} {...props} />, { config, messages });

describe('SectionTiles: the universe tiles the site draws by itself', () => {
  it("shows ten tiles in the owner's order: nine universes, then ALL", () => {
    renderTiles();

    const row = screen.getByRole('navigation', { name: 'Shop by universe' });
    const tiles = within(row).getAllByRole('link');
    expect(tiles.map(tile => tile.textContent)).toEqual([
      'Marvel',
      'DC',
      'Image',
      'Dark Horse',
      'Indie',
      'Disney',
      'Pixar',
      'Harry Potter',
      'Star Wars',
      'All',
    ]);
  });

  it('each tile opens the browse page filtered to its universe, and ALL opens the full browse page', () => {
    renderTiles();

    const hrefs = screen.getAllByRole('link').map(tile => tile.getAttribute('href'));
    expect(hrefs).toEqual([
      '/s?pub_universe=marvel',
      '/s?pub_universe=dc',
      '/s?pub_universe=image',
      '/s?pub_universe=dark-horse',
      '/s?pub_universe=indie',
      '/s?pub_universe=disney',
      '/s?pub_universe=pixar',
      '/s?pub_universe=harry-potter',
      '/s?pub_universe=star-wars',
      '/s',
    ]);
  });

  it('gives every tile the same CapeSwap look: no studio colors, the name in plain text', () => {
    renderTiles();
    const names = [
      'Marvel',
      'DC',
      'Image',
      'Dark Horse',
      'Indie',
      'Disney',
      'Pixar',
      'Harry Potter',
      'Star Wars',
    ];
    names.forEach(name => {
      const tile = screen.getByRole('link', { name });
      expect(tile.className).toBe('tile');
      // Written as Console writes the universe, not in capitals
      expect(tile).toHaveTextContent(name);
    });
    // "All" is the same tile filled with ink
    expect(screen.getByRole('link', { name: 'All' })).toHaveClass('tile', 'tileAll');
  });

  it('has no heading, and the names are plain text: no pictures or logos', () => {
    const { container } = renderTiles();

    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    expect(container.querySelector('img, svg')).not.toBeInTheDocument();
    expect(container.querySelector('section')).toHaveAttribute('id', 'tiles');
  });

  it('writes the name as Console has it', () => {
    const renamed = universeField({
      enumOptions: [{ option: 'marvel', label: 'Marvel Comics' }, { option: 'dc', label: 'DC' }],
    });
    renderTiles({}, consoleSettings(renamed));

    expect(screen.getByRole('link', { name: 'Marvel Comics' })).toHaveClass('tile');
  });

  it('skips a universe that is not an option in Console, since its tile would find nothing', () => {
    const fewer = universeField({
      enumOptions: [
        { option: 'dc', label: 'DC' },
        { option: 'marvel', label: 'Marvel' },
        { option: 'other', label: 'Other' },
      ],
    });
    renderTiles({}, consoleSettings(fewer));

    // Still the owner's order, and "Other" is not a tile
    expect(screen.getAllByRole('link').map(tile => tile.textContent)).toEqual([
      'Marvel',
      'DC',
      'All',
    ]);
  });

  it('draws nothing when Console has no "Universe" field', () => {
    const { container } = renderTiles({}, consoleSettings());

    expect(container.querySelector('section')).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('draws nothing when the field is not a filter: the tiles could not find anything', () => {
    const notAFilter = universeField({
      filterConfig: { indexForSearch: false, showFilter: false },
    });
    const { container } = renderTiles({}, consoleSettings(notAFilter));

    expect(container.querySelector('section')).not.toBeInTheDocument();
  });

  it('a "tiles" section from Console with its own blocks takes over', () => {
    const blocks = [
      {
        blockType: 'defaultBlock',
        blockId: 'a',
        title: { fieldType: 'heading3', content: 'Statues' },
        callToAction: { fieldType: 'internalButtonLink', content: 'Shop', href: '/s?x=1' },
      },
    ];
    renderTiles({ sectionType: 'columns', sectionName: 'My tiles', blocks });

    expect(screen.getAllByRole('link').map(tile => tile.textContent)).toEqual(['Statues']);
    expect(screen.getByRole('navigation', { name: 'My tiles' })).toBeInTheDocument();
  });
});

describe('getUniverseTiles()', () => {
  const field = universeField();

  it('makes a tile for each named universe that is an option of the field, in the named order', () => {
    expect(getUniverseTiles([field], ['star-wars', 'marvel', 'no-such-universe'])).toEqual([
      {
        key: 'star-wars',
        label: 'Star Wars',
        colorKey: 'STAR WARS',
        href: '/s?pub_universe=star-wars',
      },
      { key: 'marvel', label: 'Marvel', colorKey: 'MARVEL', href: '/s?pub_universe=marvel' },
    ]);
  });

  it('uses the nine universes from the settings file when none are named', () => {
    expect(getUniverseTiles([field]).map(tile => tile.key)).toEqual([
      'marvel',
      'dc',
      'image',
      'dark-horse',
      'indie',
      'disney',
      'pixar',
      'harry-potter',
      'star-wars',
    ]);
  });

  it('gives nothing without the field, or when the field cannot be filtered by', () => {
    expect(getUniverseTiles([], ['marvel'])).toEqual([]);
    expect(getUniverseTiles(undefined, ['marvel'])).toEqual([]);
    expect(getUniverseTiles([{ ...field, filterConfig: {} }], ['marvel'])).toEqual([]);
    expect(getUniverseTiles([{ ...field, schemaType: 'text' }], ['marvel'])).toEqual([]);
    expect(getUniverseTiles([{ ...field, key: 'fandom' }], ['marvel'])).toEqual([]);
  });

  it('gives nothing when no universe is named', () => {
    expect(getUniverseTiles([field], [])).toEqual([]);
    expect(getUniverseTiles([field], null)).toEqual([]);
  });
});
