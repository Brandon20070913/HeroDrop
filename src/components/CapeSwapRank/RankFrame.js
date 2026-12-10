import React from 'react';
import classNames from 'classnames';

import { useIntl } from '../../util/reactIntl';
import { FRAMED_RANKS, savedRankOf } from '../../util/capeswapRanks';

import css from './RankFrame.module.css';

/**
 * CapeSwap trust rebuild (6-3): the rank frame around a profile photo. Hero: a red ring with a
 * "Hero" tag. Legend: a dark double ring with a "Legend" tag. Rookie, or no saved rank: the
 * photo as it was, with nothing around it.
 *
 * The same frame everywhere (profile, seller card, Hall of Fame): only its size changes. It
 * never uses the yellow of the paid Premium sticker.
 *
 * @param {Object} props
 * @param {Object} props.user the member, with their saved rank
 * @param {'large'|'medium'|'small'} props.size
 * @param {string?} props.className
 * @param {ReactNode} props.children the avatar
 */
const RankFrame = props => {
  const { user, size = 'large', className, children } = props;
  const intl = useIntl();
  const rank = savedRankOf(user);
  if (!FRAMED_RANKS.includes(rank)) {
    return children;
  }
  const name = intl.formatMessage({ id: `HeroDrop.rank.${rank}` });
  return (
    <span className={classNames(css.frame, css[rank], css[size], className)}>
      {children}
      <span className={css.tag} aria-hidden="true">
        {name}
      </span>
      <span className={css.visuallyHidden}>
        {intl.formatMessage({ id: 'HeroDrop.rank.frameLabel' }, { rank: name })}
      </span>
    </span>
  );
};

export default RankFrame;
