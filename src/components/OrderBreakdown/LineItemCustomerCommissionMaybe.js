import React from 'react';
import { FormattedMessage, intlShape } from '../../util/reactIntl';
import { formatMoney } from '../../util/currency';
import { types as sdkTypes } from '../../util/sdkLoader';
import { LINE_ITEM_CUSTOMER_COMMISSION, propTypes } from '../../util/types';
import { POLICY_FEES } from '../../util/heroDropPolicy';
import { getGoldPercents, isGoldFeeLine } from '../../util/heroDropGold';

import PolicyPageLink from '../PolicyPageLink/PolicyPageLink';

import css from './OrderBreakdown.module.css';

const { Money } = sdkTypes;

// Validate the assumption that the commission exists and the amount
// is zero or positive.
const isValidCommission = commissionLineItem => {
  return (
    commissionLineItem &&
    commissionLineItem.lineTotal instanceof Money &&
    commissionLineItem.lineTotal.amount >= 0
  );
};

/**
 * HeroDrop: "What is this fee?" beside the buyer's fee. It opens the Fees page in a new tab,
 * so a buyer in the middle of checkout does not lose what they typed. It is a link and
 * nothing else: the amounts on this line are not touched.
 *
 * It shows only while the policy links are switched on (config/configHeroDropPolicy.js).
 */
const FeeHelpLink = ({ intl }) => (
  <PolicyPageLink
    page={POLICY_FEES}
    className={css.heroDropFeeLink}
    newTab
    ariaLabel={intl.formatMessage({ id: 'HeroDrop.fees.whatIsThisFeeLabel' })}
  >
    <FormattedMessage id="HeroDrop.fees.whatIsThisFee" />
  </PolicyPageLink>
);

/**
 * A component that renders the customer commission as a line item.
 *
 * @component
 * @param {Object} props
 * @param {Array<propTypes.lineItem>} props.lineItems - The line items to render
 * @param {boolean} props.isCustomer - Whether the customer is the one paying the commission
 * @param {string} props.marketplaceName - The name of the marketplace
 * @param {intlShape} props.intl - The intl object
 * @returns {JSX.Element}
 */
const LineItemCustomerCommissionMaybe = props => {
  const { lineItems, isCustomer, marketplaceName, intl } = props;

  const customerCommissionLineItem = lineItems.find(
    item => item.code === LINE_ITEM_CUSTOMER_COMMISSION && !item.reversal
  );

  // If commission is passed it will be shown as a fee already added to the total price
  let commissionItem = null;

  if (isCustomer && customerCommissionLineItem) {
    if (!isValidCommission(customerCommissionLineItem)) {
      console.error('invalid commission line item:', customerCommissionLineItem);
      throw new Error('Commission should be present and the value should be zero or positive');
    }

    const commission = customerCommissionLineItem.lineTotal;
    const formattedCommission = commission ? formatMoney(intl, commission) : null;

    // HeroDrop Gold: an order whose fee the server worked out at the Gold percent names it,
    // "HeroDrop fee (Gold 2%)". This only picks the words. The amount beside it is the
    // order's own line, as the server wrote it. While Gold is switched off
    // (config/configHeroDropGold.js) the line always keeps its normal name.
    const isGoldFee = isGoldFeeLine(customerCommissionLineItem);

    commissionItem = (
      <div className={css.lineItem}>
        <span className={css.itemLabel}>
          {isGoldFee ? (
            <FormattedMessage
              id="HeroDrop.gold.feeLine"
              values={{ marketplaceName, percent: getGoldPercents().gold }}
            />
          ) : (
            <FormattedMessage
              id="OrderBreakdown.commission"
              values={{ marketplaceName, role: 'customer' }}
            />
          )}
          <FeeHelpLink intl={intl} />
        </span>
        <span className={css.itemValue}>{formattedCommission}</span>
      </div>
    );
  }

  return commissionItem;
};

export default LineItemCustomerCommissionMaybe;
