import React, { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { FormattedMessage } from '../../../util/reactIntl';
import { stringify } from '../../../util/urlHelpers';
import { getJson } from '../../../util/capeswapOneTap';
import { useAiFeatures } from '../../../util/capeswapAi';
import { useMounted } from '../../../util/capeswapSafety';
import { isCollectionItem } from '../../../util/capeswapCollection';
import {
  CLOSEST_MATCHES_ANCHOR,
  fetchMatchListings,
  soldOrClosed,
} from '../../../util/capeswapClosestMatches';
import { makeGetListingsByIdSelector } from '../../../ducks/marketplaceData.duck';
import { useFamilyMode, withoutFamilyHidden } from '../../../util/capeswapFamilyMode';
import { types as sdkTypes } from '../../../util/sdkLoader';
import { ListingCard, NamedLink } from '../../../components';

import css from './ClosestMatches.module.css';

const { UUID } = sdkTypes;
const WHY = ['itemNumber', 'line', 'price'];
const NO_IDS = [];

/**
 * A search for more of the same category and universe: the way on when nothing matched.
 */
const moreLikeThis = publicData =>
  [1, 2, 3].reduce(
    (all, level) => {
      const value = publicData[`categoryLevel${level}`];
      return value ? { ...all, [`pub_categoryLevel${level}`]: value } : all;
    },
    publicData.universe ? { pub_universe: publicData.universe } : {}
  );

// The server never knows whose listing this is, so it draws these parts for the seller too. The
// seller's browser keeps them until the page has loaded, then takes them away. Taking them away
// in the first draw would make it differ from the server's, and React would throw the server's
// page away and draw it again (React error 418). The matches are never asked for the seller.
const useShow = (listing, isOwnListing) => {
  const features = useAiFeatures();
  const mounted = useMounted();
  const forShoppers = !!soldOrClosed(listing) && !isCollectionItem(listing);
  const matchesOn = !!features.closestMatches;
  const isOwnAfterMount = mounted && isOwnListing;
  return {
    show: matchesOn && forShoppers && !isOwnAfterMount,
    ask: matchesOn && forShoppers && !isOwnListing,
    showMore: !matchesOn && forShoppers && !isOwnAfterMount,
  };
};

/**
 * In the buy column of a sold or closed listing: a link down to the closest matches. While the
 * closest matches are switched off, a link to more of the same category and universe instead,
 * so the page is not a dead end (user friction #22).
 */
export const ClosestMatchesLink = ({ listing, isOwnListing }) => {
  const { show, showMore } = useShow(listing, isOwnListing);
  if (showMore) {
    return (
      <NamedLink
        name="SearchPage"
        to={{ search: `?${stringify(moreLikeThis(listing.attributes?.publicData || {}))}` }}
        className={css.jumpLink}
      >
        <FormattedMessage id="HeroDrop.closestMatches.more" />
      </NamedLink>
    );
  }
  if (!show) {
    return null;
  }
  return (
    <a className={css.jumpLink} href={`#${CLOSEST_MATCHES_ANCHOR}`}>
      <FormattedMessage id="HeroDrop.closestMatches.jump" />
    </a>
  );
};

/**
 * CapeSwap Sold out? Closest matches (AI feature 20): on a sold or closed listing's page, the
 * closest live listings instead of a dead end. The same item number first, then the same
 * line or character in the same universe and category, then a similar price. No AI.
 *
 * With no matches (or while the server can't be reached) a link to more of the same category
 * and universe shows instead. Switch: CLOSEST_MATCHES_ENABLED.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing the listing, with its currentStock
 * @param {boolean} props.isOwnListing
 * @param {Object} props.config
 */
const ClosestMatches = ({ listing, isOwnListing, config }) => {
  const dispatch = useDispatch();
  const { show, ask } = useShow(listing, isOwnListing);
  const listingId = listing?.id?.uuid;
  const [found, setFound] = useState({ listingId: null, ids: [], why: {} });

  useEffect(() => {
    if (!ask || !listingId) {
      return undefined;
    }
    let active = true;
    getJson('/api/ai/closest-matches', { listingId }).then(data => {
      const matches = data && data.ok && Array.isArray(data.matches) ? data.matches : [];
      const why = matches.reduce(
        (all, m) => (m && m.id && WHY.includes(m.why) ? { ...all, [m.id]: m.why } : all),
        {}
      );
      dispatch(fetchMatchListings(Object.keys(why), config)).then(ids => {
        if (active) {
          setFound({ listingId, ids, why });
        }
      });
    });
    return () => {
      active = false;
    };
    // config is the same for the whole visit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, listingId]);

  const ids = found.listingId === listingId ? found.ids : NO_IDS;
  const listingIds = useMemo(() => ids.map(id => new UUID(id)), [ids]);
  const selectListingsById = useMemo(makeGetListingsByIdSelector, []);
  const allMatches = useSelector(state => selectListingsById(state, listingIds));
  // CapeSwap Family Mode (10): while it is on, mature listings are left out
  const familyMode = useFamilyMode();
  const listings = useMemo(() => withoutFamilyHidden(allMatches, familyMode), [
    allMatches,
    familyMode,
  ]);

  if (!show) {
    return null;
  }
  const state = soldOrClosed(listing);
  const publicData = listing.attributes?.publicData || {};

  return (
    <section
      id={CLOSEST_MATCHES_ANCHOR}
      className={css.root}
      aria-labelledby="capeswapClosestMatchesTitle"
    >
      <h2 id="capeswapClosestMatchesTitle" className={css.title}>
        <FormattedMessage id="HeroDrop.closestMatches.title" />
      </h2>
      <p className={css.intro}>
        <FormattedMessage id={`HeroDrop.closestMatches.intro.${state}`} />
      </p>
      {listings.length > 0 ? (
        <ul className={css.cards}>
          {listings.map(l => (
            <li key={l.id.uuid} className={css.card}>
              <ListingCard
                listing={l}
                renderSizes="(max-width: 549px) 50vw, (max-width: 1023px) 33vw, 250px"
              />
              <span className={css.why}>
                <FormattedMessage id={`HeroDrop.closestMatches.why.${found.why[l.id.uuid]}`} />
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <NamedLink
        name="SearchPage"
        to={{ search: `?${stringify(moreLikeThis(publicData))}` }}
        className={css.more}
      >
        <FormattedMessage id="HeroDrop.closestMatches.more" />
      </NamedLink>
    </section>
  );
};

export default ClosestMatches;
