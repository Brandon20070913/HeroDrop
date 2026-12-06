import React, { useEffect, useState } from 'react';
import classNames from 'classnames';

import { FormattedMessage } from '../../util/reactIntl';
import { transactionLineItems } from '../../util/api';
import { types as sdkTypes } from '../../util/sdkLoader';
import { formatSellerName, getPlaceholderTintIndex } from '../../util/heroDropListing';

import { AspectRatioWrapper, ResponsiveImage } from '../../components';
import EstimatedCustomerBreakdownMaybe from '../../components/OrderPanel/EstimatedCustomerBreakdownMaybe';

import { getProcessNameOf } from './CheckoutDetailsPage.helpers';
import css from './CheckoutDetailsPage.module.css';

const { UUID } = sdkTypes;

/**
 * HeroDrop: the order summary beside the "Your details" form (under it on a phone), so the
 * visitor sees they are already in checkout: the item's photo, its name, the seller, and the
 * price estimate the item page shows.
 *
 * The estimate comes from the same price calculation the item page uses. The final price is
 * shown on the payment step.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing the item, as the item page handed it to checkout
 * @param {Object?} props.orderData what the visitor chose: { quantity, deliveryMethod }
 * @param {Object} props.config the marketplace configuration
 * @returns {JSX.Element}
 */
const CheckoutSummaryCard = props => {
  const { listing, orderData, config } = props;
  const [estimate, setEstimate] = useState({ inProgress: true, lineItems: null, error: false });

  const listingUuid = listing?.id?.uuid;
  const quantity = Number.parseInt(orderData?.quantity, 10) || 1;
  const deliveryMethod = orderData?.deliveryMethod;

  useEffect(() => {
    let isCurrent = true;
    if (!listingUuid) {
      return undefined;
    }
    const deliveryMethodMaybe = deliveryMethod ? { deliveryMethod } : {};
    transactionLineItems({
      orderData: { stockReservationQuantity: quantity, ...deliveryMethodMaybe },
      listingId: new UUID(listingUuid),
      isOwnListing: false,
    })
      .then(response => {
        if (isCurrent) {
          setEstimate({ inProgress: false, lineItems: response.data, error: false });
        }
      })
      .catch(() => {
        if (isCurrent) {
          setEstimate({ inProgress: false, lineItems: null, error: true });
        }
      });
    return () => {
      isCurrent = false;
    };
  }, [listingUuid, quantity, deliveryMethod]);

  const title = listing?.attributes?.title || '';
  const sellerName = formatSellerName(listing?.author?.attributes?.profile?.displayName);
  const price = listing?.attributes?.price;
  const processName = getProcessNameOf(listing);

  const {
    aspectWidth = 1,
    aspectHeight = 1,
    variantPrefix = 'listing-card',
  } = config.layout.listingImage;
  const firstImage = listing?.images?.[0] || null;
  const variants = firstImage
    ? Object.keys(firstImage.attributes?.variants || {}).filter(k => k.startsWith(variantPrefix))
    : [];
  const tintClasses = [css.tintBlue, css.tintRed, css.tintYellow, css.tintPurple];
  const tintClass = listingUuid ? tintClasses[getPlaceholderTintIndex(listingUuid)] : null;

  return (
    <aside className={css.summary} aria-labelledby="checkout-summary-heading">
      <AspectRatioWrapper
        className={classNames(css.summaryPhoto, tintClass)}
        width={aspectWidth}
        height={aspectHeight}
      >
        {firstImage && variants.length > 0 ? (
          <ResponsiveImage
            rootClassName={css.summaryImage}
            alt={title}
            image={firstImage}
            variants={variants}
            sizes="(max-width: 1023px) 100vw, 409px"
          />
        ) : null}
      </AspectRatioWrapper>
      <div className={css.summaryBody}>
        <h2 id="checkout-summary-heading" className={css.summaryLabel}>
          <FormattedMessage id="HeroDrop.checkoutDetails.summary.heading" />
        </h2>
        <p className={css.summaryTitle}>{title}</p>
        {sellerName ? (
          <p className={css.summarySeller}>
            <FormattedMessage
              id="HeroDrop.checkoutDetails.summary.seller"
              values={{ seller: sellerName }}
            />
          </p>
        ) : null}
        {quantity > 1 ? (
          <p className={css.summarySeller}>
            <FormattedMessage
              id="HeroDrop.checkoutDetails.summary.quantity"
              values={{ quantity }}
            />
          </p>
        ) : null}

        <hr className={css.summaryDivider} />

        {estimate.inProgress ? (
          <p className={css.summaryNote} role="status">
            <FormattedMessage id="HeroDrop.checkoutDetails.summary.loading" />
          </p>
        ) : null}
        {estimate.error ? (
          <p className={css.summaryNote}>
            <FormattedMessage id="HeroDrop.checkoutDetails.summary.error" />
          </p>
        ) : null}
        {estimate.lineItems && price && processName ? (
          <div className={css.summaryBreakdown} data-testid="summary-breakdown">
            <EstimatedCustomerBreakdownMaybe
              lineItems={estimate.lineItems}
              currency={price.currency}
              marketplaceName={config.marketplaceName}
              processName={processName}
            />
          </div>
        ) : null}
        <p className={css.summaryNote}>
          <FormattedMessage id="HeroDrop.checkoutDetails.summary.finalPrice" />
        </p>
      </div>
    </aside>
  );
};

export default CheckoutSummaryCard;
