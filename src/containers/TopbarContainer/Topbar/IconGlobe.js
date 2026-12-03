import React from 'react';

/**
 * HeroDrop: the globe icon of the "Translate" link.
 * Its lines take the color of the text around it.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className style rules for the svg (size it and set fill: none there)
 * @returns {JSX.Element} globe icon
 */
const IconGlobe = props => {
  const { className } = props;
  return (
    <svg
      className={className}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9s1.3-6.3 3.8-9z" />
    </svg>
  );
};

export default IconGlobe;
