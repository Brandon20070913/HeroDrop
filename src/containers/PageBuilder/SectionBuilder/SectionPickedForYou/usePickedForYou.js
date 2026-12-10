import { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { useConfiguration } from '../../../../context/configurationContext';
import { makeGetListingsByIdSelector } from '../../../../ducks/marketplaceData.duck';
import { selectFavoriteIds } from '../../../../ducks/favorites.duck';
import { useFamilyMode, withoutFamilyHidden } from '../../../../util/capeswapFamilyMode';
import { readRecentlyViewed } from '../../../../util/capeswapHomeSections';
import { heroCount, useHeroes } from '../../../../util/capeswapHeroes';
import configHomeSections from '../../../../config/configHomeSections';

import { loadPicks } from './pickedForYou';

const NO_IDS = [];

/**
 * CapeSwap Picked For You: finds the listings picked for this visitor, once the page runs in
 * the browser (the picks depend on who is looking). How they are picked is in pickedForYou.js.
 *
 * Used by the Fresh Drops section (its "Picked for you" tab) and by SectionPickedForYou.
 *
 * @param {Object?} options
 * @param {boolean?} options.enabled false finds nothing (for a switched-off section)
 * @returns {{ picks: Object|null, listings: Array<Object>, isLoading: boolean }}
 *   picks is { kind, title, ids } once found, and null while they are being found
 */
const usePickedForYou = ({ enabled = true } = {}) => {
  const config = useConfiguration();
  const dispatch = useDispatch();
  const settings = configHomeSections.pickedForYou || {};

  const isAuthenticated = useSelector(state => state.auth?.isAuthenticated === true);
  const currentUser = useSelector(state => state.user?.currentUser);
  const heartedIds = useSelector(selectFavoriteIds);
  const ownUserId = currentUser?.id?.uuid || null;
  // A signed-in visitor's hearts are known once their account has loaded
  const isUserKnown = !isAuthenticated || !!ownUserId;
  // CapeSwap Pick your heroes (22 features, 24): used while there is no shopping history yet
  const heroes = useHeroes();

  const [picks, setPicks] = useState(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // The picks are found once for each visitor: hearting a card does not reshuffle the row
  const loadedFor = useRef(null);
  useEffect(() => {
    const visitor = ownUserId || 'signed-out';
    if (!enabled || !mounted || !isUserKnown || loadedFor.current === visitor) {
      return;
    }
    loadedFor.current = visitor;
    setPicks(null);
    dispatch(
      loadPicks({
        config,
        ownUserId,
        heartedIds: ownUserId ? heartedIds : [],
        viewedIds: readRecentlyViewed(settings.recentlyViewedKept || 20),
        heroes: heroCount(heroes) > 0 ? heroes : null,
        settings,
      })
    ).then(result => {
      // A visitor who signed in or out meanwhile gets their own picks instead
      if (loadedFor.current === visitor) {
        setPicks(result);
      }
    });
  }, [enabled, mounted, isUserKnown, ownUserId]);

  const getListings = useMemo(makeGetListingsByIdSelector, []);
  const ids = picks?.ids || NO_IDS;
  const allPicks = useSelector(state => getListings(state, ids));
  // CapeSwap Family Mode (10): while it is on, mature listings are left out
  const familyMode = useFamilyMode();
  const listings = useMemo(() => withoutFamilyHidden(allPicks, familyMode), [allPicks, familyMode]);

  return { picks, listings, isLoading: picks === null };
};

export default usePickedForYou;
