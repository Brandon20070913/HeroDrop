import React from 'react';
import { FormattedMessage, intlShape } from '../../util/reactIntl';
import { formatMoney } from '../../util/currency';
import { LINE_ITEM_CAPESWAP_LABELS, propTypes } from '../../util/types';

import css from './OrderBreakdown.module.css';

/**
 * CapeSwap labels, seller pays: the seller's "CapeSwap labels from earlier orders -$9.69" line.
 *
 * Only the seller's side of an order carries the line: it is what they owed for CapeSwap
 * labels, taken out of what this order pays them. The amount is the order's own line, as the
 * server wrote it. An order that has the line always shows it, so the seller's total adds up.
 *
 * @component
 * @param {Object} props
 * @param {Array<propTypes.lineItem>} props.lineItems - The line items to render
 * @param {boolean} props.isProvider
 * @param {intlShape} props.intl - The intl object
 * @returns {JSX.Element|null}
 */
const LineItemCapeSwapLabelsMaybe = props => {
  const { lineItems, isProvider, intl } = props;

  const labelsLineItem = isProvider
    ? lineItems.find(item => item.code === LINE_ITEM_CAPESWAP_LABELS && !item.reversal)
    : null;

  return labelsLineItem ? (
    <div className={css.lineItem}>
      <span className={css.itemLabel}>
        <FormattedMessage id="HeroDrop.labels.breakdownLine" />
      </span>
      <span className={css.itemValue} translate="no">
        {formatMoney(intl, labelsLineItem.lineTotal)}
      </span>
    </div>
  ) : null;
};

export default LineItemCapeSwapLabelsMaybe;
