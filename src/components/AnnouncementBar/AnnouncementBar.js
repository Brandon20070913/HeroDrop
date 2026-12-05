import React, { useEffect } from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import {
  closePromoBar,
  getPromo,
  hidePromoBar,
  isPromoBarClosed,
  rememberPromoCode,
} from '../../util/heroDropPromo';

import NamedLink from '../NamedLink/NamedLink';
import StickerTag from '../StickerTag/StickerTag';

import css from './AnnouncementBar.module.css';

/**
 * HeroDrop announcement bar: the slim yellow grand opening bar above the header.
 * It has the black GRAND OPENING sticker from the mockup, one sentence with the code, a
 * "Shop now" link, and a button to close it.
 *
 * - The percent and the code come from config/heroDropPromo.js.
 * - "Shop now" opens the search page and remembers the code, so checkout can fill it in.
 * - Closing the bar is remembered in the visitor's browser. A closed bar is hidden by a class
 *   on the <html> element (see the style file), which server/renderer.js sets before the page
 *   is drawn, so the bar does not flash on the next page.
 *
 * This component only draws the bar. Whether it shows at all is decided by the Page component,
 * which asks isGrandOpeningPromoOn() in util/heroDropPromo.js.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to component's own css.root
 * @param {string?} props.rootClassName overwrite components own css.root
 * @returns {JSX.Element} the announcement bar
 */
const AnnouncementBar = props => {
  const { className, rootClassName } = props;
  const intl = useIntl();
  const { code, percentOff } = getPromo();
  const classes = classNames(rootClassName || css.root, className);

  // Pages that the server did not draw (and browsers that block the early script) hide a
  // closed bar here, right after the page appears.
  useEffect(() => {
    if (isPromoBarClosed()) {
      hidePromoBar();
    }
  }, []);

  return (
    <aside className={classes} aria-label={intl.formatMessage({ id: 'HeroDrop.promo.bar.label' })}>
      <p className={css.text}>
        <StickerTag tone="ink" tilted={false} className={css.sticker}>
          {intl.formatMessage({ id: 'HeroDrop.announcement.label' })}
        </StickerTag>
        <FormattedMessage
          id="HeroDrop.promo.bar.text"
          values={{ percent: percentOff, code: <strong className={css.code}>{code}</strong> }}
        />{' '}
        <NamedLink name="SearchPage" className={css.link} onClick={() => rememberPromoCode()}>
          <FormattedMessage id="HeroDrop.promo.shopNow" />
        </NamedLink>
      </p>
      <button
        type="button"
        className={css.close}
        onClick={() => closePromoBar()}
        aria-label={intl.formatMessage({ id: 'HeroDrop.promo.bar.close' })}
      >
        <svg
          className={css.closeIcon}
          width="12"
          height="12"
          viewBox="0 0 12 12"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M1 1l10 10M11 1L1 11" fill="none" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </button>
    </aside>
  );
};

export default AnnouncementBar;
