import React from 'react';

import css from './TopbarSearchForm.module.css';

// HeroDrop: the magnifier from the mockup, with its handle at the lower right.
const IconSearchDesktop = () => (
  <svg
    className={css.iconSvg}
    width="21"
    height="21"
    viewBox="0 0 24 24"
    xmlns="http://www.w3.org/2000/svg"
    role="none"
  >
    <g
      className={css.iconSvgGroup}
      strokeWidth="2"
      fill="none"
      fillRule="evenodd"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="11" cy="11" r="7" />
      <line x1="16.5" y1="16.5" x2="21" y2="21" />
    </g>
  </svg>
);

export default IconSearchDesktop;
