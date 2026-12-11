import React from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import configCapeSwapTrust from '../../config/configCapeSwapTrust';
import { heldBuyerBadgesOf } from '../../util/capeswapBuyerTrust';

import css from './SellerTrust.module.css';

/**
 * CapeSwap trust rebuild (6-2): the buyer badges a member holds, as the server job saved them
 * (metadata "buyerBadges", true or false per badge). Shown to sellers on orders and questions,
 * and on the member's profile. Nothing shows for a member who holds none.
 *
 * Badge names: "HeroDrop.buyerBadges.names.<set>.<badge>" in en.json, with the set picked in
 * configCapeSwapTrust.js (badgeNameSet). The plain meaning is "HeroDrop.buyerBadges.meaning.".
 * No amount or count is ever shown.
 */

// The small sign in each badge's circle
export const BUYER_BADGE_SIGNS = {
  'good-citizen': '✓',
  'lightning-hands': '⚡',
  completionist: '▣',
  'billionaire-by-day': '◆',
  eyewitness: '✎',
};

const nameSet = () => configCapeSwapTrust.badgeNameSet || 'original';

export const buyerBadgeNameId = id => `HeroDrop.buyerBadges.names.${nameSet()}.${id}`;
export const buyerBadgeMeaningId = id => `HeroDrop.buyerBadges.meaning.${id}`;

export const BuyerBadgeSign = props => (
  <span aria-hidden="true" className={css.sign}>
    {BUYER_BADGE_SIGNS[props.id] || '✓'}
  </span>
);

/**
 * @param {Object} props
 * @param {Object} props.user the buyer
 * @param {boolean?} props.withTitle show "Buyer badges" above the row
 * @param {boolean?} props.compact names only, with the meaning as the tooltip and for screen
 *   readers (for tight places like a question)
 * @param {string?} props.className
 */
export const BuyerBadgeRow = props => {
  const { user, withTitle = false, compact = false, className } = props;
  const intl = useIntl();
  const held = heldBuyerBadgesOf(user);
  if (held.length === 0) {
    return null;
  }
  const title = intl.formatMessage({ id: 'HeroDrop.buyerBadges.title' });
  return (
    <div className={classNames(css.badgeArea, className)}>
      {withTitle ? (
        <p className={css.buyerBadgesTitle} aria-hidden="true">
          {title}
        </p>
      ) : null}
      <ul className={css.badgeRow} aria-label={title}>
        {held.map(id => {
          const name = intl.formatMessage({ id: buyerBadgeNameId(id) });
          const meaning = intl.formatMessage({ id: buyerBadgeMeaningId(id) });
          return (
            <li
              key={id}
              className={classNames(css.badge, { [css.badgeCompact]: compact })}
              title={compact ? meaning : undefined}
            >
              <BuyerBadgeSign id={id} />
              <span className={css.badgeText}>
                <span className={css.badgeName}>{name}</span>
                {compact ? (
                  <span className={css.visuallyHidden}>{meaning}</span>
                ) : (
                  <span className={css.badgeMeaning}>{meaning}</span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

/**
 * "Buyer badges" as a card, for the seller's view of an order
 */
export const BuyerBadgeCard = props => {
  const { user, className } = props;
  if (heldBuyerBadgesOf(user).length === 0) {
    return null;
  }
  return (
    <section className={classNames(css.buyerCard, className)}>
      <h2 className={css.buyerCardTitle}>
        <FormattedMessage id="HeroDrop.buyerBadges.orderTitle" />
      </h2>
      <BuyerBadgeRow user={user} />
    </section>
  );
};

export default BuyerBadgeRow;
