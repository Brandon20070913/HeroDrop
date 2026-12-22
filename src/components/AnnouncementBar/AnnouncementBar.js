import React, { useEffect, useState } from 'react';
import classNames from 'classnames';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { formatMoneyShort } from '../../util/currency';
import { types as sdkTypes } from '../../util/sdkLoader';
import {
  closePromoBar,
  getPromo,
  hidePromoBar,
  isGrandOpeningPromoOn,
  isPromoBarClosed,
  rememberPromoCode,
} from '../../util/heroDropPromo';
import configHeroDrop from '../../config/configHeroDrop';

import NamedLink from '../NamedLink/NamedLink';
import SellLink from '../SellLink/SellLink';
import GrandOpeningTermsLink from '../GrandOpeningTermsLink/GrandOpeningTermsLink';

import { formatBuyingOpens, useBuyingClosed, useBuyingOpens } from '../../util/capeswapLaunchMode';
import css from './AnnouncementBar.module.css';

const { Money } = sdkTypes;

/**
 * The messages the bar takes turns with, in order. The grand opening message is there only
 * while the offer is on; the Guarantee message only while its switch in configHeroDrop.js is on.
 *
 * @param {Object} options
 * @param {boolean} options.offerIsOn true while the grand opening offer is on
 * @param {boolean} options.showGuarantee the Guarantee switch in configHeroDrop.js
 * @returns {Array<string>} the IDs of the messages to show: 'offer' and 'guarantee'
 */
export const topBarMessageIds = ({ offerIsOn, showGuarantee, buyingClosed = false }) =>
  [
    // CapeSwap launch switch (LAUNCH_MODE): while buying is closed, "Buying opens ..." takes
    // the grand opening offer's place; the offer comes back when buying opens.
    buyingClosed ? 'buyingOpens' : offerIsOn ? 'offer' : null,
    showGuarantee ? 'guarantee' : null,
  ].filter(Boolean);

// Does the visitor's device ask for reduced motion? (Browser only)
const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  !!window.matchMedia &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * CapeSwap top bar: the one slim yellow bar above the header, on every page.
 *
 * It takes turns with two short messages, a new one every few seconds
 * (configHeroDrop.js, topBarSecondsPerMessage):
 * - "Grand opening: 10% off your first purchase, up to $40." with a "Shop now" link, while the
 *   offer is on. The numbers come from config/configMoney.js through heroDropPromo.js.
 * - "Every order is covered by the CapeSwap Guarantee." while showGuaranteeStrip is on.
 *
 * It stands still while the mouse is over it or a link in it has keyboard focus. When the
 * visitor's device asks for reduced motion it never changes by itself: both messages are shown
 * side by side instead (see the style file).
 *
 * The close button hides the bar and the visitor's browser remembers it. A closed bar is hidden
 * by a class on the <html> element, which server/renderer.js sets before the page is drawn, so
 * the bar does not flash on the next page.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to component's own css.root
 * @param {string?} props.rootClassName overwrite components own css.root
 * @param {boolean?} props.offerIsOn overrides the offer's own on/off (for the style guide and tests)
 * @param {boolean?} props.showGuarantee overrides the switch in configHeroDrop.js
 * @returns {JSX.Element|null} the bar, or nothing when it has no message
 */
const AnnouncementBar = props => {
  const {
    className,
    rootClassName,
    offerIsOn = isGrandOpeningPromoOn(),
    showGuarantee = configHeroDrop.showGuaranteeStrip === true,
  } = props;
  const intl = useIntl();
  const config = useConfiguration();
  const [active, setActive] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  // null until the browser has said whether the visitor wants reduced motion
  const [reducedMotion, setReducedMotion] = useState(null);

  const buyingClosed = useBuyingClosed();
  const buyingOpensDate = formatBuyingOpens(intl, useBuyingOpens());
  // The bar's close note is kept per mode (capeswapLaunchModeCore.promoBarKeyOf)
  const barIsClosedMode = buyingClosed && !!buyingOpensDate;
  const messageIds = topBarMessageIds({
    offerIsOn,
    showGuarantee,
    buyingClosed: barIsClosedMode,
  });
  const count = messageIds.length;
  const secondsPerMessage = Number(configHeroDrop.topBarSecondsPerMessage) || 5;

  // Pages that the server did not draw (and browsers that block the early script) hide a
  // closed bar here, right after the page appears.
  useEffect(() => {
    if (isPromoBarClosed(undefined, barIsClosedMode)) {
      hidePromoBar();
    }
    setReducedMotion(prefersReducedMotion());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stands = hovered || focused || reducedMotion !== false || count < 2;
  useEffect(() => {
    if (stands) {
      return undefined;
    }
    const timer = window.setInterval(
      () => setActive(current => (current + 1) % count),
      secondsPerMessage * 1000
    );
    return () => window.clearInterval(timer);
  }, [stands, count, secondsPerMessage]);

  if (count === 0) {
    return null;
  }

  const { percentOff, maxDiscountInCents } = getPromo();
  const messages = {
    offer: (
      <>
        <FormattedMessage
          id="HeroDrop.topBar.offer"
          values={{
            percent: percentOff,
            max: formatMoneyShort(intl, new Money(maxDiscountInCents || 0, config.currency)),
          }}
        />{' '}
        <NamedLink name="SearchPage" className={css.link} onClick={() => rememberPromoCode()}>
          <FormattedMessage id="HeroDrop.promo.shopNow" />
        </NamedLink>{' '}
        <GrandOpeningTermsLink className={css.terms} />
      </>
    ),
    guarantee: <FormattedMessage id="HeroDrop.topBar.guarantee" />,
    buyingOpens: (
      <>
        <FormattedMessage id="HeroDrop.launchMode.topBar" values={{ date: buyingOpensDate }} />{' '}
        <SellLink className={css.link}>
          <FormattedMessage id="HeroDrop.launchMode.topBarLink" />
        </SellLink>
      </>
    ),
  };
  const shown = active % count;

  return (
    <aside
      className={classNames(rootClassName || css.root, className)}
      aria-label={intl.formatMessage({ id: 'HeroDrop.topBar.label' })}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <div className={css.messages}>
        {messageIds.map((id, i) => (
          <p
            key={id}
            className={classNames(css.message, { [css.active]: i === shown })}
            data-message={id}
          >
            {messages[id]}
          </p>
        ))}
      </div>
      <button
        type="button"
        className={css.close}
        onClick={() => closePromoBar(undefined, barIsClosedMode)}
        aria-label={intl.formatMessage({ id: 'HeroDrop.topBar.close' })}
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
