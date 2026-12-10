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
  it('keeps only names from the list, once each', () => {
    expect(
      cleanHeroes({
        universes: ['marvel', 'marvel', 'narnia'],
        characters: ['Venom', 'Somebody Else', 'Batman'],
      })
    ).toEqual({ universes: ['marvel'], characters: ['Venom', 'Batman'] });
    expect(cleanHeroes(null)).toEqual(NO_HEROES);
    expect(heroesOf(member({ universes: ['dc'], characters: 'Batman' }))).toEqual({
      universes: ['dc'],
      characters: [],
    });
  });

  it('adds and removes a pick, and stops at the most picks', () => {
    const one = toggleHero(NO_HEROES, 'characters', 'Venom');
    expect(one).toEqual({ universes: [], characters: ['Venom'] });
    expect(toggleHero(one, 'characters', 'Venom')).toEqual(NO_HEROES);

    const names = configHeroes.universes.flatMap(u => u.characters).slice(0, MAX_HERO_PICKS);
    const full = { universes: [], characters: names };
    expect(toggleHero(full, 'universes', 'marvel')).toEqual(full);
    expect(toggleHero(full, 'characters', names[0]).characters).toHaveLength(MAX_HERO_PICKS - 1);
  });

  it('turns picks into searches, characters and universes taking turns', () => {
    expect(heroSearches({ universes: ['marvel', 'dc'], characters: ['Venom'] }, 4)).toEqual([
      { keywords: 'Venom' },
      { pub_universe: 'marvel' },
      { pub_universe: 'dc' },
    ]);
    expect(heroSearches(NO_HEROES)).toEqual([]);
    expect(takeTurns([[1, 2, 3], [4], [5, 6]])).toEqual([1, 4, 5, 2, 6, 3]);
  });

  it('saves the picks in the member’s own account', async () => {
    const updateProfile = jest.fn(() => Promise.resolve());
    const dispatch = jest.fn(() => Promise.resolve());
    const ok = await saveHeroes({ universes: ['dc'], characters: ['Batman', 'Nobody'] })(
      dispatch,
      () => ({}),
      { currentUser: { updateProfile } }
    );
    expect(ok).toBe(true);
    expect(updateProfile).toHaveBeenCalledWith({
      privateData: {
        capeswapHeroes: { universes: ['dc'], characters: ['Batman'], at: expect.any(String) },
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
  it('lists universes and characters as plain text buttons, with no pictures', async () => {
    const user = userEvent.setup();
    const { container } = render(<Picker />, { messages });
    expect(container.querySelector('img, svg')).toBeNull();
    const universes = screen.getByRole('region', { name: 'Universes' });
    const marvel = within(universes).getByRole('button', { name: 'Marvel' });
    expect(marvel).toHaveAttribute('aria-pressed', 'false');
    await user.click(marvel);
    expect(marvel).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Venom' }));
    expect(screen.getByRole('status')).toHaveTextContent('2 of 12 picked');
    await user.click(marvel);
    expect(screen.getByRole('status')).toHaveTextContent('1 of 12 picked');
  });

  it('lets nothing more be picked at the most picks, only removed', () => {
    const names = configHeroes.universes.flatMap(u => u.characters).slice(0, MAX_HERO_PICKS);
    render(<Picker start={{ universes: [], characters: names }} />, { messages });
    expect(screen.getByRole('button', { name: 'Marvel' })).toBeDisabled();
    expect(screen.getByRole('button', { name: names[0] })).toBeEnabled();
    expect(screen.getByRole('status')).toHaveTextContent('12 of 12 picked');
  });
});

describe('Pick your heroes: the screen after sign-up', () => {
  it('has the picker, Save and continue, and Skip', () => {
    markJustSignedUp();
    render(<PickHeroesPageComponent />, { messages, initialState: signedIn(null) });
    expect(screen.getByRole('heading', { level: 1, name: 'Pick your heroes' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save and continue' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Skip' })).toBeEnabled();
    // Seeing the screen uses the offer up
    expect(isJustSignedUp()).toBe(false);
  });

  it('enables Save once something is picked', async () => {
    const user = userEvent.setup();
    render(<PickHeroesPageComponent />, { messages, initialState: signedIn(null) });
    await user.click(screen.getByRole('button', { name: 'Batman' }));
    expect(screen.getByRole('button', { name: 'Save and continue' })).toBeEnabled();
  });
});

describe('Pick your heroes in account settings', () => {
  it('starts from the saved picks and saves a change', async () => {
    const user = userEvent.setup();
    render(<HeroesSetting />, {
      messages,
      initialState: signedIn({ universes: ['dc'], characters: ['Batman'] }),
    });
    expect(screen.getByRole('heading', { name: 'Your heroes' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'DC' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Batman' })).toHaveAttribute('aria-pressed', 'true');
    const save = screen.getByRole('button', { name: 'Save picks' });
    expect(save).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Superman' }));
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
