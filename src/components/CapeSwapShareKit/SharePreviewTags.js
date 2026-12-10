import React from 'react';
import { Helmet } from 'react-helmet-async';

import { useIntl } from '../../util/reactIntl';
import { convertMoneyToNumber } from '../../util/currency';

// The price as a plain number ("250.00"), or null when it can't be read
const plainAmount = price => {
  try {
    return convertMoneyToNumber(price).toFixed(2);
  } catch (e) {
    return null;
  }
};

/**
 * CapeSwap Share kit (22 features, 18): extra tags for link previews of a listing, on top of
 * the photo, title and description the page already sends.
 *
 * - product:price:amount / product:price:currency / product:availability: the price and
 *   stock, for apps that show products (Facebook, Pinterest).
 * - twitter:label1 / twitter:data1: "Price: $250", which Slack and others show as a small
 *   table under the description.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.price a Money (amount in cents, currency)
 * @param {string?} props.formattedPrice the price as the page shows it
 * @param {boolean?} props.inStock true, false, or undefined when it isn't known
 * @returns {JSX.Element|null}
 */
const SharePreviewTags = props => {
  const { price, formattedPrice, inStock } = props;
  const intl = useIntl();
  const amount = price && formattedPrice ? plainAmount(price) : null;
  if (!amount || !price.currency) {
    return null;
  }
  return (
    <Helmet>
      <meta property="product:price:amount" content={amount} />
      <meta property="product:price:currency" content={price.currency} />
      {typeof inStock === 'boolean' ? (
        <meta property="product:availability" content={inStock ? 'in stock' : 'out of stock'} />
      ) : null}
      <meta
        name="twitter:label1"
        content={intl.formatMessage({ id: 'HeroDrop.shareKit.preview.priceLabel' })}
      />
      <meta name="twitter:data1" content={formattedPrice} />
    </Helmet>
  );
};

export default SharePreviewTags;
