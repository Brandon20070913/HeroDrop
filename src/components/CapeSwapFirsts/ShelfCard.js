import React from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useFirst } from '../../util/capeswapFirsts';
import { DELIVERED_STATES, searchForOrders } from '../../util/capeswapShelfCard';
import NamedLink from '../NamedLink/NamedLink';

import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap Shelf Card (19).
 *
 * - ShelfCardLink: "Print your shelf card" on the buyer's order page once it was delivered.
 * - ShelfCard: the 3.5 × 2 in card itself, black on white, museum style, with a light cut line
 *   (the print page, src/containers/ShelfCardPage).
 *
 * Nothing shows while the feature is switched off.
 */

/**
 * @component
 * @param {Object} props
 * @param {string} props.transactionId
 * @param {'customer'|'provider'} props.transactionRole
 * @param {string} props.processState
 * @returns {JSX.Element|null}
 */
export const ShelfCardLink = props => {
  const { transactionId, transactionRole, processState } = props;
  const isOn = useFirst('shelfCard');
  if (
    !isOn ||
    transactionRole !== 'customer' ||
    !transactionId ||
    !DELIVERED_STATES.includes(processState)
  ) {
    return null;
  }
  return (
    <p className={css.shelfCardLine}>
      <NamedLink
        className={css.shelfCardLink}
        name="ShelfCardPage"
        to={{ search: searchForOrders([transactionId]) }}
      >
        <FormattedMessage id="HeroDrop.firsts.shelf.orderLink" />
      </NamedLink>{' '}
      <span className={css.shelfCardHint}>
        <FormattedMessage id="HeroDrop.firsts.shelf.orderHint" />
      </span>
    </p>
  );
};

/**
 * @component
 * @param {Object} props
 * @param {Object} props.card from shelfCardOf
 * @param {string} props.handle "@name"
 * @param {Object} props.classes the print page's card classes
 * @returns {JSX.Element}
 */
export const ShelfCard = props => {
  const { card, handle, classes } = props;
  const intl = useIntl();
  const details = [card.line, card.year ? `${card.year}` : null].filter(Boolean).join(' · ');
  const edition = card.edition
    ? intl.formatMessage(
        { id: 'HeroDrop.firsts.shelf.edition' },
        {
          number: intl.formatNumber(card.edition.number),
          size: intl.formatNumber(card.edition.size),
        }
      )
    : card.editionText;
  return (
    <div className={classes.card}>
      <div className={classes.cardText}>
        <p className={classes.cardName}>{card.name}</p>
        {details ? <p className={classes.cardDetails}>{details}</p> : null}
        {edition ? <p className={classes.cardEdition}>{edition}</p> : null}
      </div>
      <div className={classes.cardFoot}>
        <p className={classes.cardFrom}>
          {handle ? <FormattedMessage id="HeroDrop.firsts.shelf.from" values={{ handle }} /> : null}
        </p>
        <span className={classes.cardMark}>CapeSwap</span>
      </div>
    </div>
  );
};
