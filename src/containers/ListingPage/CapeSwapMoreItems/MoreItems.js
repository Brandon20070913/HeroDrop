import React, { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { useAiFeatures } from '../../../util/capeswapAi';
import { useBlockLists } from '../../../util/capeswapSafety';
import { useFamilyMode } from '../../../util/capeswapFamilyMode';
import { useShipsToHides } from '../../../util/capeswapShipsTo';
import { isCollectionItem } from '../../../util/capeswapCollection';
import { soldOrClosed } from '../../../util/capeswapClosestMatches';
import { formatSellerName } from '../../../util/heroDropListing';
import { makeGetListingsByIdSelector } from '../../../ducks/marketplaceData.duck';
import { ListingCard, NamedLink } from '../../../components';

import { loadMoreItems, pickMoreItems } from './moreItemsData';

import css from './MoreItems.module.css';

const NO_IDS = [];
// The rows are asked for when the visitor comes this close to them
const NEAR = '600px 0px';

const Row = ({ titleId, title, link, items }) => (
  <section className={css.root} aria-labelledby={titleId}>
    <div className={css.head}>
      <h2 id={titleId} className={css.title}>
        {title}
      </h2>
      {link}
    </div>
    <ul className={css.cards}>
      {items.map(l => (
        <li key={l.id.uuid} className={css.card}>
          <ListingCard
            listing={l}
            renderSizes="(max-width: 767px) 44vw, (max-width: 1023px) 33vw, 290px"
          />
        </li>
      ))}
    </ul>
  </section>
);

/**
 * CapeSwap "More from this seller" and "Similar items" (Rival Radar, finding 16), near the
 * bottom of the item page.
 *
 * - More from this seller: up to 8 of the seller's newest open listings, and a link to the shop.
 * - Similar items: the same category first, then the same universe. Only with at least 3 that
 *   aren't in the first row. Not on a sold or closed listing whose page has "Closest matches".
 *
 * Left out: this listing, closed and sold ones, sellers with a block between them and the
 * visitor, mature listings while Family Mode is on, and what doesn't ship to the visitor. A row
 * with nothing to show isn't drawn.
 *
 * Nothing is asked for until the page has loaded and the visitor comes near the rows, so the
 * page itself is as fast as before.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing the listing, with its author and its currentStock
 * @param {Object} props.config the app configuration
 * @returns {JSX.Element|null}
 */
const MoreItems = ({ listing, config }) => {
  const intl = useIntl();
  const dispatch = useDispatch();
  const aiFeatures = useAiFeatures();
  const listingId = listing?.id?.uuid;
  const [marker, setMarker] = useState(null);
  const [isNear, setIsNear] = useState(false);
  const [found, setFound] = useState(null);

  const isForSale = !!listingId && !!listing.author?.id && !isCollectionItem(listing);
  const hasClosestMatches = !!aiFeatures.closestMatches && !!soldOrClosed(listing);

  useEffect(() => {
    if (!marker || isNear) {
      return undefined;
    }
    if (typeof IntersectionObserver !== 'function') {
      setIsNear(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          setIsNear(true);
        }
      },
      { rootMargin: NEAR }
    );
    observer.observe(marker);
    return () => observer.disconnect();
  }, [marker, isNear]);

  useEffect(() => {
    if (!isNear || !isForSale) {
      return undefined;
    }
    let active = true;
    dispatch(loadMoreItems({ listing, config, withSimilar: !hasClosestMatches })).then(result => {
      if (active) {
        setFound({ listingId, ...result });
      }
    });
    return () => {
      active = false;
    };
    // Once for each listing: hearting a card or signing in doesn't load the rows again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNear, isForSale, listingId]);

  const current = found?.listingId === listingId ? found : null;
  const sellerIds = current?.sellerIds || NO_IDS;
  const similarIds = current?.similarIds || NO_IDS;
  const selectOfSeller = useMemo(makeGetListingsByIdSelector, []);
  const selectSimilar = useMemo(makeGetListingsByIdSelector, []);
  const ofSeller = useSelector(state => selectOfSeller(state, sellerIds));
  const similar = useSelector(state => selectSimilar(state, similarIds));

  const familyMode = useFamilyMode();
  const blockLists = useBlockLists();
  const isNotShipped = useShipsToHides();
  const { sellerItems, similarItems } = pickMoreItems({
    listing,
    ofSeller,
    similar,
    familyMode,
    isBlocked: blockLists.hides,
    isNotShipped,
  });

  if (!isForSale) {
    return null;
  }

  const sellerName = formatSellerName(listing.author.attributes?.profile?.displayName);
  const shopLink = (
    <NamedLink
      name="ProfilePage"
      params={{ id: listing.author.id.uuid }}
      className={css.shopLink}
      ariaLabel={
        sellerName
          ? intl.formatMessage({ id: 'HeroDrop.moreItems.viewShopLabel' }, { name: sellerName })
          : undefined
      }
    >
      <FormattedMessage id="HeroDrop.item.viewShop" />
    </NamedLink>
  );

  return (
    <>
      <span ref={setMarker} className={css.marker} aria-hidden="true" />
      {sellerItems.length > 0 ? (
        <Row
          titleId="capeswapMoreFromSellerTitle"
          title={<FormattedMessage id="HeroDrop.moreItems.sellerTitle" />}
          link={shopLink}
          items={sellerItems}
        />
      ) : null}
      {similarItems.length > 0 ? (
        <Row
          titleId="capeswapSimilarItemsTitle"
          title={<FormattedMessage id="HeroDrop.moreItems.similarTitle" />}
          items={similarItems}
        />
      ) : null}
    </>
  );
};

export default MoreItems;
