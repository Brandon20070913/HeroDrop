import React from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useFeature22 } from '../../util/capeswapFeatures22';
import { bundleOf } from '../../util/capeswapDeals';

import css from './CapeSwapDeals.module.css';

/**
 * CapeSwap Bundle and save (22 features, 7): one line on a listing page when its seller
 * offers bundles. The seller's settings are read from their public profile.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.author the listing's seller
 * @returns {JSX.Element|null}
 */
const BundleNote = ({ author }) => {
  const intl = useIntl();
  const isOn = useFeature22('bundles');
  const bundle = isOn ? bundleOf(author) : null;
  if (!bundle) {
    return null;
  }
  const fee = intl.formatNumber(bundle.extraShippingCents / 100, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: bundle.extraShippingCents % 100 === 0 ? 0 : 2,
  });
  const id =
    bundle.percent > 0
      ? bundle.extraShippingCents > 0
        ? 'HeroDrop.bundle.note.percentAndFee'
        : 'HeroDrop.bundle.note.percentFreeExtra'
      : bundle.extraShippingCents > 0
      ? 'HeroDrop.bundle.note.feeOnly'
      : 'HeroDrop.bundle.note.freeExtraOnly';
  return (
    <p className={css.bundleNote}>
      <strong>
        <FormattedMessage id="HeroDrop.bundle.note.title" />
      </strong>{' '}
      <FormattedMessage id={id} values={{ percent: bundle.percent, fee }} />
    </p>
  );
};

export default BundleNote;
