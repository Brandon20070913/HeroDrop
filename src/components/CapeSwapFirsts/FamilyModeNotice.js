import React, { useState } from 'react';

import { FormattedMessage } from '../../util/reactIntl';
import { useFirst } from '../../util/capeswapFirsts';
import { MATURE_ATTRIBUTE, isHiddenByFamilyMode } from '../../util/capeswapFamilyMode';

import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap Family Mode (10) on a mature listing's page.
 *
 * The page is drawn with both the listing and this notice. While the visitor has Family Mode on
 * (the class on <html>), src/styles/capeswapFamilyMode.css shows only the notice; otherwise
 * only the listing. This works before the page runs, so nothing flashes. "Show it anyway"
 * shows this one listing.
 *
 * The seller always sees their own listing.
 *
 * @param {Object} listing
 * @param {boolean} isOwnListing
 * @returns {{ gated: boolean, showAnyway: Function, contentAttributes: Object }}
 */
export const useFamilyModeGate = (listing, isOwnListing) => {
  const featureOn = useFirst('familyMode');
  const listingId = listing?.id?.uuid || null;
  const [shownId, setShownId] = useState(null);
  const gated =
    featureOn &&
    !isOwnListing &&
    !!listingId &&
    shownId !== listingId &&
    isHiddenByFamilyMode(listing);
  return {
    gated,
    showAnyway: () => setShownId(listingId),
    contentAttributes: gated ? { [MATURE_ATTRIBUTE]: 'true' } : {},
  };
};

/**
 * "Hidden by Family Mode", with a "Show it anyway" button.
 *
 * @component
 * @param {Object} props
 * @param {Function} props.onShowAnyway
 * @returns {JSX.Element}
 */
const FamilyModeNotice = ({ onShowAnyway }) => (
  <section
    className={css.familyNotice}
    data-capeswap-family-notice="true"
    aria-labelledby="capeswapFamilyNoticeTitle"
  >
    <h2 id="capeswapFamilyNoticeTitle" className={css.familyNoticeTitle}>
      <FormattedMessage id="HeroDrop.firsts.family.hiddenTitle" />
    </h2>
    <p className={css.familyNoticeText}>
      <FormattedMessage id="HeroDrop.firsts.family.hiddenText" />
    </p>
    <button type="button" className={css.familyNoticeButton} onClick={onShowAnyway}>
      <FormattedMessage id="HeroDrop.firsts.family.showAnyway" />
    </button>
  </section>
);

export default FamilyModeNotice;
