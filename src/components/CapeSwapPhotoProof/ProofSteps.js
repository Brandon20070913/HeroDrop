import React from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';

const EXAMPLE_CODE = 'ACD34';

/**
 * A small drawing of a good proof photo: the item, and a paper with the code next to it, inside
 * a camera frame. Plain shapes, no character or brand.
 */
const ExamplePicture = ({ code, alt }) => (
  <svg
    width="168"
    height="108"
    viewBox="0 0 168 108"
    role="img"
    aria-label={alt}
    style={{ flex: '0 0 auto', display: 'block' }}
  >
    <rect x="0" y="0" width="168" height="108" rx="12" fill="var(--hd-tint-yellow, #fff6d6)" />
    {/* the camera frame */}
    <g fill="none" stroke="var(--hd-text-3, #6b6b6b)" strokeWidth="2" strokeLinecap="round">
      <path d="M10 22 V10 H22" />
      <path d="M146 10 H158 V22" />
      <path d="M158 86 V98 H146" />
      <path d="M22 98 H10 V86" />
    </g>
    {/* the item: a boxed figure */}
    <rect x="22" y="20" width="56" height="70" rx="5" fill="var(--hd-ink, #1b1b1f)" />
    <rect
      x="30"
      y="28"
      width="40"
      height="44"
      rx="4"
      fill="var(--hd-white, #ffffff)"
      opacity="0.9"
    />
    <circle cx="50" cy="42" r="7" fill="var(--hd-ink, #1b1b1f)" opacity="0.75" />
    <rect
      x="41"
      y="51"
      width="18"
      height="16"
      rx="4"
      fill="var(--hd-ink, #1b1b1f)"
      opacity="0.75"
    />
    {/* the paper with the code, written by hand */}
    <g transform="rotate(-4 122 70)">
      <rect
        x="88"
        y="50"
        width="68"
        height="38"
        rx="3"
        fill="var(--hd-white, #ffffff)"
        stroke="var(--hd-line, #d9d9d9)"
      />
      <text
        x="122"
        y="75"
        textAnchor="middle"
        fontSize="16"
        fontFamily="'Marker Felt', 'Comic Sans MS', 'Chalkboard SE', cursive"
        fill="var(--hd-ink, #1b1b1f)"
        letterSpacing="1"
      >
        {code || EXAMPLE_CODE}
      </text>
    </g>
  </svg>
);

/**
 * Photo proof: the three steps, with a small example picture. Used by the listing's Photo
 * proof and by the photo taken before shipping an order. It has no style file of its own (the
 * two pages load in different parts of the site, and a shared style file breaks the build's
 * CSS order); the caller passes its classes.
 *
 * @param {Object} props
 * @param {string?} props.code the seller's code, drawn on the example paper
 * @param {string?} props.className for the row
 * @param {string?} props.listClassName for the list of steps
 */
const ProofSteps = ({ code, className, listClassName }) => {
  const intl = useIntl();
  return (
    <div
      className={className}
      style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px 16px' }}
    >
      <ExamplePicture
        code={code}
        alt={intl.formatMessage({ id: 'HeroDrop.photoProof.exampleAlt' })}
      />
      <ol className={listClassName} style={{ flex: '1 1 160px' }}>
        <li>
          <FormattedMessage id="HeroDrop.photoProof.stepWrite" />
        </li>
        <li>
          <FormattedMessage id="HeroDrop.photoProof.stepPlace" />
        </li>
        <li>
          <FormattedMessage id="HeroDrop.photoProof.stepTake" />
        </li>
      </ol>
    </div>
  );
};

export default ProofSteps;
