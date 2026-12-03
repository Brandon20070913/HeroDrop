import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';

import SortByPills from './SortByPills';

const { screen, userEvent, within } = testingLibrary;

const options = [
  { key: 'createdAt', label: 'Newest', disabled: false },
  { key: '-price', label: 'Lowest price', disabled: false },
  { key: 'price', label: 'Highest price', disabled: false },
  { key: 'relevance', label: 'Relevance', disabled: true },
];

describe('SortByPills', () => {
  it('shows one pill for each option and marks the selected one', () => {
    render(
      <SortByPills
        urlParam="sort"
        label="Sort"
        options={options}
        initialValue="createdAt"
        relevanceKey="relevance"
        onSelect={() => null}
      />
    );

    const group = screen.getByRole('group', { name: 'Sort' });
    const pills = within(group).getAllByRole('button');
    // "Relevance" cannot be picked without a keyword search, so it is left out
    expect(pills.map(pill => pill.textContent)).toEqual([
      'Newest',
      'Lowest price',
      'Highest price',
    ]);
    expect(pills[0]).toHaveAttribute('aria-pressed', 'true');
    expect(pills[1]).toHaveAttribute('aria-pressed', 'false');
  });

  it('tells which option was pressed, and nothing when it is the selected one', async () => {
    const user = userEvent.setup();
    const onSelect = jest.fn();
    render(
      <SortByPills
        urlParam="sort"
        label="Sort"
        options={options}
        initialValue="createdAt"
        relevanceKey="relevance"
        onSelect={onSelect}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Newest' }));
    expect(onSelect).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Lowest price' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith('sort', '-price');
  });

  it('shows "Relevance" when it can be picked, and fades the options that cannot', () => {
    const keywordOptions = options.map(option => ({
      ...option,
      disabled: option.key !== 'relevance',
    }));
    render(
      <SortByPills
        urlParam="sort"
        label="Sort"
        options={keywordOptions}
        initialValue="relevance"
        relevanceKey="relevance"
        onSelect={() => null}
      />
    );

    expect(screen.getByRole('button', { name: 'Relevance' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: 'Newest' })).toBeDisabled();
  });
});
