import React, { useId, useState } from 'react';
import classNames from 'classnames';

import { useIntl } from '../../util/reactIntl';
import { formatMoneyShort } from '../../util/currency';
import { types as sdkTypes } from '../../util/sdkLoader';
import {
  QUALIFYING_SALE_MIN_CENTS,
  SALES_FOR_TRUSTED_BADGE,
} from '../../util/capeswapSellerStatsCore';
import { getBadgeDrawing, isTrustedSeller } from '../../util/heroDropBadges';
import { isPremiumMember } from '../../util/heroDropPremium';

import StickerTag from '../StickerTag/StickerTag';

import capeDrawing from '../../assets/badges/badge-cape.svg';
import jetDrawing from '../../assets/badges/badge-jet.svg';
import aceDrawing from '../../assets/badges/badge-ace.svg';
import botDrawing from '../../assets/badges/badge-bot.svg';
import sparkDrawing from '../../assets/badges/badge-spark.svg';
import ninjaDrawing from '../../assets/badges/badge-ninja.svg';

import css from './UserBadges.module.css';

// Original HeroDrop drawings
const DRAWINGS = {
  cape: capeDrawing,
  jet: jetDrawing,
  ace: aceDrawing,
  bot: botDrawing,
  spark: sparkDrawing,
  ninja: ninjaDrawing,
};

// The width and height of the Trusted Seller badge in each place, in pixels
const BADGE_SIZES = { card: 15, inbox: 16, item: 20, title: 32 };

/**
 * HeroDrop: what goes right after a user's name.
 *   - the Trusted Seller badge, for a seller the owner marked as trusted
 *   - a small yellow PREMIUM sticker, for a Premium member
 *
 * Both are read from the user's metadata, which only the marketplace owner can set.
 * A user with neither gets nothing at all, not even an empty box.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to component's own css.root
 * @param {Object?} props.user a user, as Sharetribe sends it
 * @param {('card'|'inbox'|'item'|'title')?} props.size where the badges sit: on a listing card
 *   (15px), in the inbox and on the order page (16px), on the item page's seller card (20px),
 *   or beside the profile page title (32px)
 * @param {boolean?} props.showPremium false leaves the PREMIUM sticker out
 * @param {Object?} props.premiumConfig the Premium settings. Defaults to configHeroDropPremium.js
 * @returns {JSX.Element|null} the badges, or nothing
 */
const UserBadges = props => {
  const { className, user, size = 'card', showPremium = true, premiumConfig } = props;
  const intl = useIntl();
  // CapeSwap: hovering or tapping the badge explains it
  const [tipOpen, setTipOpen] = useState(false);
  const tipId = useId();

  const isTrusted = isTrustedSeller(user);
  const isPremium = showPremium && isPremiumMember(user, premiumConfig);
  if (!isTrusted && !isPremium) {
    return null;
  }

  const sizeName = BADGE_SIZES[size] ? size : 'card';
  const pixels = BADGE_SIZES[sizeName];

  // On a listing card the badge sits inside the card's link, where a button cannot go: there
  // the explanation is the badge's hover text. Elsewhere it is a small button with a tip.
  const canExplain = sizeName === 'item' || sizeName === 'title';
  const explanation = intl.formatMessage(
    { id: 'HeroDrop.badge.explain' },
    {
      needed: SALES_FOR_TRUSTED_BADGE,
      amount: formatMoneyShort(intl, new sdkTypes.Money(QUALIFYING_SALE_MIN_CENTS, 'USD')),
    }
  );
  const badgeImage = isTrusted ? (
    <img
      className={css.badge}
      src={DRAWINGS[getBadgeDrawing(user)]}
      alt={intl.formatMessage({ id: 'HeroDrop.badge.trustedSellerAlt' })}
      title={canExplain ? undefined : explanation}
      width={pixels}
      height={pixels}
    />
  ) : null;

  return (
    <span className={classNames(css.root, css[sizeName], className)}>
      {isTrusted && canExplain ? (
        <span className={css.badgeWrap}>
          <button
            type="button"
            className={css.badgeButton}
            aria-describedby={tipId}
            onClick={e => {
              // The badge can sit inside a bigger clickable area: only the tip opens
              e.preventDefault();
              e.stopPropagation();
              setTipOpen(!tipOpen);
            }}
            onBlur={() => setTipOpen(false)}
          >
            {badgeImage}
          </button>
          <span
            role="tooltip"
            id={tipId}
            className={classNames(css.tip, { [css.tipOpen]: tipOpen })}
          >
            {explanation}
          </span>
        </span>
      ) : isTrusted ? (
        badgeImage
      ) : null}
      {isPremium ? (
        <StickerTag
          className={css.premium}
          size={sizeName === 'title' ? 'large' : 'small'}
          tilted={sizeName === 'title'}
        >
          {intl.formatMessage({ id: 'HeroDrop.premium.badge' })}
        </StickerTag>
      ) : null}
    </span>
  );
};

export default UserBadges;
