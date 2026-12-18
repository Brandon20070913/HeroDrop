import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import { loadData } from './SearchPage.duck';
import SearchErrors from './SearchErrors';

jest.mock('./SearchPage.duck', () => ({
  ...jest.requireActual('./SearchPage.duck'),
  loadData: jest.fn(),
}));

const { screen, userEvent, act } = testingLibrary;

const searchError = { status: 500, statusText: 'Internal server error' };
const location = { pathname: '/s', search: '?pub_categoryLevel1=comics' };

// The search that the button starts. It ends when the test calls finish().
let finish;
beforeEach(() => {
  loadData.mockReset();
  loadData.mockImplementation(() => () =>
    new Promise(resolve => {
      finish = resolve;
    })
  );
});

const tryAgainButton = () => screen.getByRole('button', { name: 'SearchPage.searchErrorTryAgain' });

describe('SearchErrors: Try again', () => {
  it('shows no button while search works', () => {
    render(<SearchErrors searchListingsError={null} isValidDatesFilter location={location} />);
    expect(screen.queryByText('SearchPage.searchError')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows the message and a Try again button when search failed', () => {
    render(
      <SearchErrors searchListingsError={searchError} isValidDatesFilter location={location} />
    );
    expect(screen.getByText('SearchPage.searchError')).toBeInTheDocument();
    expect(tryAgainButton()).toBeEnabled();
    expect(tryAgainButton()).not.toHaveAttribute('aria-disabled');
  });

  it('runs the same search again: the page path params and its address', async () => {
    const user = userEvent.setup();
    const params = { listingType: 'sell-collectibles' };
    render(
      <SearchErrors
        searchListingsError={searchError}
        isValidDatesFilter
        params={params}
        location={location}
      />
    );
    await user.click(tryAgainButton());

    expect(loadData).toHaveBeenCalledTimes(1);
    const [calledParams, calledSearch, calledConfig] = loadData.mock.calls[0];
    expect(calledParams).toBe(params);
    expect(calledSearch).toBe('?pub_categoryLevel1=comics');
    expect(calledConfig).toEqual(expect.objectContaining({ layout: expect.any(Object) }));
    await act(async () => finish());
  });

  it('keeps the button, and the focus on it, while searching and after another failure', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <SearchErrors searchListingsError={searchError} isValidDatesFilter location={location} />
    );
    const button = tryAgainButton();
    await user.click(button);

    // The search page clears the error while the search runs
    rerender(<SearchErrors searchListingsError={null} isValidDatesFilter location={location} />);
    const busy = screen.getByRole('button', { name: 'SearchPage.searchErrorTrying' });
    expect(busy).toBe(button);
    expect(busy).toHaveAttribute('aria-disabled', 'true');
    expect(busy).toHaveFocus();

    // A second press while it runs starts nothing new
    await user.click(busy);
    expect(loadData).toHaveBeenCalledTimes(1);

    // It failed again
    rerender(
      <SearchErrors searchListingsError={searchError} isValidDatesFilter location={location} />
    );
    await act(async () => finish());

    expect(tryAgainButton()).toBe(button);
    expect(button).not.toHaveAttribute('aria-disabled');
    expect(button).toHaveFocus();
  });

  it('goes away when the search works', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <SearchErrors searchListingsError={searchError} isValidDatesFilter location={location} />
    );
    await user.click(tryAgainButton());
    rerender(<SearchErrors searchListingsError={null} isValidDatesFilter location={location} />);
    await act(async () => finish());

    expect(screen.queryByText('SearchPage.searchError')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('still shows the date filter message', () => {
    render(
      <SearchErrors searchListingsError={null} isValidDatesFilter={false} location={location} />
    );
    expect(screen.getByText('SearchPage.invalidDatesFilter')).toBeInTheDocument();
  });
});
