import React, { useCallback, useEffect, useRef, useState } from 'react';
import classNames from 'classnames';
import { Helmet } from 'react-helmet-async';
// The launch announcement's headline font (marketplaceDefaults.css): the same file the style
// sheet asks for, so the browser can fetch it before it reads the style sheet. The path is
// relative on purpose, as in the style sheet: the server build leaves package imports to Node,
// which can't read a font file, while a relative path is built in like any picture.
import antonLatinUrl from '../../../../../node_modules/@fontsource/anton/files/anton-latin-400-normal.woff2';

import { useConfiguration } from '../../../../context/configurationContext';
import newsSettings from '../../../../config/configHeroDropNews';
import configHomeSections from '../../../../config/configHomeSections';
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { formatMoneyShort } from '../../../../util/currency';
import { getMoneyPercents } from '../../../../util/capeswapMoney';
import { heroTrustPoints } from '../../../../util/capeswapHeroPoints';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import {
  dayInTimeZone,
  formatPromoEndDate,
  getPromo,
  isGrandOpeningPromoOn,
  rememberPromoCode,
} from '../../../../util/heroDropPromo';
import { NamedLink, ResponsiveImage, SellLink } from '../../../../components';
import GrandOpeningTermsLink from '../../../../components/GrandOpeningTermsLink/GrandOpeningTermsLink';
import PerkIcon from '../../../../components/PerkIcon/PerkIcon';

import { pickFieldOptions } from '../../PageBuilder.helpers';
import Field, { hasDataInFields, validProps } from '../../Field';
import { Link } from '../../Primitives/Link';

import css from './SectionNews.module.css';
import { forwardSign } from '../../../../util/capeswapDirection';
import {
  formatBuyingOpens,
  useBuyingClosed,
  useBuyingOpens,
} from '../../../../util/capeswapLaunchMode';

const { Money } = sdkTypes;

// The first slide's and the launch announcement's words are in Inter, the site's font
// (public/index.html loads it from these addresses). They are the first thing on the page, and on
// a phone or a narrow tablet they decide the slider's height, so the slider asks for the weights
// it uses as early as the announcement's headline font: then the words are usually drawn in Inter
// from the first paint and don't move when it arrives.
const INTER_FILES = [
  'https://assets-sharetribecom.sharetribe.com/webfonts/inter/static-web/Inter-Regular.woff2',
  'https://assets-sharetribecom.sharetribe.com/webfonts/inter/static-web/Inter-SemiBold.woff2',
];

// The colors a slide without a picture can have. Without a color of its own it is CapeSwap ink
// (#16141c) with a yellow dot pattern.
const COLORS = ['red', 'yellow', 'blue', 'purple', 'ink'];
const DEFAULT_COLOR = 'ink';
const COLOR_CLASSES = {
  red: css.red,
  yellow: css.yellow,
  blue: css.blue,
  purple: css.purple,
  ink: css.ink,
};

// A Console block with this Block ID is the grand opening slide: the site writes its words
// itself from config/heroDropPromo.js.
const OFFER_BLOCK_ID = 'grand-opening';

// A finger has to move this far sideways for a swipe
const SWIPE_MIN_PX = 40;

const DEFAULT_SECONDS_PER_SLIDE = 3;

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Is a starter slide inside its own dates today? A slide shows from its startDate and through its
 * endDate (both 'YYYY-MM-DD', both optional). A date written any other way is ignored.
 *
 * @param {Object} slide a starter slide from config/configHeroDropNews.js
 * @param {string} today the day, as 'YYYY-MM-DD', in the slider's time zone
 * @returns {boolean}
 */
export const isWithinSlideDates = (slide, today) => {
  const day = value => (typeof value === 'string' && DAY_PATTERN.test(value) ? value : null);
  const start = day(slide?.startDate);
  const end = day(slide?.endDate);
  return (!start || today >= start) && (!end || today <= end);
};

/**
 * The slides a "news" section from Console can show: one for each block that has a title or
 * a picture. A block with neither is left out. A block with the Block ID "grand-opening" is
 * the grand opening slide.
 *
 * @param {Array<Object>} blocks the section's blocks from Console
 * @param {Object} fieldOptions field options (e.g. custom fieldComponents)
 * @returns {Array<Object>} slides in block order
 */
export const getConsoleSlides = (blocks = [], fieldOptions) =>
  (blocks || [])
    .map((block, index) => {
      const key = `${block?.blockId || 'slide'}_${index}`;
      if (block?.blockId === OFFER_BLOCK_ID) {
        return { key, offer: true };
      }

      const titleContent = validProps(block?.title, fieldOptions)?.children;
      const title = typeof titleContent === 'string' ? titleContent.trim() : '';
      const media =
        block?.media?.fieldType === 'image' ? validProps(block.media, fieldOptions) : null;
      const picture = media?.image ? { image: media.image, alt: media.alt } : null;
      const button = validProps(block?.callToAction, fieldOptions);
      const hasButton = !!(button?.href && button?.children);

      return title || picture
        ? {
            key,
            title,
            picture,
            text: hasDataInFields([block.text], fieldOptions) ? block.text : null,
            button: hasButton ? { label: button.children, href: button.href } : null,
          }
        : null;
    })
    .filter(slide => !!slide);

// The chevron on the arrow buttons
const ArrowIcon = ({ direction }) => (
  <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
    <path
      d={direction === 'previous' ? 'M12.5 4l-6 6 6 6' : 'M7.5 4l6 6-6 6'}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const PauseIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <rect x="3" y="2" width="3.5" height="12" rx="1" fill="currentColor" />
    <rect x="9.5" y="2" width="3.5" height="12" rx="1" fill="currentColor" />
  </svg>
);

const PlayIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <path
      d="M4 2.6v10.8a.6.6 0 0 0 .9.5l9-5.4a.6.6 0 0 0 0-1l-9-5.4a.6.6 0 0 0-.9.5z"
      fill="currentColor"
    />
  </svg>
);

// Is the middle of the slider on the screen?
const isOnScreen = element => {
  if (!element) {
    return false;
  }
  const { top, bottom } = element.getBoundingClientRect();
  const middle = (top + bottom) / 2;
  return bottom > top && middle > 0 && middle < window.innerHeight;
};

// User friction #1: does the browser show the selection on this control, as it does when it was
// reached with the keyboard? Older browsers that don't know :focus-visible say no.
const isFocusVisible = event => {
  try {
    return !!event?.target?.matches?.(':focus-visible');
  } catch (e) {
    return false;
  }
};

/**
 * HeroDrop: the news slider at the top of the home page, as wide as the page.
 *
 * Each slide has a background (a picture, or CapeSwap ink with a yellow dot pattern), a headline,
 * one or two lines of text and one button. The text sits centered near the bottom, on a dark
 * fade, so it stays readable on any background.
 *
 * Where the slides come from: the section whose ID in Console is "news" shows each of its blocks
 * as one slide (block picture = background, block title = headline, block text = the lines,
 * block button = the button). Until such a section has a slide, the starter slides from
 * config/configHeroDropNews.js are shown. The home page adds the slider's place by itself
 * (LandingPage.js).
 *
 * The first slide says what CapeSwap is (Rival Radar, finding 9): the headline, one line, three
 * short chips, "Start selling" and "Browse listings" ("Shop now" once buying is open). It is the
 * home page's one hero, so its headline is the page's <h1>. It is centered in the slider, so the
 * headline, the chips and both buttons show without scrolling on a computer and on a phone. Its
 * switch is sections.hero in config/configHomeSections.js.
 *
 * While buying is closed (LAUNCH_MODE sellers_only) the launch announcement comes second, then
 * "Buying opens ...". The announcement has its own look: near black, the headline in the poster
 * font Anton, the headline next to the words on wide screens and above them on narrow ones.
 *
 * How it moves: by itself to the next slide every few seconds (a slide can stay longer with its
 * own secondsOnScreen, as the launch announcement does), back to the first after the last.
 * By hand with the arrow buttons, the dots, a swipe, or the left and right arrow keys. A change
 * by hand starts the wait over. It waits while the mouse is over it, while a finger is on it
 * (user friction #1), while one of its controls is selected with the keyboard, while the page is
 * in a background tab, and after the pause button. When the visitor's device asks for reduced
 * motion it never moves by itself.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to components own css.root
 * @param {string?} props.rootClassName overwrite components own css.root
 * @param {string?} props.sectionId id of the section
 * @param {Array<Object>?} props.blocks the section's blocks from Console: one slide each
 * @param {Object?} props.options extra options for the section component (e.g. custom fieldComponents)
 * @param {Object?} props.settings overrides config/configHeroDropNews.js (for the style guide and tests)
 * @param {boolean?} props.showOffer overrides the offer's own on/off (for the style guide and tests)
 * @param {Date?} props.now the moment the slides' dates are checked against (for tests)
 * @returns {JSX.Element|null} the slider, or nothing when there is no slide to show
 */
const SectionNews = props => {
  const {
    sectionId,
    className,
    rootClassName,
    blocks,
    options,
    settings = newsSettings,
    showOffer = isGrandOpeningPromoOn(),
    now,
  } = props;
  const intl = useIntl();
  const config = useConfiguration();
  const fieldOptions = pickFieldOptions(options);

  // CapeSwap launch switch (LAUNCH_MODE): while buying is closed, "Buying opens ..." comes before
  // the other slides and the grand opening offer slide waits for opening day.
  const buyingClosed = useBuyingClosed();
  const buyingOpens = useBuyingOpens();
  const buyingOpensDate = formatBuyingOpens(intl, buyingOpens);
  const offerShows = showOffer && !buyingClosed;

  // Slides from Console when it has any, else the starter slides.
  // The grand opening slide is only there while the offer is on.
  const withoutEndedOffer = slides => slides.filter(slide => !slide.offer || offerShows);
  const fromConsole = withoutEndedOffer(getConsoleSlides(blocks, fieldOptions));
  // A starter slide shows only between its own start and end dates, if it has any. "Today" is
  // the day in the slider's time zone, so the server and every browser agree on it.
  const today = dayInTimeZone(now || new Date(), settings?.timeZone);
  const starters = withoutEndedOffer(
    (settings?.starterSlides || [])
      .filter(slide => isWithinSlideDates(slide, today))
      .map(slide => ({ ...slide, key: slide.id, starter: true }))
  );
  const shownSlides = fromConsole.length > 0 ? fromConsole : starters;
  const launchSlide =
    buyingClosed && buyingOpensDate && settings?.buyingOpensSlide
      ? {
          ...settings.buyingOpensSlide,
          key: settings.buyingOpensSlide.id,
          starter: true,
          values: { date: buyingOpensDate },
        }
      : null;
  // What CapeSwap is: always the first slide
  const introSlide =
    settings?.introSlide && configHomeSections.sections?.hero !== false
      ? { ...settings.introSlide, key: settings.introSlide.id, intro: true }
      : null;
  // The launch announcement ("FINALLY, CAPESWAP IS HERE!") is the second slide, and only while
  // buying is closed: it says "prelaunch for sellers only", so it goes away by itself when
  // LAUNCH_MODE is open.
  const announcementSlide =
    buyingClosed && settings?.launchAnnouncementSlide
      ? {
          ...settings.launchAnnouncementSlide,
          key: settings.launchAnnouncementSlide.id,
          announcement: true,
        }
      : null;
  const slides = [introSlide, announcementSlide, launchSlide, ...shownSlides].filter(
    slide => !!slide
  );
  const count = slides.length;
  const seconds = Number(settings?.secondsPerSlide) > 0 ? Number(settings.secondsPerSlide) : null;

  // Which slide is showing, which one it replaced, and which way it came in.
  // "moves" counts every change, by hand or not, so the wait starts over each time.
  const [state, setState] = useState({ index: 0, previous: null, direction: 'next', moves: 0 });
  // null until the browser has said whether the visitor wants reduced motion
  const [motionIsOk, setMotionIsOk] = useState(null);
  const [mouseIsOver, setMouseIsOver] = useState(false);
  // User friction #1: a finger resting on the slide, to read it
  const [fingerIsOn, setFingerIsOn] = useState(false);
  const [keyboardIsInside, setKeyboardIsInside] = useState(false);
  const [pageIsHidden, setPageIsHidden] = useState(false);
  const [isStopped, setIsStopped] = useState(false);

  const rootRef = useRef(null);
  const dotRefs = useRef([]);
  const touchStart = useRef(null);
  // true when the visitor's last action was a key press, false after a click or touch
  const lastInputWasKey = useRef(false);

  const index = count > 0 ? Math.min(state.index, count - 1) : 0;
  const indexRef = useRef(index);
  indexRef.current = index;

  // How long the slide on show stays: its own secondsOnScreen (the launch announcement has more
  // words), else secondsPerSlide
  const ownSeconds = Number(slides[index]?.secondsOnScreen);
  const waitMs = (ownSeconds > 0 ? ownSeconds : seconds || DEFAULT_SECONDS_PER_SLIDE) * 1000;

  // Show the slide at "target". "direction" says which side it comes in from.
  const show = useCallback(
    (target, direction) => {
      if (count < 2) {
        return;
      }
      setState(current => {
        const from = Math.min(current.index, count - 1);
        const to = ((target % count) + count) % count;
        return to === from
          ? { ...current, moves: current.moves + 1 }
          : { index: to, previous: from, direction, moves: current.moves + 1 };
      });
    },
    [count]
  );
  const showNext = useCallback(() => show(indexRef.current + 1, 'next'), [show]);
  const showPrevious = useCallback(() => show(indexRef.current - 1, 'previous'), [show]);

  // Does the visitor's device ask for reduced motion?
  useEffect(() => {
    const query = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    const update = () => setMotionIsOk(!query?.matches);
    update();
    query?.addEventListener?.('change', update);
    return () => query?.removeEventListener?.('change', update);
  }, []);

  // No moving on while the page is in a background tab
  useEffect(() => {
    const update = () => setPageIsHidden(document.visibilityState === 'hidden');
    update();
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);

  // The left and right arrow keys. They work while something in the slider is selected, and
  // also while nothing on the page is selected and the slider is on the screen. They are left
  // alone everywhere else, so typing in a field is never touched.
  useEffect(() => {
    const handleKeyDown = event => {
      lastInputWasKey.current = true;
      const isArrow = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
      const withModifier = event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
      if (count < 2 || !isArrow || withModifier || event.defaultPrevented) {
        return;
      }
      const root = rootRef.current;
      const selected = document.activeElement;
      const isInside = !!root && root.contains(event.target) && event.target !== document.body;
      const nothingSelected = !selected || selected === document.body;
      if (!isInside && !(nothingSelected && isOnScreen(root))) {
        return;
      }

      event.preventDefault();
      const step = event.key === 'ArrowRight' ? 1 : -1;
      // On a dot, the selection moves along to the dot of the new slide
      if (dotRefs.current.includes(selected)) {
        dotRefs.current[(indexRef.current + step + count) % count]?.focus();
      }
      if (step > 0) {
        showNext();
      } else {
        showPrevious();
      }
    };
    const handlePointer = () => {
      lastInputWasKey.current = false;
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointer, true);
    document.addEventListener('mousedown', handlePointer, true);
    document.addEventListener('touchstart', handlePointer, { capture: true, passive: true });
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointer, true);
      document.removeEventListener('mousedown', handlePointer, true);
      document.removeEventListener('touchstart', handlePointer, { capture: true });
    };
  }, [count, showNext, showPrevious]);

  // Moving on by itself
  const movesByItself = count > 1 && motionIsOk === true && !isStopped;
  const isWaiting = mouseIsOver || fingerIsOn || keyboardIsInside || pageIsHidden;
  useEffect(() => {
    if (!movesByItself || isWaiting) {
      return undefined;
    }
    const timer = window.setTimeout(showNext, waitMs);
    return () => window.clearTimeout(timer);
  }, [movesByItself, isWaiting, state.index, state.moves, showNext, waitMs]);

  if (count === 0) {
    return null;
  }

  // The mouse only: a finger that taps the slider never "leaves" it again
  const handlePointerEnter = event => {
    if (event.pointerType === 'mouse') {
      setMouseIsOver(true);
    }
  };
  const handlePointerLeave = event => {
    if (event.pointerType === 'mouse') {
      setMouseIsOver(false);
    }
  };

  // A control selected with the keyboard. User friction #1: also when the browser itself says the
  // selection should show (:focus-visible), as with a screen reader that moves without key presses.
  const handleFocus = event =>
    setKeyboardIsInside(lastInputWasKey.current || isFocusVisible(event));
  const handleBlur = event => {
    if (!rootRef.current?.contains(event.relatedTarget)) {
      setKeyboardIsInside(false);
    }
  };

  const handleTouchStart = event => {
    const touch = event.touches?.length === 1 ? event.touches[0] : null;
    touchStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
    setFingerIsOn(true);
  };
  const handleTouchEnd = event => {
    const start = touchStart.current;
    const touch = event.changedTouches?.[0];
    touchStart.current = null;
    // The wait starts over when the finger lifts
    setFingerIsOn(false);
    if (!start || !touch) {
      return;
    }
    const sideways = touch.clientX - start.x;
    const upOrDown = touch.clientY - start.y;
    // Mostly sideways, and far enough: a swipe. Anything else is a tap or a scroll.
    if (Math.abs(sideways) >= SWIPE_MIN_PX && Math.abs(sideways) > Math.abs(upOrDown) * 1.5) {
      // New 12 (7): on a right-to-left page a swipe to the right goes forward
      if (sideways * forwardSign(event.currentTarget) < 0) {
        showNext();
      } else {
        showPrevious();
      }
    }
  };
  const handleTouchCancel = () => {
    touchStart.current = null;
    setFingerIsOn(false);
  };

  // The words of the grand opening slide: the same numbers and date the checkout uses
  const offerParts = () => {
    const { code, percentOff, maxDiscountInCents } = getPromo();
    const maxOff = formatMoneyShort(intl, new Money(maxDiscountInCents, config.currency));
    const endDate = formatPromoEndDate(intl);
    return {
      sticker: <FormattedMessage id="HeroDrop.announcement.label" />,
      title: intl.formatMessage({ id: 'HeroDrop.promo.home.title' }, { percent: percentOff }),
      lines: [
        intl.formatMessage({ id: 'HeroDrop.news.offer.code' }, { code }),
        intl.formatMessage({ id: 'HeroDrop.promo.home.terms' }, { maxOff, endDate }),
      ],
      text: (
        <p>
          <GrandOpeningTermsLink onDark />
        </p>
      ),
      button: (
        <NamedLink name="SearchPage" className={css.button} onClick={() => rememberPromoCode()}>
          <FormattedMessage id="HeroDrop.promo.shopNow" />
        </NamedLink>
      ),
    };
  };

  // The words of a starter slide, from the keys named in config/configHeroDropNews.js.
  // CapeSwap money: a line may name the seller fee as {sellerFee}, from config/configMoney.js.
  const moneyValues = { sellerFee: getMoneyPercents().sellerFee };
  const starterParts = slide => ({
    title: slide.titleKey ? intl.formatMessage({ id: slide.titleKey }, slide.values) : '',
    lines: (slide.textKeys || []).map(id =>
      intl.formatMessage({ id }, { ...moneyValues, ...slide.values })
    ),
    button:
      slide.buttonKey && slide.buttonLink ? (
        <Link rootClassName={css.button} href={slide.buttonLink}>
          {intl.formatMessage({ id: slide.buttonKey })}
        </Link>
      ) : null,
  });

  // The words of the launch announcement. "<hl>...</hl>" in a paragraph makes those words yellow.
  // The button goes where the Sell button in the top bar goes (util/capeswapSellLink.js).
  const highlight = chunks => <strong className={css.highlight}>{chunks}</strong>;
  const announcementParts = slide => ({
    title: slide.titleKey ? intl.formatMessage({ id: slide.titleKey }) : '',
    paragraphs: (slide.textKeys || []).map(id => (
      <p key={id}>
        <FormattedMessage id={id} values={{ hl: highlight }} />
      </p>
    )),
    button: slide.buttonKey ? (
      <SellLink className={classNames(css.button, css.announcementButton)}>
        {intl.formatMessage({ id: slide.buttonKey })}
      </SellLink>
    ) : null,
  });

  // The words of a slide made from a Console block
  const consoleParts = slide => ({
    title: slide.title,
    text: slide.text ? <Field data={slide.text} options={fieldOptions} /> : null,
    button: slide.button ? (
      <Link rootClassName={css.button} href={slide.button.href}>
        {slide.button.label}
      </Link>
    ) : null,
  });

  const classes = classNames(rootClassName || css.root, className);
  const liveMaybe = movesByItself && !isWaiting ? 'off' : 'polite';

  return (
    <section
      id={sectionId}
      ref={rootRef}
      className={classes}
      aria-roledescription="carousel"
      aria-label={intl.formatMessage({ id: 'HeroDrop.news.label' })}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onFocus={handleFocus}
      onBlur={handleBlur}
    >
      {introSlide || announcementSlide ? (
        <Helmet>
          {[...(announcementSlide ? [antonLatinUrl] : []), ...INTER_FILES].map(href => (
            <link
              key={href}
              rel="preload"
              href={href}
              as="font"
              type="font/woff2"
              crossOrigin="anonymous"
            />
          ))}
        </Helmet>
      ) : null}
      <div
        className={css.stage}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
      >
        <div
          className={classNames(css.track, {
            [css.fromRight]: state.direction === 'next',
            [css.fromLeft]: state.direction === 'previous',
          })}
          aria-live={liveMaybe}
        >
          {slides.map((slide, i) => {
            const isActive = i === index;
            const isLeaving = !isActive && i === state.previous;
            // What every slide has: its place, whether it is showing, and its name for screen
            // readers ("1 of 3"). A slide that is not showing is out of reach for the keyboard
            // and screen readers.
            const slideClasses = {
              [css.active]: isActive,
              [css.entering]: isActive && state.previous !== null,
              [css.leaving]: isLeaving,
            };
            const slideProps = {
              role: 'group',
              'aria-roledescription': 'slide',
              'aria-label': intl.formatMessage(
                { id: 'HeroDrop.news.slideLabel' },
                { number: i + 1, total: count }
              ),
              ...(isActive ? {} : { 'aria-hidden': 'true', inert: '' }),
            };

            if (slide.intro) {
              return (
                <div
                  key={slide.key}
                  className={classNames(css.slide, css.ink, css.intro, slideClasses)}
                  {...slideProps}
                >
                  <div className={css.introWords}>
                    <h1 className={css.introTitle}>
                      <FormattedMessage id={slide.titleKey} />
                    </h1>
                    {slide.textKey ? (
                      <p className={css.introLine}>
                        <FormattedMessage id={slide.textKey} />
                      </p>
                    ) : null}
                    <ul className={css.introChips} role="list">
                      {heroTrustPoints().map(point => (
                        <li key={point.id} className={css.introChip}>
                          <PerkIcon name={point.icon} size={18} className={css.introChipIcon} />
                          <span>
                            <FormattedMessage
                              id={`HeroDrop.capeswapHero.point.${point.id}`}
                              values={point.values}
                            />
                          </span>
                        </li>
                      ))}
                    </ul>
                    <div className={css.introButtons}>
                      <SellLink className={classNames(css.button, css.introButton)}>
                        <FormattedMessage id="HeroDrop.capeswapHero.startSelling" />
                      </SellLink>
                      <NamedLink
                        name="SearchPage"
                        className={classNames(css.button, css.introButton, css.introBrowse)}
                      >
                        <FormattedMessage
                          id={
                            buyingClosed
                              ? 'HeroDrop.capeswapHero.browse'
                              : 'HeroDrop.capeswapHero.shopNow'
                          }
                        />
                      </NamedLink>
                    </div>
                  </div>
                </div>
              );
            }

            if (slide.announcement) {
              const { title, paragraphs, button } = announcementParts(slide);
              return (
                <div
                  key={slide.key}
                  className={classNames(css.slide, css.announcement, slideClasses)}
                  {...slideProps}
                >
                  <div className={css.announcementWords}>
                    <div className={css.announcementHead}>
                      <h2 className={css.announcementTitle}>{title}</h2>
                      <span className={css.announcementBar} aria-hidden="true" />
                    </div>
                    <div className={css.announcementText}>
                      {paragraphs}
                      {button}
                    </div>
                  </div>
                </div>
              );
            }

            const parts = slide.offer
              ? offerParts()
              : slide.starter
              ? starterParts(slide)
              : consoleParts(slide);
            const { sticker, title, lines = [], text, button } = parts;
            const hasWords = !!(sticker || title || lines.length > 0 || text || button);
            const color = COLORS.includes(slide.color) ? slide.color : DEFAULT_COLOR;
            const picture = slide.picture;
            const variants = picture ? Object.keys(picture.image?.attributes?.variants || {}) : [];
            // The words on the slide say what it is about, so the picture only needs a
            // description when the owner typed one in Console.
            const alt = picture?.alt && picture.alt !== '🖼️' ? picture.alt : '';
            const isFirst = i === 0;

            return (
              <div
                key={slide.key}
                className={classNames(
                  css.slide,
                  picture ? css.withPicture : COLOR_CLASSES[color],
                  slideClasses
                )}
                {...slideProps}
              >
                {picture && variants.length > 0 ? (
                  <ResponsiveImage
                    rootClassName={css.picture}
                    alt={alt}
                    image={picture.image}
                    variants={variants}
                    sizes="100vw"
                    loading={isFirst ? 'eager' : 'lazy'}
                    {...(isFirst && options?.fetchPriority
                      ? { fetchpriority: options.fetchPriority }
                      : {})}
                  />
                ) : null}
                {hasWords ? (
                  <div className={css.shade}>
                    <div className={css.words}>
                      {sticker ? <span className={css.sticker}>{sticker}</span> : null}
                      {title ? <h2 className={css.title}>{title}</h2> : null}
                      {lines.length > 0 || text ? (
                        <div className={css.lines}>
                          {lines.map(line => (
                            <p key={line}>{line}</p>
                          ))}
                          {text}
                        </div>
                      ) : null}
                      {button}
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        {count > 1 ? (
          <>
            <button
              type="button"
              className={classNames(css.arrow, css.arrowPrevious)}
              aria-label={intl.formatMessage({ id: 'HeroDrop.news.previous' })}
              onClick={showPrevious}
            >
              <ArrowIcon direction="previous" />
            </button>
            <button
              type="button"
              className={classNames(css.arrow, css.arrowNext)}
              aria-label={intl.formatMessage({ id: 'HeroDrop.news.next' })}
              onClick={showNext}
            >
              <ArrowIcon direction="next" />
            </button>
          </>
        ) : null}
      </div>

      {count > 1 ? (
        <div className={css.controls}>
          <ul className={css.dots}>
            {slides.map((slide, i) => (
              <li key={slide.key} className={css.dotItem}>
                <button
                  type="button"
                  ref={element => {
                    dotRefs.current[i] = element;
                  }}
                  className={classNames(css.dot, { [css.dotActive]: i === index })}
                  aria-label={intl.formatMessage(
                    { id: 'HeroDrop.news.goToSlide' },
                    { number: i + 1 }
                  )}
                  aria-current={i === index ? 'true' : undefined}
                  onClick={() => show(i, i < index ? 'previous' : 'next')}
                >
                  <span className={css.dotMark} />
                </button>
              </li>
            ))}
          </ul>
          {motionIsOk !== false ? (
            <button
              type="button"
              className={css.pause}
              aria-label={intl.formatMessage({
                id: isStopped ? 'HeroDrop.news.play' : 'HeroDrop.news.pause',
              })}
              onClick={() => setIsStopped(stopped => !stopped)}
            >
              {isStopped ? <PlayIcon /> : <PauseIcon />}
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
};

export default SectionNews;
