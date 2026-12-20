import React from 'react';
import classNames from 'classnames';

import { FormattedMessage } from '../../../util/reactIntl';
import { createSlug, stringify } from '../../../util/urlHelpers';

import { H1, H2, NamedLink } from '../../../components';

import css from './TransactionPanel.module.css';
import { formatMoney } from '../../../util/currency';
import { orderNumberOf } from '../../../util/capeswapInsurance';
import { isCalendarDay } from '../../../util/capeswapFirstsCore';
import { extraDaysOf } from '../../../util/capeswapShipByCore';
import { shopOf } from '../../../util/capeswapShop';
import configFirsts from '../../../config/configFirsts';

const createListingLink = (listingId, label, listingDeleted, searchParams = {}, className = '') => {
  if (!listingDeleted) {
    const params = { id: listingId, slug: createSlug(label) };
    const to = { search: stringify(searchParams) };
    return (
      <NamedLink className={className} name="ListingPage" params={params} to={to}>
        {label}
      </NamedLink>
    );
  } else {
    return <FormattedMessage id="TransactionPanel.deletedListingOrderTitle" />;
  }
};

// User friction #45: where a shipped order is, as steps under the headline
const ORDER_STEPS = ['paid', 'shipped', 'arrived', 'done'];
const STEP_OF_STATE = {
  purchased: 0,
  delivered: 1,
  // CapeSwap launch basics, Build 5: the carrier's tracking shows it delivered
  'carrier-delivered': 2,
  received: 2,
  completed: 3,
  reviewed: 3,
  'reviewed-by-customer': 3,
  'reviewed-by-provider': 3,
};

/**
 * The step a shipped purchase is at, or null when the steps don't fit (an inquiry, an unpaid,
 * canceled or disputed order, a pickup, another process).
 *
 * @param {string} processName
 * @param {string} processState
 * @param {string} deliveryMethod
 * @returns {number|null} 0 paid, 1 shipped, 2 arrived, 3 done
 */
export const orderStepOf = (processName, processState, deliveryMethod) =>
  processName === 'default-purchase' &&
  deliveryMethod === 'shipping' &&
  STEP_OF_STATE[processState] != null
    ? STEP_OF_STATE[processState]
    : null;

/**
 * User friction Q4 (45): while a paid, shipped order waits to be shipped, the order page says
 * the rule: the seller ships within 3 business days of payment (configFirsts.js
 * shipBusinessDays, the same days as the ship-by date). Not when the buyer asked the seller to
 * ship later, or the seller added a day: the note about that already gives the date.
 *
 * @param {Object} params
 * @param {string} params.processName
 * @param {string} params.processState
 * @param {string} params.deliveryMethod
 * @param {Object?} params.protectedData the order's protectedData (shipAfter)
 * @param {Object?} params.metadata the order's metadata (a day added)
 * @returns {number|null} the business days, or null when the line doesn't show
 */
export const shipWithinDaysOf = params => {
  const { processName, processState, deliveryMethod, protectedData, metadata } = params || {};
  const waitsToShip =
    processName === 'default-purchase' &&
    processState === 'purchased' &&
    deliveryMethod === 'shipping';
  if (!waitsToShip || isCalendarDay(protectedData?.shipAfter) || extraDaysOf(metadata) > 0) {
    return null;
  }
  return configFirsts.shipBusinessDays;
};

/**
 * The seller's own promise from "Set up your shop" (the days the listing shows), when it is
 * shorter than the rule. The buyer then reads both: the seller's promise and CapeSwap's rule.
 * It is the seller's answer as it is now.
 *
 * @param {Object?} provider the seller, as the order page has them
 * @param {number|null} shipWithinDays from shipWithinDaysOf
 * @returns {number|null} 1 or 2, or null when the rule line shows alone
 */
export const shipPromiseDaysOf = (provider, shipWithinDays) => {
  const promised = shopOf(provider)?.shipDays;
  return shipWithinDays && Number.isInteger(promised) && promised >= 1 && promised < shipWithinDays
    ? promised
    : null;
};

// User friction #33: a paid order shows its number (the same short number as on the
// collection report), so buyer, seller and support can name it
const PAID_STATES = [
  'purchased',
  'delivered',
  'carrier-delivered',
  'received',
  'disputed',
  'canceled',
  'completed',
  'reviewed',
  'reviewed-by-customer',
  'reviewed-by-provider',
  // Sealed item protection: the return steps of a claim
  'return-label-due',
  'return-requested',
  'return-shipped',
  'return-delivered',
  'return-review',
];

const OrderSteps = props => {
  const { step, intl } = props;
  return (
    <ol
      className={css.orderSteps}
      aria-label={intl.formatMessage({ id: 'HeroDrop.order.steps.label' })}
    >
      {ORDER_STEPS.map((name, i) => (
        <li
          key={name}
          className={classNames(css.orderStep, {
            [css.orderStepDone]: i <= step,
            [css.orderStepCurrent]: i === step,
          })}
          aria-current={i === step ? 'step' : undefined}
        >
          <span className={css.orderStepDot} aria-hidden="true" />
          <FormattedMessage id={`HeroDrop.order.steps.${name}`} />
        </li>
      ))}
    </ol>
  );
};

// Component to render the main heading for an order or a sale. Optionally also
// renders an info message based on the transaction state.
const PanelHeading = props => {
  const {
    className,
    rootClassName,
    processName,
    processState,
    showExtraInfo,
    showPriceOnMobile,
    price,
    intl,
    deliveryMethod,
    isPendingPayment,
    transactionRole,
    providerName,
    customerName,
    marketplaceName,
    listingId,
    listingTitle,
    listingDeleted,
    isCustomerBanned,
    orderId,
    shipWithinDays,
    shipPromiseDays,
  } = props;
  const orderNumber =
    processName === 'default-purchase' && PAID_STATES.includes(processState)
      ? orderNumberOf(orderId)
      : null;

  const isProvider = transactionRole === 'provider';
  const isCustomer = !isProvider;

  const defaultRootClassName = isCustomer ? css.headingOrder : css.headingSale;
  const titleClasses = classNames(rootClassName || defaultRootClassName, className);
  const listingLink = createListingLink(listingId, listingTitle, listingDeleted);
  const breakline = <br />;
  const orderStep = orderStepOf(processName, processState, deliveryMethod);
  // User friction #45: once the seller marks a shipped order as sent, the headline said
  // "You delivered this order"
  const titleId =
    orderStep === 1 && isProvider
      ? 'HeroDrop.order.provider.shipped.title'
      : `TransactionPage.${processName}.${transactionRole}.${processState}.title`;

  return (
    <>
      <H1 className={titleClasses}>
        <span className={css.mainTitle}>
          <FormattedMessage id={titleId} values={{ customerName, providerName, breakline }} />
        </span>
      </H1>
      {orderStep != null ? <OrderSteps step={orderStep} intl={intl} /> : null}
      {orderNumber ? (
        <p className={css.orderNumber}>
          <FormattedMessage
            id="HeroDrop.order.number"
            values={{ number: <span translate="no">{orderNumber}</span> }}
          />
        </p>
      ) : null}
      <H2 className={css.listingTitleMobile}>
        <FormattedMessage id="TransactionPage.listingTitleMobile" values={{ listingLink }} />

        {showPriceOnMobile && price ? (
          <>
            <br />
            <span className={css.inquiryPrice}>{formatMoney(intl, price)}</span>
          </>
        ) : null}
      </H2>
      {isCustomer && listingDeleted ? (
        <p className={css.transactionInfoMessage}>
          <FormattedMessage id="TransactionPanel.messageDeletedListing" />
        </p>
      ) : null}
      {!listingDeleted && showExtraInfo ? (
        <p className={css.transactionInfoMessage}>
          {isCustomer && shipWithinDays && shipPromiseDays ? (
            // The seller promised fewer days than the rule: the buyer reads both, the same
            // number as on the listing and CapeSwap's rule
            <FormattedMessage
              id="HeroDrop.order.customer.shipPromise"
              values={{ providerName, promise: shipPromiseDays, days: shipWithinDays }}
            />
          ) : isCustomer && shipWithinDays ? (
            // User friction Q4: the buyer is told the seller ships within 3 business days
            <FormattedMessage
              id="HeroDrop.order.customer.shipWithin"
              values={{ providerName, days: shipWithinDays }}
            />
          ) : (
            <FormattedMessage
              id={`TransactionPage.${processName}.${transactionRole}.${processState}.extraInfo`}
              values={{ customerName, providerName, marketplaceName, deliveryMethod, breakline }}
            />
          )}
        </p>
      ) : null}
      {!listingDeleted && isProvider && shipWithinDays ? (
        <p className={css.transactionInfoMessage}>
          <FormattedMessage
            id="HeroDrop.order.provider.shipWithin"
            values={{ days: shipWithinDays }}
          />
        </p>
      ) : null}
      {isProvider && isPendingPayment ? (
        <p className={css.transactionInfoMessage}>
          <FormattedMessage
            id="TransactionPanel.salePaymentPendingInfo"
            values={{ customerName }}
          />
        </p>
      ) : null}
      {isProvider && isCustomerBanned ? (
        <p className={css.transactionInfoMessage}>
          <FormattedMessage id="TransactionPanel.customerBannedStatus" />
        </p>
      ) : null}
    </>
  );
};

export default PanelHeading;
