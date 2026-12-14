import React from 'react';
import { FormattedMessage, intlShape } from '../../util/reactIntl';
import { formatMoney } from '../../util/currency';
import { LINE_ITEM_PROTECTOR, propTypes } from '../../util/types';
import configFirsts from '../../config/configFirsts';

import css from './OrderBreakdown.module.css';

/**
 * CapeSwap Add a Protector (13): "Pop protector $4.00" in the buyer's and the seller's
 * breakdown. It shows whenever the order has the line, even after the feature is switched off,
 * because it is part of what was paid.
 *
 * @component
 * @param {Object} props
 * @param {Array<propTypes.lineItem>} props.lineItems - The line items to render
 * @param {string?} props.protectorType - e.g. "pop-protector"; without it, "Protector"
 * @param {intlShape} props.intl - The intl object
 * @returns {JSX.Element|null}
 */
const LineItemProtectorMaybe = props => {
  const { lineItems, protectorType, intl } = props;
  const line = lineItems.find(item => item.code === LINE_ITEM_PROTECTOR && !item.reversal);
  if (!line) {
    return null;
  }
  const typeId = configFirsts.protectorTypes.includes(protectorType) ? protectorType : 'other';
  const quantity = Number(line.quantity) || 1;
  return (
    <div className={css.lineItem}>
      <span className={css.itemLabel}>
        <FormattedMessage
          id="HeroDrop.firsts.protector.breakdownLine"
          values={{
            type: intl.formatMessage({ id: `HeroDrop.firsts.protector.type.${typeId}` }),
            quantity,
          }}
        />
      </span>
      <span className={css.itemValue} translate="no">
        {formatMoney(intl, line.lineTotal)}
      </span>
    </div>
  );
};

export default LineItemProtectorMaybe;
