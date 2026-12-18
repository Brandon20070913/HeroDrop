import React, { useEffect, useState } from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { richText } from '../../util/richText';
import { formatSellerName } from '../../util/heroDropListing';
import { statsLineParts } from '../../util/capeswapSellerStats';
import { profileShareUrl } from '../../util/capeswapShare';
import { awayUntilOf, formatAwayDate } from '../../util/capeswapAway';
import { isSellerProfileLayoutOn } from '../../util/capeswapSellerTrust';

import { AvatarLarge, H2, NamedLink, ShareMenu, UserBadges } from '../../components';
import { PackingBadge } from '../../components/CapeSwapFirsts/PackingScore';
import { BuyerBadgeRow } from '../../components/CapeSwapSellerTrust/BuyerBadges';
import RankFrame from '../../components/CapeSwapRank/RankFrame';
import { FollowButton, FollowerCount } from '../../components/CapeSwapFollow/FollowButton';
import {
  MemberSince,
  SellerBadgeRow,
  SellerNumbers,
} from '../../components/CapeSwapSellerTrust/SellerTrust';

import css from './ProfileHeader.module.css';

const MIN_LENGTH_FOR_LONG_WORDS = 20;

/**
 * The line under the bio: "Trusted Seller · ★ 4.9 (38 ratings) · 3 for sale · ...". A part that
 * does not apply is left out (capeswapSellerStats.js).
 */
export const StatsLine = props => {
  const { user, reviews, forSaleCount, collectionCount } = props;
  const intl = useIntl();
  const parts = statsLineParts({ user, reviews, forSaleCount, collectionCount });
  if (parts.length === 0) {
    return null;
  }
  return (
    <p className={css.stats}>
      {parts.map((part, i) => (
        <React.Fragment key={part.id}>
          {i > 0 ? <span aria-hidden="true"> · </span> : null}
          <span className={css.statsPart}>{intl.formatMessage({ id: part.id }, part.values)}</span>
        </React.Fragment>
      ))}
    </p>
  );
};

/**
 * CapeSwap away mode (fix #34): "Away until Jan 5" under the name. Drawn after the page loads,
 * because whether the date has passed depends on the visitor's clock.
 */
export const AwayNote = props => {
  const { user } = props;
  const intl = useIntl();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const until = mounted ? awayUntilOf(user) : null;
  if (!until) {
    return null;
  }
  return (
    <p className={css.away}>
      {intl.formatMessage(
        { id: 'HeroDrop.away.profileNote' },
        { date: formatAwayDate(intl, until) }
      )}
    </p>
  );
};

/**
 * CapeSwap: the top of the profile (reference/collection.html). A 120px round picture (or
 * initials on yellow), the @name with the Trusted Seller badge right after it, a one-line bio,
 * the stats line, and on the right the pills: "Follow" for everyone but the owner (while
 * FOLLOW_SELLERS is on), "Edit shop" and "Share my collection" for the owner, "Share profile"
 * for everyone. No city, address or location, ever.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.user the profile's user
 * @param {Object} props.view from profileView()
 * @param {Array<Object>} props.reviews the user's public reviews
 * @param {number} props.forSaleCount
 * @param {number} props.collectionCount
 * @param {string} props.rootUrl config.marketplaceRootURL
 * @param {string} props.marketplaceName
 * @returns {JSX.Element}
 */
const ProfileHeader = props => {
  const { user, view, reviews, forSaleCount, collectionCount, rootUrl, marketplaceName } = props;
  const intl = useIntl();
  const layoutOn = isSellerProfileLayoutOn();
  const { displayName, bio } = user?.attributes?.profile || {};
  const { banned, deleted } = user?.attributes || {};
  // "@name" for a handle, a plain name when it has spaces (DESIGN.md 9)
  const name = formatSellerName(displayName);
  const bioWithLinks = bio
    ? richText(bio, {
        linkify: true,
        longWordMinLength: MIN_LENGTH_FOR_LONG_WORDS,
        longWordClass: css.longWord,
      })
    : null;

  const userId = user?.id?.uuid;
  const shareText = intl.formatMessage(
    { id: 'HeroDrop.share.profileText' },
    { name, marketplaceName }
  );
  const shareCollectionText = intl.formatMessage(
    { id: 'HeroDrop.share.collectionText' },
    { name, marketplaceName }
  );

  return (
    <section className={css.root} aria-labelledby="profile-name">
      {/* Trust rebuild 6-3: a Hero or Legend frame around the photo */}
      <RankFrame user={user} size="large">
        <AvatarLarge className={css.avatar} user={user} disableProfileLink />
      </RankFrame>
      <div className={css.text}>
        <div className={css.nameRow}>
          <H2 as="h1" className={css.name} id="profile-name" translate="no">
            {name}
          </H2>
          {/* The Trusted Seller badge (and the PREMIUM sticker), right after the @name */}
          <UserBadges user={user} size="title" />
          {/* CapeSwap Packing Score (15): "Packs like a pro · 4.9", from 3 ratings */}
          <PackingBadge user={user} />
        </div>
        <AwayNote user={user} />
        {layoutOn ? <MemberSince user={user} className={css.memberSince} /> : null}
        {bioWithLinks ? <p className={css.bio}>{bioWithLinks}</p> : null}
        {layoutOn ? (
          <>
            {/* Trust rebuild 3-1: the badges and the four numbers, as the server job saved them */}
            <SellerBadgeRow user={user} className={css.trustBadges} />
            <SellerNumbers user={user} className={css.trustNumbers} />
          </>
        ) : (
          <StatsLine
            user={user}
            reviews={reviews}
            forSaleCount={forSaleCount}
            collectionCount={collectionCount}
          />
        )}
        {/* Trust rebuild 6-2: the buyer badges this member holds (none: nothing shows) */}
        <BuyerBadgeRow user={user} withTitle className={css.buyerBadges} />
        {/* Follow a seller (FOLLOW_SELLERS): the owner's own follower count, for their eyes only */}
        <FollowerCount userId={userId} className={css.followers} />
      </div>
      {userId ? (
        <div className={css.actions}>
          {/* Follow a seller (FOLLOW_SELLERS): shows for everyone but the owner */}
          {banned || deleted ? null : (
            <FollowButton className={css.action} sellerId={userId} sellerName={name} />
          )}
          {view.showEditShop ? (
            <NamedLink className={css.editShop} name="ProfileSettingsPage">
              <FormattedMessage id="HeroDrop.profile.editShop" />
            </NamedLink>
          ) : null}
          <ShareMenu
            className={css.action}
            tone="light"
            label={intl.formatMessage({ id: 'HeroDrop.profile.shareProfile' })}
            url={profileShareUrl(rootUrl, userId)}
            text={shareText}
            menuId="share-profile-menu"
          />
          {view.showShareCollection ? (
            <ShareMenu
              className={css.action}
              tone="dark"
              label={intl.formatMessage({ id: 'HeroDrop.profile.shareCollection' })}
              url={profileShareUrl(rootUrl, userId, { collection: true })}
              text={shareCollectionText}
              menuId="share-collection-menu"
            />
          ) : null}
        </div>
      ) : null}
    </section>
  );
};

export default ProfileHeader;
