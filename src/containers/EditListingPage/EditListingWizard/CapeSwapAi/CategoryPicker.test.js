import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import { postJson } from '../../../../util/capeswapOneTap';

import CategoryPicker, { choiceText } from './CategoryPicker';

jest.mock('../../../../util/capeswapOneTap', () => ({
  ...jest.requireActual('../../../../util/capeswapOneTap'),
  postJson: jest.fn(),
}));

const { screen, waitFor, userEvent } = testingLibrary;

const FIGURES = {
  categoryPath: ['action-figures'],
  categoryLabel: 'Action figures',
  universe: 'marvel',
  universeLabel: 'Marvel',
};
const COMICS = {
  categoryPath: ['comics'],
  categoryLabel: 'Comics',
  universe: null,
  universeLabel: null,
};

describe('CategoryPicker', () => {
  it('writes a choice as category and universe', () => {
    expect(choiceText(FIGURES)).toBe('Action figures · Marvel');
    expect(choiceText(COMICS)).toBe('Comics');
  });

  it('asks for a title first, with no call', async () => {
    render(<CategoryPicker getTitle={() => ''} onApply={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'HeroDrop.categoryPicker.button' }));
    expect(screen.getByText('HeroDrop.categoryPicker.needTitle')).toBeInTheDocument();
    expect(postJson).not.toHaveBeenCalled();
  });

  it('changes nothing until the seller picks one of the top 3 and taps Use this', async () => {
    postJson.mockResolvedValue({ ok: true, sure: false, choices: [FIGURES, COMICS] });
    const applied = [];
    render(<CategoryPicker getTitle={() => 'Spider-Man thing'} onApply={c => applied.push(c)} />);
    await userEvent.click(screen.getByRole('button', { name: 'HeroDrop.categoryPicker.button' }));
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Comics' })).toBeInTheDocument());
    expect(applied).toHaveLength(0);
    await userEvent.click(screen.getByRole('radio', { name: 'Comics' }));
    await userEvent.click(screen.getByRole('button', { name: 'HeroDrop.categoryPicker.use' }));
    expect(applied).toEqual([{ categoryPath: ['comics'], universe: null }]);
  });
});
