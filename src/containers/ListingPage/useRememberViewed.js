import { useEffect } from 'react';

import configHomeSections from '../../config/configHomeSections';
import { rememberViewed } from '../../util/capeswapHomeSections';
import { isCollectionItem } from '../../util/capeswapCollection';

/**
 * CapeSwap Picked For You: remember that this browser looked at a listing, so the home page can
 * pick similar ones. Only the listing's ID is kept, in the browser's own storage on the
 * visitor's device (the last 20, see config/configHomeSections.js). The visitor's own listings,
 * and listings that are not published, are not remembered.
 *
 * @param {Object?} listing the listing on the page
 * @param {boolean} isOwnListing true when the visitor is its seller
 */
const useRememberViewed = (listing, isOwnListing) => {
  const id = listing?.id?.uuid;
  const isPublished = listing?.attributes?.state === 'published';
  const skip = !id || !isPublished || isOwnListing || isCollectionItem(listing);
  useEffect(() => {
    if (!skip) {
      rememberViewed(id, configHomeSections.pickedForYou?.recentlyViewedKept || 20);
    }
  }, [id, skip]);
};

export default useRememberViewed;
