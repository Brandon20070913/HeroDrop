import React from 'react';
import classNames from 'classnames';

import css from './PerkIcon.module.css';

/**
 * CapeSwap: the line icons of the perks ("Why collectors pick CapeSwap" on the home page and
 * the /why-capeswap page). Lines only, drawn here, so no icon package is needed.
 */
const PATHS = {
  // a shield with a check mark
  guarantee: (
    <>
      <path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6z" />
      <path d="M8.5 12l2.5 2.5 4.5-5" />
    </>
  ),
  // a coin with an arrow that comes back
  rewards: (
    <>
      <circle cx="12" cy="12" r="5" />
      <path d="M12 9.8v4.4M10.4 11h3.2" />
      <path d="M20.5 12a8.5 8.5 0 0 1-14.5 6" />
      <path d="M3.5 12A8.5 8.5 0 0 1 18 6" />
      <path d="M18 2.8V6h-3.2M6 21.2V18h3.2" />
    </>
  ),
  // a price tag with a zero
  freeToList: (
    <>
      <path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1 1 0 0 1 0 1.4l-7.3 7.3a1 1 0 0 1-1.4 0z" />
      <circle cx="8" cy="8" r="1.6" />
      <ellipse cx="13.6" cy="13.4" rx="1.9" ry="2.6" transform="rotate(-45 13.6 13.4)" />
    </>
  ),
  // a seal with a ribbon
  trusted: (
    <>
      <circle cx="12" cy="9.5" r="6" />
      <path d="M9.5 9.6l1.8 1.8 3.3-3.4" />
      <path d="M8.6 14.5L7 21l5-2.5 5 2.5-1.6-6.5" />
    </>
  ),
  // a box with a route line and a pin
  shipping: (
    <>
      <path d="M3 8.5l6-3 6 3v7l-6 3-6-3z" />
      <path d="M3 8.5l6 3 6-3M9 11.5v7" />
      <path d="M15.5 19.5h2.5a2 2 0 0 0 0-4h-.5" />
      <path d="M19 4.5a2 2 0 0 1 2 2c0 1.6-2 3.5-2 3.5s-2-1.9-2-3.5a2 2 0 0 1 2-2z" />
    </>
  ),
  // The top of the home page and the Sell page (not perks):
  // a coin with a check mark: buyers pay no CapeSwap fee
  noBuyerFees: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8.4 12.2l2.5 2.5 4.8-5.2" />
    </>
  ),
  // a camera
  snap: (
    <>
      <path d="M4 7.5h3.2l1.6-2.5h6.4l1.6 2.5H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8.5a1 1 0 0 1 1-1z" />
      <circle cx="12" cy="13" r="3.6" />
    </>
  ),
  // an arrow into a tray
  import: (
    <>
      <path d="M12 3.5v10.5M7.8 10l4.2 4.2 4.2-4.2" />
      <path d="M4 14.5V19a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4.5" />
    </>
  ),
  // three steps going up
  ranks: <path d="M3.5 20.5v-5h5.7v-5h5.6v-5h5.7v15z" />,
};

/**
 * One perk icon. It is only a picture: screen readers skip it.
 *
 * @component
 * @param {Object} props
 * @param {'guarantee'|'rewards'|'freeToList'|'trusted'|'shipping'|'noBuyerFees'|'snap'|'import'|'ranks'}
 *   props.name which perk, or which part of the home page or the Sell page
 * @param {number?} props.size width and height in pixels
 * @param {string?} props.className more style rules
 * @returns {JSX.Element|null}
 */
const PerkIcon = props => {
  const { name, size = 28, className } = props;
  const paths = PATHS[name];
  if (!paths) {
    return null;
  }
  return (
    <svg
      className={classNames(css.root, className)}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      {paths}
    </svg>
  );
};

export default PerkIcon;
