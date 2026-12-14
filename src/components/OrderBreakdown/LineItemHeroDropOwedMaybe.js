import React from 'react';
import { FormattedMessage, intlShape } from '../../util/reactIntl';
import { formatMoney } from '../../util/currency';
import { types as sdkTypes } from '../../util/sdkLoader';
import { LINE_ITEM_HERODROP_OWES_SELLER, propTypes } from '../../util/types';
import { resolveLatestProcessName, getProcess } from '../../transactions/transaction';

import css from './OrderBreakdown.module.css';

const { Money } = sdkTypes;

/**
 * HeroDrop: the part of the seller's money that HeroDrop sends separately, as a positive amount.
 *
 * It exists when the buyer used the grand opening code and the discount was larger than
 * HeroDrop's fee: a payment cannot pay a seller more than the buyer paid, so the rest is
 * left out of the payment and HeroDrop sends it by hand.
 *
 * There is nothing to send on an order that was cancelled and refunded.
 *
 * @param {propTypes.transaction} transaction
 * @returns {Money|null} for example $7.50, or null when nothing is owed
 */
export const heroDropOwedToSeller = transaction => {
  const lineItems = transaction?.attributes?.lineItems || [];
  const owedLineItem = lineItems.find(
    item => item.code === LINE_ITEM_HERODROP_OWES_SELLER && !item.reversal
  );
  const amount = owedLineItem?.lineTotal?.amount;
  if (!owedLineItem || !amount) {
    return null;
  }

  const processName = resolveLatestProcessName(transaction?.attributes?.processName);
  const process = processName ? getProcess(processName) : null;
  const isRefunded = process ? process.isRefunded(transaction?.attributes?.lastTransition) : false;

  return isRefunded ? null : new Money(Math.abs(amount), owedLineItem.lineTotal.currency);
};

/**
 * HeroDrop: under the seller's total, show how that total reaches them on an order that used
 * the grand opening code: the part paid out with the order, and the part HeroDrop sends.
 *
 * The buyer never sees this, and neither does a seller on an order where nothing is owed.
 *
 * @component
 * @param {Object} props
 * @param {propTypes.transaction} props.transaction - The transaction to render
 * @param {boolean} props.isProvider - Whether the viewer is the seller
 * @param {intlShape} props.intl - The intl object
 * @returns {JSX.Element}
 */
const LineItemHeroDropOwedMaybe = props => {
  const { transaction, isProvider, intl } = props;
  const owed = isProvider ? heroDropOwedToSeller(transaction) : null;
  const payoutTotal = transaction?.attributes?.payoutTotal;

  if (!owed || !payoutTotal) {
    return null;
  }

  const formattedOwed = formatMoney(intl, owed);

  return (
    <div className={css.heroDropOwed}>
      <div className={css.heroDropOwedLine}>
        <span className={css.itemLabel}>
          <FormattedMessage id="HeroDrop.promo.breakdown.paidWithOrder" />
        </span>
        <span className={css.itemValue} translate="no">
          {formatMoney(intl, payoutTotal)}
        </span>
      </div>
      <div className={css.heroDropOwedLine}>
        <span className={css.itemLabel}>
          <FormattedMessage id="HeroDrop.promo.breakdown.sentByHeroDrop" />
        </span>
        <span className={css.itemValue} translate="no">
          {formattedOwed}
        </span>
      </div>
      <p className={css.heroDropOwedNote}>
        <FormattedMessage
          id="HeroDrop.promo.breakdown.sellerNote"
          values={{ amount: formattedOwed }}
        />
      </p>
    </div>
  );
};

export default LineItemHeroDropOwedMaybe;
