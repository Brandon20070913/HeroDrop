import React, { useRef, useState } from 'react';
import '@testing-library/jest-dom';

import { types as sdkTypes } from '../../util/sdkLoader';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import {
  fetchSuggestionListings,
  pickSuggestions,
  suggestionText,
  suggestionsQuery,
} from '../../util/capeswapSearchSuggestions';

import SearchSuggestions from './SearchSuggestions';

jest.mock('../../util/capeswapSearchSuggestions', () => ({
  ...jest.requireActual('../../util/capeswapSearchSuggestions'),
  fetchSuggestionListings: jest.fn(),
}));

const { screen, fireEvent, waitFor, act } = testingLibrary;
const { UUID } = sdkTypes;
const actual = jest.requireActual('../../util/capeswapSearchSuggestions');

const listing = (id, title, extra = {}) => ({
  id: new UUID(id),
  type: 'listing',
  attributes: { title, publicData: extra.publicData || {}, metadata: extra.metadata || {} },
});

const LISTINGS = [
  listing('l1', 'Batman cowl statue'),
  listing('l2', 'Batman villain figure', { publicData: { mature: true } }),
  listing('l3', 'Batmobile LEGO set', { metadata: { matureFlag: 'pending' } }),
  listing('l4', 'Batgirl comic'),
];

const Box = () => {
  const inputRef = useRef(null);
  const [text, setText] = useState('');
  return (
    <div>
      <input
        aria-label="search"
        ref={inputRef}
        value={text}
        onChange={e => setText(e.target.value)}
      />
      <SearchSuggestions text={text} inputRef={inputRef} id="test-suggestions" />
    </div>
  );
};

const state = ({ on = true, familyMode = false } = {}) => ({
  capeswapNew12: { switches: { searchSuggestions: on } },
  capeswapFirsts: { switches: { familyMode: true }, familyMode },
});

const typeInto = async text => {
  const input = screen.getByRole('textbox', { name: 'search' });
  input.focus();
  fireEvent.change(input, { target: { value: text } });
  return input;
};

beforeEach(() => {
  fetchSuggestionListings.mockReset();
  fetchSuggestionListings.mockImplementation(() => () => Promise.resolve(LISTINGS));
});

describe('CapeSwap new 12 (11): search suggestions', () => {
  it('shows matching listings and a "search for" link once typing pauses', async () => {
    render(<Box />, { initialState: state() });
    await typeInto('bat');
    expect(await screen.findByText('Batman cowl statue')).toBeInTheDocument();
    expect(screen.getByText('Batman villain figure')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.new12.suggestions.searchAll')).toBeInTheDocument();
    expect(fetchSuggestionListings).toHaveBeenCalledTimes(1);
    expect(fetchSuggestionListings.mock.calls[0][0]).toBe('bat');
  });

  it('never suggests mature listings while Family Mode is on', async () => {
    render(<Box />, { initialState: state({ familyMode: true }) });
    await typeInto('bat');
    expect(await screen.findByText('Batman cowl statue')).toBeInTheDocument();
    expect(screen.getByText('Batgirl comic')).toBeInTheDocument();
    expect(screen.queryByText('Batman villain figure')).not.toBeInTheDocument();
    expect(screen.queryByText('Batmobile LEGO set')).not.toBeInTheDocument();
  });

  it('asks nothing for one letter, and shows nothing while the switch is off', async () => {
    render(<Box />, { initialState: state() });
    await typeInto('b');
    await act(() => new Promise(r => setTimeout(r, 300)));
    expect(fetchSuggestionListings).not.toHaveBeenCalled();
  });

  it('is off while the switch is off', async () => {
    render(<Box />, { initialState: state({ on: false }) });
    await typeInto('bat');
    await act(() => new Promise(r => setTimeout(r, 300)));
    expect(fetchSuggestionListings).not.toHaveBeenCalled();
    expect(screen.queryByText('Batman cowl statue')).not.toBeInTheDocument();
  });

  it('moves in with the down arrow, and Escape goes back and closes', async () => {
    render(<Box />, { initialState: state() });
    const input = await typeInto('bat');
    await screen.findByText('Batman cowl statue');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(screen.getByText('Batman cowl statue').closest('a'));
    fireEvent.keyDown(document.activeElement, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(screen.getByText('Batman villain figure').closest('a'));
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(document.activeElement).toBe(input);
    expect(screen.queryByText('Batman cowl statue')).not.toBeInTheDocument();
  });
});

describe('search suggestion helpers', () => {
  it('needs two letters or numbers', () => {
    expect(suggestionText(' b ')).toBe('');
    expect(suggestionText('--')).toBe('');
    expect(suggestionText('  x  men ')).toBe('x men');
  });

  it('asks the way the search page does: in stock, nicknames widened, few fields', () => {
    const query = suggestionsQuery('spidey', { listing: { listingFields: [] } });
    expect(query.keywords).toContain('spider-man');
    expect(query.minStock).toBe(1);
    expect(query['fields.listing']).toEqual(['title', 'publicData.mature', 'metadata.matureFlag']);
  });

  it('keeps at most 5, with titles, and leaves mature ones out in Family Mode', () => {
    const many = Array.from({ length: 8 }, (_, i) => listing(`m${i}`, `Item ${i}`));
    expect(pickSuggestions(many, false)).toHaveLength(5);
    expect(pickSuggestions([listing('x', '  ')], false)).toHaveLength(0);
    expect(pickSuggestions(LISTINGS, true).map(s => s.id)).toEqual(['l1', 'l4']);
  });

  it('answers nothing when the marketplace fails', async () => {
    const sdk = { listings: { query: () => Promise.reject(new Error('down')) } };
    await expect(actual.fetchSuggestionListings('bat', {})(null, null, sdk)).resolves.toEqual([]);
  });
});
