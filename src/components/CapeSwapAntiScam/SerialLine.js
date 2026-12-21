import React from 'react';
import { useSelector } from 'react-redux';

import { FormattedMessage } from '../../util/reactIntl';
import { antiScamOf } from '../../ducks/capeswapSealed.duck';
import { useFirst } from '../../util/capeswapFirsts';
import { editionText, lockedNumbersOf } from '../../util/capeswapAntiScamCore';

import firstsCss from '../CapeSwapFirsts/CapeSwapFirsts.module.css';

/**
 * CapeSwap anti-scam layer 2 on the listing page: "Serial / barcode: 4K7-22019". The
 * certificate number shows in the condition card and the edition in the Edition Number Guard
 * line; while that guard is off, the edition shows here. These numbers are saved on the order at
 * checkout, so a return can be compared with them.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing
 * @returns {JSX.Element|null}
 */
const SerialLine = props => {
  const { listing } = props;
  const { lockedNumbers: on } = useSelector(antiScamOf);
  const editionGuardOn = useFirst('editionGuard');
  if (!on || !listing) {
    return null;
  }
  const numbers = lockedNumbersOf(listing.attributes?.publicData);
  if (!numbers) {
    return null;
  }
  const edition =
    !editionGuardOn && Number.isFinite(numbers.editionNumber)
      ? editionText(numbers.editionNumber, numbers.editionSize)
      : null;
  if (!numbers.serialOrBarcode && !edition) {
    return null;
  }
  return (
    <>
      {edition ? (
        <p className={firstsCss.edition}>
          <FormattedMessage id="CapeSwapAntiScam.serial.editionLine" values={{ edition }} />
        </p>
      ) : null}
      {numbers.serialOrBarcode ? (
        <p className={firstsCss.edition}>
          <FormattedMessage
            id="CapeSwapAntiScam.serial.line"
            values={{ serial: numbers.serialOrBarcode }}
          />
        </p>
      ) : null}
    </>
  );
};

export default SerialLine;
