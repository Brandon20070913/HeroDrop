/**
 * This component will show the booking info and calculated total price.
 * I.e. dates and other details related to payment decision in receipt format.
 */
import React from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import {
  DATE_TYPE_DATE,
  DATE_TYPE_DATETIME,
  DATE_TYPE_TIME,
  LINE_ITEM_CUSTOMER_COMMISSION,
  LINE_ITEM_FIXED,
  LINE_ITEM_HERODROP_OWES_SELLER,
  LINE_ITEM_HOUR,
  LISTING_UNIT_TYPES,
  propTypes,
} from '../../util/types';

import LineItemBookingPeriod from './LineItemBookingPeriod';
import LineItemBasePriceMaybe from './LineItemBasePriceMaybe';
import LineItemSubTotalMaybe from './LineItemSubTotalMaybe';
import LineItemShippingFeeMaybe from './LineItemShippingFeeMaybe';
import LineItemPickupFeeMaybe from './LineItemPickupFeeMaybe';
import LineItemCustomerCommissionMaybe from './LineItemCustomerCommissionMaybe';
import LineItemCustomerCommissionRefundMaybe from './LineItemCustomerCommissionRefundMaybe';
import LineItemProviderCommissionMaybe from './LineItemProviderCommissionMaybe';
import LineItemProviderCommissionRefundMaybe from './LineItemProviderCommissionRefundMaybe';
import LineItemRefundMaybe from './LineItemRefundMaybe';
import LineItemTotalPrice from './LineItemTotalPrice';
import LineItemUnknownItemsMaybe from './LineItemUnknownItemsMaybe';
import LineItemGrandOpeningDiscountMaybe from './LineItemGrandOpeningDiscountMaybe';
import LineItemHeroDropOwedMaybe from './LineItemHeroDropOwedMaybe';
import LineItemGoldSavingsMaybe from './LineItemGoldSavingsMaybe';
import {
  LineItemBundleItemsMaybe,
  LineItemCreatorCodeMaybe,
  LineItemSellerOfferMaybe,
} from './LineItemCapeSwapDeals';
import LineItemProtectorMaybe from './LineItemProtectorMaybe';
import LineItemCapeSwapRewardsMaybe from './LineItemCapeSwapRewardsMaybe';
import LineItemCapeSwapLabelsMaybe from './LineItemCapeSwapLabelsMaybe';
import { formatMoney } from '../../util/currency';
import { useDisplayCurrency } from '../../context/displayCurrencyContext';
import { getBaseCurrency } from '../../util/displayCurrency';
import { resolveLatestProcessName, getProcess } from '../../transactions/transaction';

import css from './OrderBreakdown.module.css';

export const OrderBreakdownComponent = props => {
  const {
    rootClassName,
    className,
    userRole,
    transaction,
    booking,
    timeZone,
    currency,
    marketplaceName,
    intl,
    buyerRewards,
    protectorType: protectorTypeFromPage,
    atCheckout = false,
  } = props;

  const isCustomer = userRole === 'customer';
  const isProvider = userRole === 'provider';
  // HeroDrop display currency: a buyer who picked another currency sees estimates elsewhere on
  // the site. Every amount in this box is the real one, so a short note says which currency
  // they are charged in. Nothing in the box itself changes.
  const { isOn: displayCurrencyOn, selected: displayCurrency } = useDisplayCurrency();
  const showChargedInUsdNote =
    isCustomer && displayCurrencyOn && displayCurrency !== getBaseCurrency();
  const allLineItems = transaction.attributes.lineItems || [];
  // CapeSwap deals: the notes the server saved with the order (a code's name, a bundle's items)
  const dealNotes = transaction.attributes.protectedData;
  // We'll show only line-items that are specific for the current userRole (customer vs provider)
  //
  // HeroDrop grand opening offer: the seller-only "HeroDrop owes seller" line is left out of
  // this list. It is not a price of the order. It is the part of the seller's money that
  // HeroDrop sends separately, and it has its own lines under the total
  // (LineItemHeroDropOwedMaybe). Left in here, it would wrongly lower the seller's subtotal.
  const lineItems = allLineItems.filter(
    lineItem =>
      lineItem.includeFor.includes(userRole) && lineItem.code !== LINE_ITEM_HERODROP_OWES_SELLER
  );
  const unitLineItem = lineItems.find(
    item => LISTING_UNIT_TYPES.includes(item.code) && !item.reversal
  );
  // Line-item code that matches with base unit: day, night, hour, fixed, item
  const lineItemUnitType = unitLineItem?.code;
  const dateType = [LINE_ITEM_HOUR, LINE_ITEM_FIXED].includes(lineItemUnitType)
    ? DATE_TYPE_DATETIME
    : DATE_TYPE_DATE;

  // CapeSwap money: buyers pay no CapeSwap fee, so the buyer's breakdown ends with "Price includes
  // all CapeSwap fees." An order placed before that may still carry a buyer fee line: then the
  // sentence would not be true, and it is left out.
  const hasBuyerFeeLine = lineItems.some(
    item => item.code === LINE_ITEM_CUSTOMER_COMMISSION && !item.reversal
  );
  const showFeesIncludedNote = isCustomer && !hasBuyerFeeLine;
  // CapeSwap Premium: "You'll earn $2.10 back." The page that shows the breakdown works out the
  // amount (only for a Premium member, while Rewards is switched on: new 12, 12).
  const showRewards = isCustomer && buyerRewards?.amount > 0;

  // CapeSwap Add a Protector (13): the protector's type, saved on the order by the server, or
  // the listing's when the order isn't made yet
  const protectorType =
    transaction.attributes.protectedData?.protectorType ||
    transaction.listing?.attributes?.publicData?.protectorType ||
    protectorTypeFromPage;

  // User friction X5: an order whose payment lapsed before it was paid. Its lines are reversed,
  // but nothing was ever taken, so the reversal is "Not charged", not "Refund".
  const processName = resolveLatestProcessName(transaction.attributes.processName);
  const paymentExpired = processName
    ? !!getProcess(processName)?.hasPaymentExpired?.(transaction)
    : false;

  const classes = classNames(rootClassName || css.root, className);

  /**
   * OrderBreakdown contains different line items:
   *
   * LineItemBookingPeriod: prints booking start and booking end types. Prop dateType
   * determines if the date and time or only the date is shown
   *
   * LineItemShippingFeeMaybe: prints the shipping fee (combining additional fee of
   * additional items into it).
   *
   * LineItemShippingFeeRefundMaybe: prints the amount of refunded shipping fee
   *
   * LineItemBasePriceMaybe: prints the base price calculation for the listing, e.g.
   * "$150.00 * 2 nights $300"
   *
   * LineItemUnknownItemsMaybe: prints the line items that are unknown. In ideal case there
   * should not be unknown line items. If you are using custom pricing, you should create
   * new custom line items if you need them.
   *
   * LineItemSubTotalMaybe: prints subtotal of line items before possible
   * commission or refunds
   *
   * LineItemRefundMaybe: prints the amount of refund
   *
   * LineItemCustomerCommissionMaybe: prints the amount of customer commission
   * The default transaction process used by this template doesn't include the customer commission.
   *
   * LineItemCustomerCommissionRefundMaybe: prints the amount of refunded customer commission
   *
   * LineItemProviderCommissionMaybe: prints the amount of provider commission
   *
   * LineItemProviderCommissionRefundMaybe: prints the amount of refunded provider commission
   *
   * LineItemTotalPrice: prints total price of the transaction
   *
   */

  return (
    <div className={classes}>
      <LineItemBookingPeriod
        booking={booking}
        code={lineItemUnitType}
        dateType={dateType}
        timeZone={timeZone}
      />

      <LineItemBasePriceMaybe lineItems={lineItems} code={lineItemUnitType} intl={intl} />
      {/* CapeSwap deals (22 features, Batch 3): a bundle's other items, then the seller's own
          offer, so the fee under it is on what the buyer really pays for the items */}
      <LineItemBundleItemsMaybe lineItems={lineItems} protectedData={dealNotes} intl={intl} />
      <LineItemSellerOfferMaybe lineItems={lineItems} protectedData={dealNotes} intl={intl} />
      {/* CapeSwap money: the seller sees their fee right under the item price, then shipping */}
      <LineItemProviderCommissionMaybe
        lineItems={lineItems}
        isProvider={isProvider}
        marketplaceName={marketplaceName}
        intl={intl}
      />
      <LineItemShippingFeeMaybe lineItems={lineItems} intl={intl} />
      <LineItemPickupFeeMaybe lineItems={lineItems} intl={intl} />
      <LineItemProtectorMaybe lineItems={lineItems} protectorType={protectorType} intl={intl} />
      <LineItemGrandOpeningDiscountMaybe lineItems={lineItems} intl={intl} />
      <LineItemGoldSavingsMaybe lineItems={lineItems} intl={intl} />
      <LineItemCreatorCodeMaybe lineItems={lineItems} protectedData={dealNotes} intl={intl} />
      {/* CapeSwap Rewards (new 12, 12): after every other discount, as the server works it out */}
      <LineItemCapeSwapRewardsMaybe lineItems={lineItems} intl={intl} />
      <LineItemCapeSwapLabelsMaybe lineItems={lineItems} isProvider={isProvider} intl={intl} />
      <LineItemUnknownItemsMaybe lineItems={lineItems} isProvider={isProvider} intl={intl} />

      <LineItemSubTotalMaybe
        lineItems={lineItems}
        code={lineItemUnitType}
        userRole={userRole}
        intl={intl}
        marketplaceCurrency={currency}
      />
      <LineItemRefundMaybe
        lineItems={lineItems}
        intl={intl}
        marketplaceCurrency={currency}
        notCharged={paymentExpired}
      />

      <LineItemCustomerCommissionMaybe
        lineItems={lineItems}
        isCustomer={isCustomer}
        marketplaceName={marketplaceName}
        intl={intl}
      />
      <LineItemCustomerCommissionRefundMaybe
        lineItems={lineItems}
        isCustomer={isCustomer}
        marketplaceName={marketplaceName}
        intl={intl}
      />
      <LineItemProviderCommissionRefundMaybe
        lineItems={lineItems}
        isProvider={isProvider}
        marketplaceName={marketplaceName}
        intl={intl}
      />

      <LineItemTotalPrice transaction={transaction} isProvider={isProvider} intl={intl} />
      <LineItemHeroDropOwedMaybe transaction={transaction} isProvider={isProvider} intl={intl} />

      {showFeesIncludedNote ? (
        <span className={css.feeInfo}>
          <FormattedMessage
            id="HeroDrop.money.breakdown.feesIncluded"
            values={{ marketplaceName }}
          />
        </span>
      ) : null}

      {showRewards ? (
        <p className={css.heroDropRewards}>
          <FormattedMessage
            id="HeroDrop.money.breakdown.rewards"
            values={{ amount: formatMoney(intl, buyerRewards) }}
          />
        </p>
      ) : null}

      {showChargedInUsdNote ? (
        <p className={css.heroDropUsdNote}>
          {/* At checkout, before paying (fix #13) */}
          <FormattedMessage
            id={atCheckout ? 'HeroDrop.currency.checkoutNote' : 'HeroDrop.currency.chargedInUsd'}
          />
        </p>
      ) : null}
    </div>
  );
};

/**
 * Order breakdown aka receipt
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to component's own css.root
 * @param {string?} props.rootClassName overwrite components own css.root
 * @param {string} props.marketplaceName
 * @param {string} props.timeZone IANA time zone name
 * @param {string} props.currency E.g. 'USD'
 * @param {'customer' | 'provider'} props.userRole
 * @param {propTypes.transaction} props.transaction
 * @param {propTypes.booking?} props.booking
 * @param {DATE_TYPE_DATE | DATE_TYPE_TIME | DATE_TYPE_DATETIME} props.dateType
 * @param {Object?} props.buyerRewards CapeSwap Premium: the rewards (Money) the buyer earns on
 *   this order, from getBuyerRewards() in util/capeswapMoney.js. Shown to the buyer only.
 * @param {string?} props.protectorType CapeSwap Add a Protector (13): the listing's protector
 *   type, for a price preview (an order made already carries its own).
 * @returns {JSX.Element} the order breakdown component
 */
const OrderBreakdown = props => {
  const intl = useIntl();
  return <OrderBreakdownComponent intl={intl} {...props} />;
};

export default OrderBreakdown;
