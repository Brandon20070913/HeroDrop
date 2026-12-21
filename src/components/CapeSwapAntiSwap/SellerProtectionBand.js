import React from 'react';
import { useSelector } from 'react-redux';
import classNames from 'classnames';

import { FormattedMessage } from '../../util/reactIntl';
import { antiScamOf, sealedSettingsOf } from '../../ducks/capeswapSealed.duck';
import { useLaunchBasic } from '../../util/capeswapLaunchBasics';
import NamedLink from '../NamedLink/NamedLink';
import PerkIcon from '../PerkIcon/PerkIcon';

import css from './SellerProtectionBand.module.css';

// The short promises, in order (CapeSwapAntiSwap.band.point.*)
export const BAND_POINTS = ['inspect', 'swapped', 'trusted'];

/**
 * CapeSwap anti-swap round 2, gap 5: Seller Protection in a few lines, for the home page (next to
 * the perks) and the /sell page. Shows while ANTI_SWAP_PLUS is on; links to /seller-protection
 * while that page is on.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className
 * @param {string?} props.headingId the heading's id, for aria-labelledby
 * @param {'h2'|'h3'} props.headingAs
 * @param {Array<string>?} props.extraPoints more text keys under CapeSwapAntiSwap.band.point.
 * @returns {JSX.Element|null}
 */
const SellerProtectionBand = props => {
  const { className, headingId = 'seller-protection-band', headingAs: Heading = 'h3' } = props;
  const extraPoints = Array.isArray(props.extraPoints) ? props.extraPoints : [];
  const antiSwap = useSelector(sealedSettingsOf).antiSwap === true;
  // Anti-scam layer 6 (ANTI_SCAM_NO_PARTIAL_PERK): "No partial-refund fishing" as a 4th line
  const noPartial = useSelector(antiScamOf).noPartialPerk === true;
  const pageOn = useLaunchBasic('sellerProtection');
  if (!antiSwap) {
    return null;
  }
  return (
    <section className={classNames(css.root, className)} aria-labelledby={headingId}>
      <span className={css.icon} aria-hidden="true">
        <PerkIcon name="guarantee" size={28} />
      </span>
      <div className={css.body}>
        <Heading id={headingId} className={css.title}>
          <FormattedMessage id="CapeSwapAntiSwap.band.title" />
        </Heading>
        <ul className={css.points} role="list">
          {BAND_POINTS.concat(extraPoints).map(point => (
            <li key={point} className={css.point}>
              <FormattedMessage id={`CapeSwapAntiSwap.band.point.${point}`} />
            </li>
          ))}
          {noPartial ? (
            <li className={css.point}>
              <FormattedMessage id="CapeSwapAntiScam.perk.noPartial" />
            </li>
          ) : null}
        </ul>
        {pageOn ? (
          <NamedLink name="SellerProtectionPage" className={css.link}>
            <FormattedMessage id="CapeSwapAntiSwap.band.link" />
          </NamedLink>
        ) : null}
      </div>
    </section>
  );
};

export default SellerProtectionBand;
