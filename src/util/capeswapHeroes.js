/**
 * CapeSwap Pick your heroes (22 features, 24): a member's favorite universes and characters.
 *
 * - The list to pick from is in config/configHeroes.js (plain names, no logos).
 * - The picks are saved in the member's own account, in private data:
 *     capeswapHeroes: { universes: ['marvel'], characters: ['Venom'], at: '2026-12-09T...' }
 * - A new member is offered the picker once, right after signing up, and can skip it. It can
 *   be changed any time in account settings.
 * - "Picked for you" on the home page uses the picks while the member has no shopping history
 *   yet (no hearts, nothing looked at).
 */
import { useSelector } from 'react-redux';

import configHeroes from '../config/configHeroes';
import { fetchCurrentUser } from '../ducks/user.duck';
import { useFeature22 } from './capeswapFeatures22';

export const HEROES_KEY = 'capeswapHeroes';
export const MAX_HERO_PICKS = configHeroes.maxPicks;
export const NO_HEROES = { universes: [], characters: [] };

const UNIVERSE_IDS = configHeroes.universes.map(u => u.id);
const CHARACTER_NAMES = configHeroes.universes.flatMap(u => u.characters || []);

/**
 * Only real picks, once each, in the order they were picked, at most MAX_HERO_PICKS in all.
 *
 * @param {*} value what was saved or sent
 * @returns {{ universes: Array<string>, characters: Array<string> }}
 */
export const cleanHeroes = value => {
  const list = (items, allowed) => [
    ...new Set((Array.isArray(items) ? items : []).filter(item => allowed.includes(item))),
  ];
  const universes = list(value?.universes, UNIVERSE_IDS).slice(0, MAX_HERO_PICKS);
  const characters = list(value?.characters, CHARACTER_NAMES).slice(
    0,
    MAX_HERO_PICKS - universes.length
  );
  return { universes, characters };
};

export const heroCount = heroes =>
  (heroes?.universes?.length || 0) + (heroes?.characters?.length || 0);

/**
 * A member's picks, from their account.
 */
export const heroesOf = currentUser =>
  cleanHeroes(currentUser?.attributes?.profile?.privateData?.[HEROES_KEY]);

/**
 * Tap a universe or a character: picked becomes unpicked and the other way round. A tap that
 * would go over the most picks changes nothing.
 *
 * @param {Object} heroes { universes, characters }
 * @param {'universes'|'characters'} kind
 * @param {string} value a universe id or a character's name
 * @returns {Object} the new picks
 */
export const toggleHero = (heroes, kind, value) => {
  const now = cleanHeroes(heroes);
  const picked = now[kind].includes(value);
  if (!picked && heroCount(now) >= MAX_HERO_PICKS) {
    return now;
  }
  return cleanHeroes({
    ...now,
    [kind]: picked ? now[kind].filter(v => v !== value) : [...now[kind], value],
  });
};

/**
 * Thunk: saves the picks in the member's account and refreshes it. Resolves to true or false.
 */
export const saveHeroes = heroes => (dispatch, getState, sdk) =>
  sdk.currentUser
    .updateProfile({
      privateData: { [HEROES_KEY]: { ...cleanHeroes(heroes), at: new Date().toISOString() } },
    })
    .then(() => dispatch(fetchCurrentUser({ enforce: true })))
    .then(() => true)
    .catch(() => false);

/**
 * React hook: the signed-in member's picks ({ universes: [], characters: [] } while the
 * feature is off or nobody is signed in).
 */
export const useHeroes = () => {
  const isOn = useFeature22('pickHeroes');
  const currentUser = useSelector(state => state.user?.currentUser);
  return isOn && currentUser?.id ? heroesOf(currentUser) : NO_HEROES;
};

/**
 * The searches "Picked for you" runs for a member's picks, characters and universes taking
 * turns, the first picked first: a character is searched by name, a universe by its id.
 *
 * @param {Object} heroes
 * @param {number} max the most searches
 * @returns {Array<Object>} listing query parameters
 */
export const heroSearches = (heroes, max = 4) => {
  const { universes, characters } = cleanHeroes(heroes);
  const searches = [];
  for (let i = 0; i < Math.max(universes.length, characters.length); i += 1) {
    if (characters[i]) {
      searches.push({ keywords: characters[i] });
    }
    if (universes[i]) {
      searches.push({ pub_universe: universes[i] });
    }
  }
  return searches.slice(0, max);
};

/**
 * Listings from several searches, taking turns, so the row is mixed from the start.
 */
export const takeTurns = lists => {
  const mixed = [];
  const longest = Math.max(0, ...lists.map(list => list.length));
  for (let i = 0; i < longest; i += 1) {
    lists.forEach(list => {
      if (list[i]) {
        mixed.push(list[i]);
      }
    });
  }
  return mixed;
};

// ---- "This member just signed up" (kept for this browser tab only) ----

const JUST_SIGNED_UP_KEY = 'capeswap.justSignedUp';

const session = () => {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch (e) {
    return null;
  }
};

export const markJustSignedUp = () => {
  try {
    session()?.setItem(JUST_SIGNED_UP_KEY, '1');
  } catch (e) {
    // No storage: the picker is simply not offered after sign-up
  }
};

export const clearJustSignedUp = () => {
  try {
    session()?.removeItem(JUST_SIGNED_UP_KEY);
  } catch (e) {
    // Nothing to clear
  }
};

export const isJustSignedUp = () => {
  try {
    return session()?.getItem(JUST_SIGNED_UP_KEY) === '1';
  } catch (e) {
    return false;
  }
};
