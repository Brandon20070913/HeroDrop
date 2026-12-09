import { useEffect } from 'react';
import { useSelector } from 'react-redux';

import { apiBaseUrl } from '../../util/api';
import { isCollectionItem } from '../../util/capeswapCollection';

// Listings this tab has already counted, so moving back and forth between pages counts once
const counted = new Set();
const STORAGE_KEY = 'capeswapCountedViews';

const alreadyCounted = id => {
  if (counted.has(id)) {
    return true;
  }
  try {
    const list = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(list) && list.includes(id);
  } catch (e) {
    return false;
  }
};

const markCounted = id => {
  counted.add(id);
  try {
    const list = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) || '[]');
    const next = (Array.isArray(list) ? list : []).filter(x => x !== id).slice(-99);
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...next, id]));
  } catch (e) {
    // Storage off: the in-memory list still stops repeats on this page
  }
};

/**
 * CapeSwap listing stats (fix #33): tells the server that someone looked at this item, once per
 * browser tab. Only the listing's ID is sent; the server adds 1 to that day's count and keeps
 * nothing about the visitor. The seller's own visits and listings that aren't published don't
 * count. It waits until the signed-in user is known, so a seller isn't counted by mistake.
 *
 * @param {Object?} listing the listing on the page
 * @param {boolean} isOwnListing true when the visitor is its seller
 */
const useCountListingView = (listing, isOwnListing) => {
  const isAuthenticated = useSelector(state => !!state.auth?.isAuthenticated);
  const hasCurrentUser = useSelector(state => !!state.user?.currentUser?.id);
  const ready = !isAuthenticated || hasCurrentUser;
  const id = listing?.id?.uuid;
  const isPublished = listing?.attributes?.state === 'published';
  const skip = !id || !isPublished || isOwnListing || isCollectionItem(listing);

  useEffect(() => {
    if (!ready || skip || typeof window === 'undefined' || typeof window.fetch !== 'function') {
      return;
    }
    if (alreadyCounted(id)) {
      return;
    }
    markCounted(id);
    window
      .fetch(`${apiBaseUrl()}/api/capeswap/listing-view`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listingId: id }),
        keepalive: true,
      })
      .catch(() => null);
  }, [id, skip, ready]);
};

export default useCountListingView;
