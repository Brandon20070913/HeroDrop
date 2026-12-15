import React, { useCallback, useEffect, useRef, useState } from 'react';
import classNames from 'classnames';
import { Link } from 'react-router-dom';

import { useIntl } from '../../../../util/reactIntl';

import css from './HomeSectionParts.module.css';
import { forwardSign, scrolledFromStart } from '../../../../util/capeswapDirection';

/**
 * CapeSwap home sections: the parts the new home page sections share.
 *
 * - HomeHeading: the big centered uppercase title, an optional line under it, and the two
 *   small square arrows at the right of a carousel's title row.
 * - useCarousel: makes the arrows move a row of cards one screen at a time, and knows when
 *   the row is at its start or end. The row itself scrolls sideways with a finger or a
 *   trackpad; the arrows are hidden on touch screens.
 * - SeeAllButton: the solid red "SEE ALL" button under a carousel.
 */

// The visitor asked their system for less motion: no smooth scrolling
const prefersReducedMotion = () => {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch (e) {
    return false;
  }
};

/**
 * A row of cards that scrolls sideways, moved by two arrow buttons.
 *
 * @param {number} itemCount how many cards are in the row (the arrows are checked again when it changes)
 * @returns {{ trackRef, canGoBack, canGoForward, isScrollable, goBack, goForward }}
 */
export const useCarousel = itemCount => {
  const trackRef = useRef(null);
  // The server cannot measure the row, so the arrows start as "row at its start"
  const [state, setState] = useState({ canGoBack: false, canGoForward: true, isScrollable: true });

  const measure = useCallback(() => {
    const track = trackRef.current;
    if (!track) {
      return;
    }
    const { clientWidth, scrollWidth } = track;
    // New 12 (7): on a right-to-left page scrollLeft counts down from 0; this counts up
    const scrolled = scrolledFromStart(track);
    const next = {
      canGoBack: scrolled > 4,
      canGoForward: scrolled + clientWidth < scrollWidth - 4,
      isScrollable: scrollWidth > clientWidth + 4,
    };
    setState(prev =>
      prev.canGoBack === next.canGoBack &&
      prev.canGoForward === next.canGoForward &&
      prev.isScrollable === next.isScrollable
        ? prev
        : next
    );
  }, []);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) {
      return undefined;
    }
    measure();
    track.addEventListener('scroll', measure, { passive: true });
    let observer = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(track);
    } else {
      window.addEventListener('resize', measure);
    }
    return () => {
      track.removeEventListener('scroll', measure);
      if (observer) {
        observer.disconnect();
      } else {
        window.removeEventListener('resize', measure);
      }
    };
  }, [itemCount, measure]);

  const move = direction => {
    const track = trackRef.current;
    if (!track) {
      return;
    }
    track.scrollBy({
      // New 12 (7): forward is to the left on a right-to-left page
      left: direction * forwardSign(track) * track.clientWidth,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  };

  return { trackRef, ...state, goBack: () => move(-1), goForward: () => move(1) };
};

const Chevron = ({ direction }) => (
  <svg
    className={css.arrowIcon}
    width="16"
    height="16"
    viewBox="0 0 16 16"
    aria-hidden="true"
    focusable="false"
  >
    <path d={direction === 'back' ? 'M10 3 5 8l5 5' : 'M6 3l5 5-5 5'} />
  </svg>
);

/**
 * The two small square arrow buttons of a carousel.
 *
 * @param {Object} props
 * @param {Object} props.carousel what useCarousel returned
 * @param {string} props.label the section's name, for the buttons' spoken labels
 * @param {string} props.controlsId the id of the row the arrows move
 */
export const CarouselArrows = props => {
  const { carousel, label, controlsId } = props;
  const intl = useIntl();
  if (!carousel.isScrollable) {
    return null;
  }
  return (
    <div className={css.arrows}>
      <button
        type="button"
        className={css.arrow}
        onClick={carousel.goBack}
        disabled={!carousel.canGoBack}
        aria-controls={controlsId}
        aria-label={intl.formatMessage(
          { id: 'HeroDrop.homeSections.carousel.back' },
          { section: label }
        )}
      >
        <Chevron direction="back" />
      </button>
      <button
        type="button"
        className={css.arrow}
        onClick={carousel.goForward}
        disabled={!carousel.canGoForward}
        aria-controls={controlsId}
        aria-label={intl.formatMessage(
          { id: 'HeroDrop.homeSections.carousel.forward' },
          { section: label }
        )}
      >
        <Chevron direction="forward" />
      </button>
    </div>
  );
};

/**
 * The big centered uppercase section title, with an optional line under it. A carousel puts
 * its arrows at the right of the title row.
 *
 * @param {Object} props
 * @param {string} props.titleId the id the section's aria-labelledby points at
 * @param {ReactNode} props.title the title
 * @param {ReactNode?} props.subtitle the line under the title
 * @param {ReactNode?} props.arrows the carousel's arrows
 * @param {boolean?} props.onDark white words, for a dark band
 * @param {string?} props.className more style rules
 */
export const HomeHeading = props => {
  const { titleId, title, subtitle, arrows, onDark = false, className } = props;
  return (
    <div className={classNames(css.heading, { [css.headingOnDark]: onDark }, className)}>
      <div className={css.headingRow}>
        <span className={css.headingSpacer} aria-hidden="true" />
        <h2 id={titleId} className={css.title}>
          {title}
        </h2>
        <div className={css.headingSide}>{arrows}</div>
      </div>
      {subtitle ? <p className={css.subtitle}>{subtitle}</p> : null}
    </div>
  );
};

/**
 * The solid red "SEE ALL" button, centered under a carousel.
 *
 * @param {Object} props
 * @param {string} props.to the page it opens, like "/s?sort=createdAt"
 * @param {ReactNode} props.children the words
 * @param {string?} props.ariaLabel a fuller spoken label, like "See all fresh drops"
 */
export const SeeAllButton = props => {
  const { to, children, ariaLabel, className } = props;
  return (
    <div className={classNames(css.seeAllRow, className)}>
      <Link className={css.seeAll} to={to} aria-label={ariaLabel}>
        {children}
      </Link>
    </div>
  );
};

export { css as homeSectionCss };
