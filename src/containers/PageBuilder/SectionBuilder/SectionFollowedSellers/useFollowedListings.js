import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { useConfiguration } from '../../../../context/configurationContext';
import { makeGetListingsByIdSelector } from '../../../../ducks/marketplaceData.duck';
import { useFamilyMode, withoutFamilyHidden } from '../../../../util/capeswapFamilyMode';
import { followingOfUser, useFollowsOn } from '../../../../util/capeswapFollows';
import configCapeSwapBuying from '../../../../config/configCapeSwapBuying';

import { loadFollowedListings } from './followedListings';

const NO_IDS = [];

/**
 * CapeSwap Follow a seller (switch FOLLOW_SELLERS): the listings for "From sellers you follow",
 * found once the page runs in the browser (they depend on who is signed in).
 *
 * @param {Object?} options
 * @param {boolean?} options.enabled false finds nothing (for a switched-off section)
 * @returns {{ follows: boolean, isLoading: boolean, failed: boolean, listings: Array<Object>,
 *   retry: Function }} follows: the signed-in member follows at least one seller. Without it
 *   the shelf is not drawn at all.
 */
const useFollowedListings = ({ enabled = true } = {}) => {
  const config = useConfiguration();
  const dispatch = useDispatch();
  const on = useFollowsOn();
  const settings = configCapeSwapBuying.follows || {};

  const currentUser = useSelector(state => state.user?.currentUser);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const ownUserId = currentUser?.id?.uuid || null;
  const active = enabled && on && mounted && !!ownUserId;
  // The sellers followed last come first: they are the ones asked for
  const sellerIds = useMemo(() => (active ? [...followingOfUser(currentUser)].reverse() : NO_IDS), [
    active,
    currentUser,
  ]);
  const sellerKey = sellerIds.join(',');

  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  // Found once for each member and each list of sellers: hearting a card does not reload the row
  const loadedFor = useRef(null);
  useEffect(() => {
    if (!active || sellerIds.length === 0) {
      loadedFor.current = null;
      setResult(null);
      return;
    }
    const asked = `${ownUserId}:${sellerKey}:${attempt}`;
    if (loadedFor.current === asked) {
      return;
    }
    loadedFor.current = asked;
    setResult(null);
    dispatch(loadFollowedListings({ config, sellerIds, settings })).then(found => {
      // A member who followed someone else meanwhile gets their own row instead
      if (loadedFor.current === asked) {
        setResult(found);
      }
    });
  }, [active, ownUserId, sellerKey, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const getListings = useMemo(makeGetListingsByIdSelector, []);
  const ids = result?.ids || NO_IDS;
  const all = useSelector(state => getListings(state, ids));
  // CapeSwap Family Mode (10): while it is on, mature listings are left out
  const familyMode = useFamilyMode();
  const listings = useMemo(() => withoutFamilyHidden(all, familyMode), [all, familyMode]);
  const retry = useCallback(() => setAttempt(n => n + 1), []);

  return {
    follows: active && sellerIds.length > 0,
    isLoading: result === null,
    failed: result?.failed === true,
    listings,
    retry,
  };
};

export default useFollowedListings;
