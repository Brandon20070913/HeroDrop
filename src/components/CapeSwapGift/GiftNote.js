import React from 'react';

import { FormattedMessage } from '../../util/reactIntl';
import { useFeature22 } from '../../util/capeswapFeatures22';
import { giftOf } from '../../util/capeswapGiftCore';
import { NamedLink } from '../../components';

import css from './CapeSwapGift.module.css';

/**
 * CapeSwap Send as a gift (22 features, 10) on the order page.
 * - The seller: "GIFT: no prices in the box", the buyer's message, and a link to the packing
 *   slip (the message and no prices), ready to print.
 * - The buyer: a short line saying the seller was asked, and their own message.
 * Nothing shows on an order that is not a gift.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.protectedData the order's protectedData (gift, giftMessage)
 * @param {'customer'|'provider'} props.transactionRole
 * @param {string?} props.orderId the order's id, for the packing slip link
 * @param {string?} props.className
 * @returns {JSX.Element|null}
 */
const GiftNote = props => {
  const { protectedData, transactionRole, orderId, className } = props;
  const isOn = useFeature22('giftOrders');
  const { isGift, message } = giftOf(protectedData);
  if (!isOn || !isGift) {
    return null;
  }
  const isSeller = transactionRole === 'provider';
  const classes = className ? `${css.note} ${className}` : css.note;

  return (
    <section className={classes} aria-labelledby="capeswap-gift-note-title">
      <h3 id="capeswap-gift-note-title" className={css.noteTitle}>
        <FormattedMessage
          id={isSeller ? 'HeroDrop.gift.order.sellerTitle' : 'HeroDrop.gift.order.buyerTitle'}
        />
      </h3>
      <p className={css.noteText}>
        <FormattedMessage
          id={isSeller ? 'HeroDrop.gift.order.sellerText' : 'HeroDrop.gift.order.buyerText'}
        />
      </p>
      {message ? (
        <>
          <p className={css.noteLabel}>
            <FormattedMessage id="HeroDrop.gift.order.messageLabel" />
          </p>
          <blockquote className={css.noteMessage}>{message}</blockquote>
        </>
      ) : (
        <p className={css.noteText}>
          <FormattedMessage id="HeroDrop.gift.order.noMessage" />
        </p>
      )}
      {isSeller && orderId ? (
        <NamedLink className={css.slipLink} name="PackingSlipPage" params={{ id: orderId }}>
          <FormattedMessage id="HeroDrop.gift.order.slipLink" />
        </NamedLink>
      ) : null}
    </section>
  );
};

export default GiftNote;
