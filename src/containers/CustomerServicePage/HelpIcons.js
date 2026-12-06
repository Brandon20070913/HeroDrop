import React from 'react';
import classNames from 'classnames';

import css from './CustomerServicePage.module.css';

/**
 * HeroDrop: the simple line icons of the Customer Service page. They are drawn here, with
 * lines only, in the same way as the globe of "Translate", so no icon package is needed.
 */
const PATHS = {
  // a shopping bag
  buying: (
    <>
      <path d="M5.5 8.5h13l-1 11.5h-11z" />
      <path d="M9 8.5V7a3 3 0 0 1 6 0v1.5" />
    </>
  ),
  // a price tag
  selling: (
    <>
      <path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1 1 0 0 1 0 1.4l-7.3 7.3a1 1 0 0 1-1.4 0z" />
      <circle cx="8" cy="8" r="1.6" />
    </>
  ),
  // a person
  account: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20.5c0-4 3.4-6.5 7.5-6.5s7.5 2.5 7.5 6.5" />
    </>
  ),
  // an arrow that turns back
  returns: (
    <>
      <path d="M9 14.5L4 9.5l5-5" />
      <path d="M4 9.5h10.5a5.5 5.5 0 0 1 0 11H11" />
    </>
  ),
  // a delivery truck
  shipping: (
    <>
      <path d="M2.5 6.5h11v10h-11z" />
      <path d="M13.5 9.5h4l3.5 3.5v3.5h-7.5" />
      <circle cx="6.5" cy="17.5" r="2" />
      <circle cx="17" cy="17.5" r="2" />
    </>
  ),
  // a receipt
  fees: (
    <>
      <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
      <path d="M9 8h6M9 12h6M9 16h3.5" />
    </>
  ),
  // a magnifying glass
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.5 15.5L20.5 20.5" />
    </>
  ),
  // a small arrow that points right
  arrow: <path d="M9.5 6l6 6-6 6" />,
  // a small arrow that points down; it turns when a question is open
  open: <path d="M6 9.5l6 6 6-6" />,
};

/**
 * One line icon. It is only a picture: screen readers skip it.
 *
 * @component
 * @param {Object} props
 * @param {'buying'|'selling'|'account'|'returns'|'shipping'|'fees'|'search'|'arrow'|'open'} props.name
 * @param {number?} props.size width and height in pixels
 * @param {string?} props.className more style rules
 * @returns {JSX.Element|null}
 */
const HelpIcon = props => {
  const { name, size = 24, className } = props;
  const paths = PATHS[name];
  if (!paths) {
    return null;
  }
  return (
    <svg
      className={classNames(css.icon, className)}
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

export default HelpIcon;
