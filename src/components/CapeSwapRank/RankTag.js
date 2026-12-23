import React from 'react';
import classNames from 'classnames';

import { useIntl } from '../../util/reactIntl';
import { FRAMED_RANKS, savedRankOf } from '../../util/capeswapRanks';

import css from './RankTag.module.css';

/**
 * CapeSwap (RR-5): the member's rank as a small tag right after their name, for places with no
 * profile photo to put the frame around (listing cards). The same words and colors as the tag on
 * RankFrame. Rookie, or no saved rank: nothing at all.
 *
 * It holds no button, because a listing card is one big link. The space after it keeps its word
 * apart from the PREMIUM sticker's for screen readers.
 *
 * @param {Object} props
 * @param {Object?} props.user the member, with their saved rank
 * @param {string?} props.className
 */
const RankTag = props => {
  const { user, className } = props;
  const intl = useIntl();
  const rank = savedRankOf(user);
  if (!FRAMED_RANKS.includes(rank)) {
    return null;
  }
  const name = intl.formatMessage({ id: `HeroDrop.rank.${rank}` });
  return (
    <>
      <span
        className={classNames(css.tag, css[rank], className)}
        title={intl.formatMessage({ id: 'HeroDrop.rank.frameLabel' }, { rank: name })}
      >
        {name}
      </span>{' '}
    </>
  );
};

export default RankTag;
