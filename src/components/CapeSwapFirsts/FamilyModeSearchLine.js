import React from 'react';

import { FormattedMessage } from '../../util/reactIntl';
import { useFirst } from '../../util/capeswapFirsts';

import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap Family Mode (10) on the search page: "Family Mode is on. Mature items are hidden."
 *
 * It is drawn whenever the feature is on, and src/styles/capeswapFamilyMode.css shows it only
 * while the visitor has Family Mode on (the class on <html>), so it is right from the first
 * moment.
 *
 * @component
 * @returns {JSX.Element|null}
 */
const FamilyModeSearchLine = () => {
  const featureOn = useFirst('familyMode');
  if (!featureOn) {
    return null;
  }
  return (
    <p className={css.familySearchLine} data-capeswap-family-notice="true" role="status">
      <FormattedMessage id="HeroDrop.firsts.family.searchLine" />
    </p>
  );
};

export default FamilyModeSearchLine;
