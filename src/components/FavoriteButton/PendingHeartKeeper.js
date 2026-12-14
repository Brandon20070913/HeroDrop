import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { takePendingHeart } from '../../util/heroDropPendingHeart';
import { addFavorite } from '../../ducks/favorites.duck';

/**
 * User friction #21: saves the heart someone tapped before signing in, once they are signed in.
 * It shows nothing and sits once at the root of the app, like GuestCartKeeper.
 *
 * @component
 * @returns {null}
 */
export const PendingHeartKeeper = () => {
  const dispatch = useDispatch();
  const userId = useSelector(state => state.user?.currentUser?.id?.uuid);

  useEffect(() => {
    if (!userId) {
      return;
    }
    const listingId = takePendingHeart();
    if (listingId) {
      dispatch(addFavorite(listingId));
    }
  }, [userId, dispatch]);

  return null;
};

export default PendingHeartKeeper;
