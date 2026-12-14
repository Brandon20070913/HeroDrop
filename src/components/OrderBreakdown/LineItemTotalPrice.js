import React from 'react';
import { FormattedMessage, intlShape } from '../../util/reactIntl';
import { formatMoney } from '../../util/currency';
import { propTypes } from '../../util/types';
import { types as sdkTypes } from '../../util/sdkLoader';
import { resolveLatestProcessName, getProcess } from '../../transactions/transaction';

import { heroDropOwedToSeller } from './LineItemHeroDropOwedMaybe';

import css from './OrderBreakdown.module.css';

const { Money } = sdkTypes;

/**
 * A component that renders the total price as a line item.
 *
 * @component
 * @param {Object} props
 * @param {propTypes.transaction} props.transaction - The transaction to render
 * @param {boolean} props.isProvider - Whether the provider is the one receiving the commission
 * @param {intlShape} props.intl - The intl object
 * @returns {JSX.Element}
 */
const LineItemTotalPrice = props => {
  const { transaction, isProvider, intl } = props;
  const processName = resolveLatestProcessName(transaction?.attributes?.processName);
  if (!processName) {
    return null;
  }
  const process = getProcess(processName);
  const isCompleted = process.isCompleted(transaction?.attributes?.lastTransition);
  const isRefunded = process.isRefunded(transaction?.attributes?.lastTransition);

  // CapeSwap money: the seller's total is "You get" ("You got" once the order is completed)
  let providerTotalMessageId = 'HeroDrop.money.breakdown.youGet';
  if (isCompleted) {
    providerTotalMessageId = 'HeroDrop.money.breakdown.youGot';
  } else if (isRefunded) {
    providerTotalMessageId = 'OrderBreakdown.providerTotalRefunded';
  }

  const totalLabel = isProvider ? (
    <FormattedMessage id={providerTotalMessageId} />
  ) : (
    <FormattedMessage id="HeroDrop.money.breakdown.total" />
  );

  // HeroDrop grand opening offer: on an order that used the code, a part of the seller's money
  // may be sent by HeroDrop outside the payment. The seller's total includes that part, so it
  // is the same as on a normal sale. LineItemHeroDropOwedMaybe shows the two parts under it.
  const payoutTotal = transaction.attributes.payoutTotal;
  const owedToSeller = isProvider ? heroDropOwedToSeller(transaction) : null;
  const providerTotal =
    owedToSeller && payoutTotal
      ? new Money(payoutTotal.amount + owedToSeller.amount, payoutTotal.currency)
      : payoutTotal;

  const totalPrice = isProvider ? providerTotal : transaction.attributes.payinTotal;
  const formattedTotalPrice = formatMoney(intl, totalPrice);

  return (
    <>
      <hr className={css.totalDivider} />
      <div className={css.lineItemTotal}>
        <div className={css.totalLabel}>{totalLabel}</div>
        <div className={css.totalPrice} translate="no">
          {formattedTotalPrice}
        </div>
      </div>
    </>
  );
};

export default LineItemTotalPrice;
