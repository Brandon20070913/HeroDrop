import React from 'react';

import { useConfiguration } from '../../context/configurationContext';

import css from './Logo.module.css';

// The wordmark is part of the logo artwork, so it is not a translated text.
// The footer shows the same letters as plain text, without the sticker box.
export const WORDMARK = 'CAPESWAP';

/**
 * HeroDrop logo: the yellow HERODROP sticker.
 * It is drawn with HTML and CSS instead of an image, so it stays sharp at any size.
 *
 * Every place that shows the logo uses this component (desktop bar, phone bar, checkout bar,
 * footer, error page), so they all get the sticker.
 * The logo image uploaded in Console is not shown on the site anymore.
 * Console still uses it for emails and social previews.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className overwrite the wrapper's own css.root
 * @param {string?} props.alt text that screen readers read instead of the letters. Defaults to the marketplace name.
 * @param {('desktop' | 'mobile')?} props.layout not used. The sticker is the same on every screen.
 * @param {string?} props.logoImageClassName not used. It styled the old logo image.
 * @returns {JSX.Element} logo component
 */
const Logo = props => {
  const config = useConfiguration();
  const { className, alt } = props;

  return (
    <span className={className || css.root}>
      <span className={css.sticker} role="img" aria-label={alt || config.marketplaceName}>
        <span className={css.wordmark} aria-hidden="true">
          {WORDMARK}
        </span>
      </span>
    </span>
  );
};

export default Logo;
