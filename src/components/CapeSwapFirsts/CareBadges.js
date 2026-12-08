import React from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useFirst } from '../../util/capeswapFirsts';
import {
  CARE_KEYS,
  LIGHTS_TESTED,
  firstsDataOf,
  labelledImageOf,
} from '../../util/capeswapFirstsFields';

import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap Care Badges (4): under the title, one row of small outlined icons with words, for
 * what the seller ticked in the "Care" step. Nothing shows for what wasn't ticked. Each badge
 * has a short tip that shows on hover, on keyboard focus and on a tap; screen readers hear it
 * as the badge's description.
 *
 * "Has lights or sound" reads "Lights tested" when the seller added the photo of it lit up.
 */

// Simple outlined icons drawn for CapeSwap (24 by 24, the line in the text color)
const ICON_PATHS = {
  // A cigarette inside a "no" circle
  smokeFree: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M5.6 5.6l12.8 12.8" />
      <path d="M6.5 13h8.5v2.5H6.5zM16.8 13v2.5" />
    </>
  ),
  // A paw inside a "no" circle
  petFree: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M5.6 5.6l12.8 12.8" />
      <path d="M9 15.5c0-1.7 1.3-3 3-3s3 1.3 3 3c0 1-.8 1.5-1.6 1.3-.9-.2-1.9-.2-2.8 0-.8.2-1.6-.3-1.6-1.3z" />
      <circle cx="9" cy="10" r="1" />
      <circle cx="15" cy="10" r="1" />
    </>
  ),
  // A sun with a shade line through it
  sunSafe: (
    <>
      <circle cx="12" cy="12" r="3.5" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" />
      <path d="M4 20L20 4" />
    </>
  ),
  // A display case: glass box on a stand
  displayedInCase: (
    <>
      <rect x="5" y="3" width="14" height="15" rx="1" />
      <path d="M3 21h18M8 18v3M16 18v3M5 7h14" />
    </>
  ),
  // A light bulb
  lightsUp: (
    <>
      <path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.1V17h5v-1.1c0-.8.4-1.6 1.1-2.1A6 6 0 0 0 12 3z" />
      <path d="M9.5 20h5" />
    </>
  ),
};

export const CareIcon = ({ kind }) => (
  <svg
    className={css.careIcon}
    viewBox="0 0 24 24"
    width="18"
    height="18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    {ICON_PATHS[kind]}
  </svg>
);

/**
 * @component
 * @param {Object} props
 * @param {Object} props.listing the listing, with its images
 * @returns {JSX.Element|null}
 */
const CareBadges = props => {
  const { listing } = props;
  const intl = useIntl();
  const isOn = useFirst('careBadges');
  if (!isOn || !listing) {
    return null;
  }
  const { care } = firstsDataOf(listing.attributes?.publicData);
  const lightsTested = care.lightsUp && !!labelledImageOf(listing, LIGHTS_TESTED);
  const badges = CARE_KEYS.filter(key => care[key]).map(key =>
    key === 'lightsUp' && lightsTested ? { key, words: 'lightsTested' } : { key, words: key }
  );
  if (badges.length === 0) {
    return null;
  }
  const listingId = listing.id?.uuid || 'listing';

  return (
    <ul
      className={css.careRow}
      aria-label={intl.formatMessage({ id: 'HeroDrop.firsts.care.rowLabel' })}
    >
      {badges.map(({ key, words }) => {
        const tipId = `care-tip-${listingId}-${key}`;
        return (
          <li key={key} className={css.careBadge}>
            <span
              className={css.careBadgeInner}
              // Focusable, so the tip opens from the keyboard and with a tap
              tabIndex={0}
              aria-describedby={tipId}
              onKeyDown={e => {
                if (e.key === 'Escape') {
                  e.currentTarget.blur();
                }
              }}
            >
              <CareIcon kind={key} />
              <span>
                <FormattedMessage id={`HeroDrop.firsts.care.label.${words}`} />
              </span>
            </span>
            <span id={tipId} role="tooltip" className={css.careTip}>
              <FormattedMessage id={`HeroDrop.firsts.care.tip.${words}`} />
            </span>
          </li>
        );
      })}
    </ul>
  );
};

export default CareBadges;
