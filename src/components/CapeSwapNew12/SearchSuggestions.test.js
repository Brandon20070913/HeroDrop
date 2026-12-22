import React, { useRef, useState } from 'react';
import '@testing-library/jest-dom';

import { types as sdkTypes } from '../../util/sdkLoader';
import {
  getDefaultConfiguration,
  getHostedConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../util/testHelpers';
import { mergeConfig } from '../../config/mergeConfig';
import {
  canFindListings,
  fetchSuggestionListings,
  matchRank,
  pickSuggestions,
  placesFor,
  suggestionText,
  suggestionsQuery,
} from '../../util/capeswapSearchSuggestions';

import SearchSuggestions from './SearchSuggestions';

jest.mock('../../util/capeswapSearchSuggestions', () => ({
  ...jest.requireActual('../../util/capeswapSearchSuggestions'),
  fetchSuggestionListings: jest.fn(),
}));

const { screen, fireEvent, act } = testingLibrary;
const { UUID, Money } = sdkTypes;
const actual = jest.requireActual('../../util/capeswapSearchSuggestions');

const listing = (id, title, extra = {}) => ({
  id: new UUID(id),
  type: 'listing',
  attributes: {
    title,
    price: new Money(4500, 'USD'),
    description: extra.description,
    publicData: extra.publicData || {},
    metadata: extra.metadata || {},
  },
  images: extra.images || [],
});

const PHOTO = {
  id: new UUID('i1'),
  type: 'image',
  attributes: {
    variants: { 'square-small': { url: 'https://photo.test/1.jpg', width: 240, height: 240 } },
  },
};
const LISTINGS = [
  listing('l1', 'Batman cowl statue', { images: [PHOTO] }),
  listing('l2', 'Batman villain figure', { publicData: { mature: true } }),
  listing('l3', 'Batmobile LEGO set', { metadata: { matureFlag: 'pending' } }),
  listing('l4', 'Batgirl comic'),
];

// As the site's settings come from Console
const HOSTED = {
  ...getHostedConfiguration(),
  categories: {
    categories: [
      { id: 'comics', name: 'Comics', subcategories: [] },
      { id: 'statues', name: 'Statues', subcategories: [] },
      { id: 'cosplay-props', name: 'Cosplay and props', subcategories: [] },
    ],
  },
  listingFields: {
    listingFields: [
      {
        key: 'universe',
        scope: 'public',
        schemaType: 'enum',
        enumOptions: [
          { option: 'marvel', label: 'Marvel' },
          { option: 'star-wars', label: 'Star Wars' },
        ],
        label: 'Universe',
        filterConfig: { showFilter: true, group: 'primary', indexForSearch: true },
        saveConfig: { required: false },
      },
    ],
  },
};
const config = mergeConfig(HOSTED, getDefaultConfiguration());

const onSearch = jest.fn();
const Box = () => {
  const inputRef = useRef(null);
  const [text, setText] = useState('');
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        onSearch(text);
      }}
    >
      <input
        aria-label="search"
        ref={inputRef}
        value={text}
        onChange={e => setText(e.target.value)}
      />
      <SearchSuggestions
        text={text}
        inputRef={inputRef}
        id="test-suggestions"
        onLeave={() => setText('')}
      />
      <button type="button">outside</button>
    </form>
  );
};

const draw = ({ on = true, familyMode = false } = {}) =>
  render(<Box />, {
    config: HOSTED,
    initialState: {
      capeswapNew12: { switches: { searchSuggestions: on } },
      capeswapFirsts: { switches: { familyMode: true }, familyMode },
    },
  });

const box = () => screen.getByLabelText('search');
const typeInto = text => {
  act(() => box().focus());
  fireEvent.change(box(), { target: { value: text } });
};
const pause = (ms = 250) => act(() => jest.advanceTimersByTimeAsync(ms));
const rows = () => screen.queryAllByRole('option');
const pickedRow = () => rows().find(r => r.getAttribute('aria-selected') === 'true');
const SEE_ALL = 'HeroDrop.new12.suggestions.seeAll';

beforeEach(() => {
  jest.useFakeTimers();
  onSearch.mockReset();
  fetchSuggestionListings.mockReset();
  fetchSuggestionListings.mockImplementation(() => () => Promise.resolve(LISTINGS));
});
afterEach(() => jest.useRealTimers());

describe('search suggestions (new 12 (11), RR-13)', () => {
  it('shows listings with photo, title and price once typing pauses, then "See all results"', async () => {
    draw();
    typeInto('bat');
    await pause(200);
    typeInto('batm');
    await pause(200);
    expect(fetchSuggestionListings).not.toHaveBeenCalled();
    await pause(50);
    expect(fetchSuggestionListings).toHaveBeenCalledTimes(1);
    expect(fetchSuggestionListings.mock.calls[0][0]).toBe('batm');

    const first = screen.getByText('Batman cowl statue').closest('a');
    expect(first).toHaveAttribute('href', '/l/batman-cowl-statue/l1');
    expect(first.querySelector('img')).toHaveAttribute('srcset', 'https://photo.test/1.jpg 240w');
    expect(first).toHaveTextContent('ListingCard.price');
    expect(rows()[rows().length - 1]).toHaveTextContent(SEE_ALL);
    expect(rows()[rows().length - 1]).toHaveAttribute('href', '/s?keywords=batm');
  });

  it('shows categories and universes from 2 letters, and asks Sharetribe nothing for them', async () => {
    draw();
    typeInto('s');
    expect(rows()).toHaveLength(0);
    typeInto('st');
    expect(rows().map(r => r.getAttribute('href'))).toEqual([
      '/s?pub_categoryLevel1=statues',
      '/s?pub_universe=star-wars',
      '/s?keywords=st',
    ]);
    await pause(1000);
    expect(fetchSuggestionListings).not.toHaveBeenCalled();
  });

  it('ignores an old answer that comes late', async () => {
    const answers = {};
    fetchSuggestionListings.mockImplementation(words => () =>
      new Promise(resolve => (answers[words] = resolve))
    );
    draw();
    typeInto('batman');
    await pause();
    typeInto('spider');
    await pause();
    await act(async () => answers.spider([listing('s1', 'Spider-Man 300')]));
    await act(async () => answers.batman(LISTINGS));
    expect(screen.getByText('Spider-Man 300')).toBeInTheDocument();
    expect(screen.queryByText('Batman cowl statue')).not.toBeInTheDocument();
  });

  it('says so when nothing matches, with a link to browse all', async () => {
    fetchSuggestionListings.mockImplementation(() => () => Promise.resolve([]));
    draw();
    typeInto('qqqq');
    await pause();
    // Read out, and shown
    expect(screen.getAllByText('HeroDrop.new12.suggestions.nothing')).toHaveLength(2);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent('HeroDrop.new12.suggestions.browseAll');
    expect(rows()[0]).toHaveAttribute('href', '/s');
  });

  it('never says "nothing matches" of a search that failed', async () => {
    fetchSuggestionListings.mockImplementation(() => () => Promise.resolve(null));
    draw();
    typeInto('qqqq');
    await pause();
    expect(screen.queryByText('HeroDrop.new12.suggestions.nothing')).not.toBeInTheDocument();
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent(SEE_ALL);
  });

  it('never suggests mature listings while Family Mode is on', async () => {
    draw({ familyMode: true });
    typeInto('bat');
    await pause();
    expect(screen.getByText('Batman cowl statue')).toBeInTheDocument();
    expect(screen.getByText('Batgirl comic')).toBeInTheDocument();
    expect(screen.queryByText('Batman villain figure')).not.toBeInTheDocument();
    expect(screen.queryByText('Batmobile LEGO set')).not.toBeInTheDocument();
  });

  it('shows and asks nothing while the switch is off', async () => {
    draw({ on: false });
    typeInto('batman');
    await pause(1000);
    expect(fetchSuggestionListings).not.toHaveBeenCalled();
    expect(rows()).toHaveLength(0);
    expect(box()).not.toHaveAttribute('role');
  });

  it('picks rows with the arrow keys and tells screen readers which', async () => {
    draw();
    expect(box()).toHaveAttribute('role', 'combobox');
    expect(box()).toHaveAttribute('aria-expanded', 'false');
    typeInto('bat');
    await pause();
    expect(box()).toHaveAttribute('aria-expanded', 'true');
    expect(box()).toHaveAttribute('aria-controls', screen.getByRole('listbox').id);
    expect(box()).not.toHaveAttribute('aria-activedescendant');

    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    expect(pickedRow()).toHaveTextContent('Batman cowl statue');
    expect(box()).toHaveAttribute('aria-activedescendant', pickedRow().id);
    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    expect(pickedRow()).toHaveTextContent('Batman villain figure');
    fireEvent.keyDown(box(), { key: 'ArrowUp' });
    fireEvent.keyDown(box(), { key: 'ArrowUp' });
    expect(pickedRow()).toBeUndefined();
    fireEvent.keyDown(box(), { key: 'ArrowUp' });
    expect(pickedRow()).toHaveTextContent(SEE_ALL);
    // The typing stays in the box the whole time
    expect(document.activeElement).toBe(box());
  });

  it('opens the picked row with Enter, and leaves Enter alone without one', async () => {
    draw();
    typeInto('bat');
    await pause();
    // Not stopped: the form searches, as always
    expect(fireEvent.keyDown(box(), { key: 'Enter' })).toBe(true);
    expect(rows()).toHaveLength(0);

    fireEvent.click(box());
    await pause();
    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    const opened = jest.fn(e => e.preventDefault());
    pickedRow().addEventListener('click', opened);
    expect(fireEvent.keyDown(box(), { key: 'Enter' })).toBe(false);
    expect(opened).toHaveBeenCalledTimes(1);
    expect(box()).toHaveValue('');
  });

  it('searches as Enter does from "See all results"', async () => {
    HTMLFormElement.prototype.requestSubmit = function() {
      fireEvent.submit(this);
    };
    draw();
    typeInto('bat');
    await pause();
    fireEvent.click(screen.getByText(SEE_ALL));
    expect(onSearch).toHaveBeenCalledWith('bat');
    expect(rows()).toHaveLength(0);
  });

  it('closes with Escape first, before the pop-up around it', async () => {
    const onEscape = jest.fn();
    document.body.addEventListener('keyup', onEscape);
    draw();
    typeInto('bat');
    await pause();
    fireEvent.keyDown(box(), { key: 'Escape' });
    fireEvent.keyUp(box(), { key: 'Escape' });
    expect(rows()).toHaveLength(0);
    expect(document.activeElement).toBe(box());
    expect(onEscape).not.toHaveBeenCalled();
    fireEvent.keyDown(box(), { key: 'Escape' });
    fireEvent.keyUp(box(), { key: 'Escape' });
    expect(onEscape).toHaveBeenCalledTimes(1);
    document.body.removeEventListener('keyup', onEscape);
  });

  it('closes with a press outside, not with a press on a row', async () => {
    draw();
    typeInto('bat');
    await pause();
    fireEvent.pointerDown(rows()[0]);
    expect(rows()).not.toHaveLength(0);
    fireEvent.pointerDown(screen.getByText('outside'));
    expect(rows()).toHaveLength(0);
  });
});

describe('search suggestion helpers', () => {
  it('needs two letters or numbers, and three for listings', () => {
    expect(suggestionText(' b ')).toBe('');
    expect(suggestionText('--')).toBe('');
    expect(suggestionText('  x  men ')).toBe('x men');
    expect(canFindListings('ba')).toBe(false);
    expect(canFindListings('x-m')).toBe(false);
    expect(canFindListings('bat')).toBe(true);
  });

  it('finds categories and universes by the start of a word', () => {
    const labels = text => placesFor(text, config).map(p => p.label);
    expect(labels('co')).toEqual(['Comics', 'Cosplay and props']);
    expect(labels('wars')).toEqual(['Star Wars']);
    expect(labels('Star W')).toEqual(['Star Wars']);
    expect(labels('omics')).toEqual([]);
    expect(placesFor('co', {})).toEqual([]);
  });

  it('asks the way the search page does: in stock, nicknames widened', () => {
    const query = suggestionsQuery('spidey', { listing: { listingFields: [] } });
    expect(query.keywords).toContain('spider-man');
    expect(query.minStock).toBe(1);
    expect(query['limit.images']).toBe(1);
  });

  it('puts listings that match every word first', () => {
    const some = listing('a', 'Batman 1');
    const inText = listing('b', 'Dark Knight 300', { description: 'A great Spider-Man cover' });
    const inTitle = listing('c', 'Amazing Spider-Man #300');
    expect(
      pickSuggestions([some, inText, inTitle], 'spider-man 300', false).map(s => s.id)
    ).toEqual(['c', 'b', 'a']);
    // Half a word, words without the hyphen, a nickname
    ['spid 300', 'spiderman', 'spidey 300'].forEach(text =>
      expect(matchRank(inTitle, text)).toBe(0)
    );
    expect(matchRank(inTitle, 'spider-man 301')).toBe(2);
  });

  it('keeps at most 5, with titles, and leaves mature ones out in Family Mode', () => {
    const many = Array.from({ length: 8 }, (_, i) => listing(`m${i}`, `Item ${i}`));
    expect(pickSuggestions(many, 'item', false)).toHaveLength(5);
    expect(pickSuggestions([listing('x', '  ')], 'item', false)).toHaveLength(0);
    expect(pickSuggestions(LISTINGS, 'bat', true).map(s => s.id)).toEqual(['l1', 'l4']);
  });

  it('answers "not known" when the marketplace fails', async () => {
    const sdk = { listings: { query: () => Promise.reject(new Error('down')) } };
    await expect(actual.fetchSuggestionListings('bat', {})(null, null, sdk)).resolves.toBe(null);
  });
});
