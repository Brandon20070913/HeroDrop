import React, { useEffect, useRef, useState } from 'react';
import classNames from 'classnames';

import { useConfiguration } from '../../../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { formatMoneyShort } from '../../../../util/currency';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import {
  formatPromoEndDate,
  getPromo,
  isGrandOpeningPromoOn,
  rememberPromoCode,
} from '../../../../util/heroDropPromo';
import { NamedLink } from '../../../../components';
import GrandOpeningTermsLink from '../../../../components/GrandOpeningTermsLink/GrandOpeningTermsLink';

import css from './SectionBanner.module.css';

const { Money } = sdkTypes;

// How long the button says "Copied" after a click
const COPIED_MESSAGE_MS = 2500;

// Put text on the visitor's clipboard. Gives true when it worked.
const copyText = text => {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => false);
  }
  return Promise.resolve(false);
};

/**
 * HeroDrop: the grand opening block on the home page. A red panel with the tilted yellow
 * sticker, a short headline, the code in a box with a Copy button, a "Shop now" button and
 * one small line of terms.
 *
 * Every number and date in it comes from config/heroDropPromo.js, so the block always says
 * what the checkout really does. It shows only while the offer is on: after the last day
 * (or with the switch off) it draws nothing.
 *
 * The home page puts this block after the hero section by itself. A section with the ID
 * "grand-opening" in Console only moves the block to that place: its words are not used.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.rootClassName overwrite components own css.root
 * @param {string?} props.sectionId id of the section
 * @param {boolean?} props.show overrides the offer's own on/off (for the style guide and tests)
 * @returns {JSX.Element|null} the block, or nothing while the offer is not on
 */
const SectionBanner = props => {
  const { sectionId, rootClassName, show = isGrandOpeningPromoOn() } = props;
  const intl = useIntl();
  const config = useConfiguration();
  const [copied, setCopied] = useState(false);
  const timer = useRef(null);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (!show) {
    return null;
  }

  const { code, percentOff, maxDiscountInCents } = getPromo();
  const maxOff = formatMoneyShort(intl, new Money(maxDiscountInCents, config.currency));
  const endDate = formatPromoEndDate(intl);
  const titleId = `${sectionId || 'grand-opening'}-title`;

  const handleCopy = () => {
    // Copied or not, the visitor wants the code: checkout fills it in for them.
    rememberPromoCode();
    copyText(code).then(worked => {
      if (worked) {
        setCopied(true);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setCopied(false), COPIED_MESSAGE_MS);
      }
    });
  };

  return (
    <section
      id={sectionId}
      className={classNames(rootClassName || css.root)}
      aria-labelledby={titleId}
    >
      <div className={css.content}>
        <div className={css.banner}>
          <div className={css.text}>
            <span className={css.sticker}>
              <FormattedMessage id="HeroDrop.announcement.label" />
            </span>
            <h2 id={titleId} className={css.title}>
              <FormattedMessage id="HeroDrop.promo.home.title" values={{ percent: percentOff }} />
            </h2>
            <p className={css.terms}>
              <FormattedMessage id="HeroDrop.promo.home.terms" values={{ maxOff, endDate }} />{' '}
              <GrandOpeningTermsLink onDark />
            </p>
          </div>

          <div className={css.actions}>
            <div className={css.codeBox}>
              <span className={css.codeLabel}>
                <FormattedMessage id="HeroDrop.promo.home.codeLabel" />
              </span>
              <span className={css.code}>{code}</span>
              <button type="button" className={css.copy} onClick={handleCopy}>
                <FormattedMessage
                  id={copied ? 'HeroDrop.promo.home.copied' : 'HeroDrop.promo.home.copy'}
                />
              </button>
              <span className={css.srOnly} role="status">
                {copied ? intl.formatMessage({ id: 'HeroDrop.promo.home.copiedLong' }) : ''}
              </span>
            </div>
            <NamedLink name="SearchPage" className={css.button} onClick={() => rememberPromoCode()}>
              <FormattedMessage id="HeroDrop.promo.shopNow" />
            </NamedLink>
          </div>
        </div>
      </div>
    </section>
  );
};

export default SectionBanner;
