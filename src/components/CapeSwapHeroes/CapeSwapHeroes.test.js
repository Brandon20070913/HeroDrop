import React, { useState } from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { createCurrentUser } from '../../util/testData';
import messages from '../../translations/en.json';
import configHeroes from '../../config/configHeroes';
import {
  MAX_HERO_PICKS,
  NO_HEROES,
  cleanHeroes,
  clearJustSignedUp,
  heroSearches,
  heroesOf,
  isJustSignedUp,
  markJustSignedUp,
  saveHeroes,
  takeTurns,
  toggleHero,
} from '../../util/capeswapHeroes';
import { PickHeroesPageComponent } from '../../containers/PickHeroesPage/PickHeroesPage';

import HeroPicker from './HeroPicker';
import HeroesSetting from './HeroesSetting';

const { screen, userEvent, waitFor, within } = testingLibrary;

const member = heroes => {
  const user = createCurrentUser('member-1');
  user.attributes.profile.privateData = heroes ? { capeswapHeroes: heroes } : {};
  return user;
};
const signedIn = heroes => ({ user: { currentUser: member(heroes) } });

const Picker = ({ start = NO_HEROES }) => {
  const [value, setValue] = useState(start);
  return <HeroPicker idPrefix="test" value={value} onChange={setValue} />;
};

beforeEach(() => {
  window.sessionStorage.clear();
});

describe('Pick your heroes (22 features, 24): the rules', () => {
  // A character picked before the list went universes-only (2026-12-14)
  const OLD_PICK = 'A character picked before';
  const ALL_UNIVERSES = configHeroes.universes.map(u => u.id);

  it('offers universes only: no characters, at most one pick a universe', () => {
    expect(configHeroes.universes.every(u => u.characters.length === 0)).toBe(true);
    expect(MAX_HERO_PICKS).toBe(ALL_UNIVERSES.length);
  });

  it('keeps only universes from the list, once each, and leaves out characters picked before', () => {
    expect(
      cleanHeroes({ universes: ['marvel', 'marvel', 'narnia'], characters: [OLD_PICK] })
    ).toEqual({ universes: ['marvel'], characters: [] });
    expect(cleanHeroes(null)).toEqual(NO_HEROES);
    expect(heroesOf(member({ universes: ['dc'], characters: [OLD_PICK] }))).toEqual({
      universes: ['dc'],
      characters: [],
    });
  });

  it('adds and removes a pick', () => {
    const one = toggleHero(NO_HEROES, 'universes', 'marvel');
    expect(one).toEqual({ universes: ['marvel'], characters: [] });
    expect(toggleHero(one, 'universes', 'marvel')).toEqual(NO_HEROES);

    const full = { universes: ALL_UNIVERSES, characters: [] };
    expect(toggleHero(full, 'universes', 'dc').universes).toHaveLength(MAX_HERO_PICKS - 1);
    expect(toggleHero(full, 'characters', OLD_PICK)).toEqual(full);
  });

  it('turns picks into universe searches', () => {
    expect(heroSearches({ universes: ['marvel', 'dc'], characters: [OLD_PICK] }, 4)).toEqual([
      { pub_universe: 'marvel' },
      { pub_universe: 'dc' },
    ]);
    expect(heroSearches(NO_HEROES)).toEqual([]);
    expect(takeTurns([[1, 2, 3], [4], [5, 6]])).toEqual([1, 4, 5, 2, 6, 3]);
  });

  it('saves the picks in the member’s own account', async () => {
    const updateProfile = jest.fn(() => Promise.resolve());
    const dispatch = jest.fn(() => Promise.resolve());
    const ok = await saveHeroes({ universes: ['dc', 'narnia'], characters: [OLD_PICK] })(
      dispatch,
      () => ({}),
      { currentUser: { updateProfile } }
    );
    expect(ok).toBe(true);
    expect(updateProfile).toHaveBeenCalledWith({
      privateData: {
        capeswapHeroes: { universes: ['dc'], characters: [], at: expect.any(String) },
      },
    });
    const failing = { currentUser: { updateProfile: () => Promise.reject(new Error('offline')) } };
    expect(await saveHeroes(NO_HEROES)(dispatch, () => ({}), failing)).toBe(false);
  });

  it('remembers a sign-up for this browser tab only until it is used', () => {
    expect(isJustSignedUp()).toBe(false);
    markJustSignedUp();
    expect(isJustSignedUp()).toBe(true);
    clearJustSignedUp();
    expect(isJustSignedUp()).toBe(false);
  });
});

describe('Pick your heroes: the picker', () => {
  it('lists the universes as plain text buttons, with no pictures and no Characters part', async () => {
    const user = userEvent.setup();
    const { container } = render(<Picker />, { messages });
    expect(container.querySelector('img, svg')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Characters' })).toBeNull();
    const universes = screen.getByRole('region', { name: 'Universes' });
    expect(
      within(universes)
        .getAllByRole('button')
        .map(b => b.textContent)
    ).toEqual(['Marvel', 'DC', 'Star Wars', 'Disney', 'Pixar', 'Harry Potter']);
    expect(screen.getAllByRole('button')).toHaveLength(6);
    const marvel = within(universes).getByRole('button', { name: 'Marvel' });
    expect(marvel).toHaveAttribute('aria-pressed', 'false');
    await user.click(marvel);
    expect(marvel).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'DC' }));
    expect(screen.getByRole('status')).toHaveTextContent('2 of 6 picked');
    await user.click(marvel);
    expect(screen.getByRole('status')).toHaveTextContent('1 of 6 picked');
  });

  it('with every universe picked, each can still be removed', () => {
    const all = configHeroes.universes.map(u => u.id);
    render(<Picker start={{ universes: all, characters: [] }} />, { messages });
    expect(screen.getByRole('button', { name: 'Marvel' })).toBeEnabled();
    expect(screen.getByRole('status')).toHaveTextContent('6 of 6 picked');
  });
});

describe('Pick your heroes: the screen after sign-up', () => {
  it('has the picker, Save and continue, and Skip', () => {
    markJustSignedUp();
    render(<PickHeroesPageComponent />, { messages, initialState: signedIn(null) });
    expect(screen.getByRole('heading', { level: 1, name: 'Pick your heroes' })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Tap the universes you love. We'll use them to pick listings for you. You can change them any time in account settings."
      )
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save and continue' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Skip' })).toBeEnabled();
    // Seeing the screen uses the offer up
    expect(isJustSignedUp()).toBe(false);
  });

  it('enables Save once something is picked', async () => {
    const user = userEvent.setup();
    render(<PickHeroesPageComponent />, { messages, initialState: signedIn(null) });
    await user.click(screen.getByRole('button', { name: 'DC' }));
    expect(screen.getByRole('button', { name: 'Save and continue' })).toBeEnabled();
  });
});

describe('Pick your heroes in account settings', () => {
  it('starts from the saved picks and saves a change', async () => {
    const user = userEvent.setup();
    render(<HeroesSetting />, {
      messages,
      initialState: signedIn({ universes: ['dc'], characters: ['A character picked before'] }),
    });
    expect(screen.getByRole('heading', { name: 'Your heroes' })).toBeInTheDocument();
    expect(
      screen.getByText('Your favorite universes. We use them to pick listings for you.')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'DC' })).toHaveAttribute('aria-pressed', 'true');
    const save = screen.getByRole('button', { name: 'Save picks' });
    expect(save).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Marvel' }));
    await waitFor(() => expect(save).toBeEnabled());
  });

  it('shows nothing signed out, or while the feature is off', () => {
    expect(render(<HeroesSetting />, { messages }).container).toBeEmptyDOMElement();
    expect(
      render(<HeroesSetting />, {
        messages,
        initialState: {
          ...signedIn(null),
          capeswapFeatures22: { switches: { pickHeroes: false } },
        },
      }).container
    ).toBeEmptyDOMElement();
  });
});
