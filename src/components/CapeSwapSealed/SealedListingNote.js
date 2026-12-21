import React from 'react';
import { useSelector } from 'react-redux';

import { FormattedMessage } from '../../util/reactIntl';
import { sealedSettingsOf } from '../../ducks/capeswapSealed.duck';
import { isFactorySealed, trustedOnlyApplies } from '../../util/capeswapSealedCore';
import { isAntiSwapValue } from '../../util/capeswapAntiSwapCore';
import settings from '../../config/configSealedProtection';

import css from './CapeSwapSealed.module.css';

/**
 * CapeSwap sealed item protection, Fix 6: "Claims need proof. Sealed items need an unboxing
 * video. Swapped returns are denied." Shown wherever the Guarantee is, while the protection is
 * on.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className
 * @returns {JSX.Element|null}
 */
export const GuaranteeProofLine = props => {
  const sealedSettings = useSelector(sealedSettingsOf);
  if (!sealedSettings.on) {
    return null;
  }
  // Anti-swap round 2: orders of $150 or more need the unboxing video too
  return (
    <p className={props.className || css.proofLine}>
      <FormattedMessage
        id={sealedSettings.antiSwap ? 'CapeSwapAntiSwap.proofLine' : 'CapeSwapSealed.proofLine'}
      />
    </p>
  );
};

/**
 * CapeSwap sealed item protection on the listing page, by the Buy button:
 *   - "Factory sealed: Yes" or "No" (Fix 1)
 *   - on a sealed item, what a buyer must do to be covered (Fix 1)
 *   - "Only sold to trusted buyers" when the seller turned it on, $500 and up (Fix 5)
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing
 * @returns {JSX.Element|null}
 */
const SealedListingNote = props => {
  const { listing } = props;
  const sealedSettings = useSelector(sealedSettingsOf);
  const attributes = listing?.attributes;
  if (!sealedSettings.on || !attributes) {
    return null;
  }
  const sealed = isFactorySealed(attributes.publicData);
  const antiSwap = sealedSettings.antiSwap === true;
  const trustedOnly = trustedOnlyApplies(attributes, { antiSwap });
  // Anti-swap round 2: an open item of $150 or more needs the unboxing video for a claim
  const valueVideo =
    antiSwap &&
    !sealed &&
    attributes.price?.currency === 'USD' &&
    isAntiSwapValue(attributes.price?.amount);
  return (
    <div className={css.proofLine}>
      <p className={css.label}>
        <FormattedMessage id={sealed ? 'CapeSwapSealed.listing.sealedYes' : 'CapeSwapSealed.listing.sealedNo'} />
      </p>
      {sealed ? (
        <p className={css.proofLine}>
          <FormattedMessage id="CapeSwapSealed.notice" />
        </p>
      ) : null}
      {valueVideo ? (
        <p className={css.proofLine}>
          <FormattedMessage id="CapeSwapAntiSwap.listing.valueNotice" />
        </p>
      ) : null}
      {trustedOnly ? (
        <p className={css.proofLine}>
          <FormattedMessage
            id="CapeSwapSealed.trusted.listingNote"
            values={{ count: settings.trusted.minCompletedPurchases }}
          />
        </p>
      ) : null}
    </div>
  );
};

export default SealedListingNote;
