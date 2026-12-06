import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { cartIdsOf } from '../../util/heroDropCart';
import { GUEST_CART_STORAGE_KEY } from '../../util/heroDropGuestCart';
import {
  loadGuestCart,
  selectGuestCartIds,
  selectGuestCartLoaded,
} from '../../ducks/guestCart.duck';
import { mergeGuestCart } from '../../ducks/cart.duck';

/**
 * HeroDrop: looks after the cart of a visitor who is not signed in. It shows nothing.
 *
 * - It reads that cart from the browser once the page has loaded, and again when another tab
 *   changes it.
 * - When someone is signed in and the browser still holds such items, it moves them into the
 *   cart on their account.
 *
 * It sits once at the root of the app, so it works on every page. Reading the browser's storage
 * makes no server call. A server call is made only when there are items to move.
 *
 * @component
 * @returns {null}
 */
export const GuestCartKeeper = () => {
  const dispatch = useDispatch();
  const guestIds = useSelector(selectGuestCartIds);
  const guestCartLoaded = useSelector(selectGuestCartLoaded);
  const currentUser = useSelector(state => state.user.currentUser);
  const userId = currentUser?.id?.uuid;
  // What is saved on the account. When it changes after a save, the move is tried again for the
  // items that were still on their way.
  const savedKey = cartIdsOf(currentUser).join(',');
  const guestKey = guestIds.join(',');

  useEffect(() => {
    if (!guestCartLoaded) {
      dispatch(loadGuestCart());
    }
  }, [guestCartLoaded, dispatch]);

  useEffect(() => {
    const onStorage = e => {
      // A null key means the whole storage was cleared
      if (e.key === GUEST_CART_STORAGE_KEY || e.key === null) {
        dispatch(loadGuestCart());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [dispatch]);

  useEffect(() => {
    if (userId && guestKey) {
      dispatch(mergeGuestCart());
    }
  }, [userId, guestKey, savedKey, dispatch]);

  return null;
};

export default GuestCartKeeper;
