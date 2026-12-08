import React from 'react';

import configFirsts from '../../config/configFirsts';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { types as sdkTypes } from '../../util/sdkLoader';
import { useFirst } from '../../util/capeswapFirsts';
import { firstsDataOf } from '../../util/capeswapFirstsFields';
import { retailCompare } from '../../util/capeswapFirstsCore';
import { useFirstsPrice } from './firstsPrice';

import css from './CapeSwapFirsts.module.css';

const { Money } = sdkTypes;

/**
 * CapeSwap Retail Check (3): under the price, "Released at $235 in 2019. This one is 15% above
 * retail." Below retail it says "15% below retail", and within 2% either way "About the
 * retail price". No "deal" or "overpriced" words, and no inflation math. Hidden when the seller
 * left the retail price empty, or while the feature is off. Both prices follow the currency
 * picker.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.price the listing's price (Money)
 * @param {Object?} props.publicData the listing's public data
 * @returns {JSX.Element|null}
 */
const RetailCheck = props => {
  const { price, publicData } = props;
  const intl = useIntl();
  const priceText = useFirstsPrice(intl);
  const isOn = useFirst('retailCheck');
  const { retailPrice, releaseYear } = firstsDataOf(publicData);
  if (!isOn || !retailPrice || !(price instanceof Money) || price.currency !== 'USD') {
    return null;
  }
  const compare = retailCompare(price.amount, retailPrice, configFirsts.retailAboutPercent);
  if (!compare) {
    return null;
  }
  const retail = priceText(new Money(retailPrice, price.currency));
  return (
    <p className={css.retailCheck}>
      <FormattedMessage
        id={
          releaseYear ? 'HeroDrop.firsts.retail.released' : 'HeroDrop.firsts.retail.releasedNoYear'
        }
        values={{ retail, year: releaseYear }}
      />{' '}
      <FormattedMessage
        id={`HeroDrop.firsts.retail.${compare.kind}`}
        values={{ percent: compare.percent }}
      />
    </p>
  );
};

export default RetailCheck;
