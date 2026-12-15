import React, { useState } from 'react';
import classNames from 'classnames';

import { useIntl } from '../../util/reactIntl';
import { formatMoneyShort } from '../../util/currency';
import { types as sdkTypes } from '../../util/sdkLoader';
import {
  BADGE_DRAWINGS,
  badgeDrawingOfStyle,
  badgeStylesOf,
  getBadgeStyle,
} from '../../util/heroDropBadges';
import { QUALIFYING_SALE_MIN_CENTS, badgeProgressOf } from '../../util/capeswapSellerStats';

import capeDrawing from '../../assets/badges/badge-cape.svg';
import jetDrawing from '../../assets/badges/badge-jet.svg';
import aceDrawing from '../../assets/badges/badge-ace.svg';
import botDrawing from '../../assets/badges/badge-bot.svg';
import sparkDrawing from '../../assets/badges/badge-spark.svg';
import ninjaDrawing from '../../assets/badges/badge-ninja.svg';

import css from './BadgeCard.module.css';

// The six original CapeSwap mini heroes
const DRAWINGS = {
  cape: capeDrawing,
  jet: jetDrawing,
  ace: aceDrawing,
  bot: botDrawing,
  spark: sparkDrawing,
  ninja: ninjaDrawing,
};

/**
 * CapeSwap: the badge card on the owner's own profile (reference/collection.html, second
 * section). Only the owner sees it.
 *
 * - Earned (10 or more successful sales): the big badge, "You earned it. Pick your mini hero."
 *   and the six badge styles (configHeroDrop.js, badgeDrawings), each with its mini hero
 *   drawing. The chosen one has a dark ring. A click saves the choice.
 * - Not earned yet: a progress card, "7 of 10 successful sales to your Trusted Seller badge."
 *
 * @component
 * @param {Object} props
 * @param {Object} props.user the owner
 * @param {Function} props.onPick (style) => Promise, saves the chosen badge style ID
 * @returns {JSX.Element}
 */
const BadgeCard = props => {
  const { user, onPick } = props;
  const intl = useIntl();
  const { earned, sales, needed } = badgeProgressOf(user);
  const savedStyle = getBadgeStyle(user);
  const [picked, setPicked] = useState(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const current = picked || savedStyle;
  const styleName = intl.formatMessage({ id: `HeroDrop.badge.style.${current}` });

  if (!earned) {
    const done = Number.isInteger(sales) ? Math.min(sales, needed) : 0;
    return (
      <section className={css.root} aria-labelledby="badge-title">
        <div className={css.intro}>
          <img className={css.bigBadgeMuted} src={capeDrawing} alt="" width="108" height="108" />
          <div className={css.introText}>
            <span className={css.label}>
              {intl.formatMessage({ id: 'HeroDrop.profile.badge.progressLabel' })}
            </span>
            <h2 className={css.title} id="badge-title">
              {Number.isInteger(sales)
                ? intl.formatMessage(
                    { id: 'HeroDrop.profile.badge.progressTitle' },
                    { sales: done, needed }
                  )
                : intl.formatMessage(
                    { id: 'HeroDrop.profile.badge.progressTitleNoCount' },
                    { needed }
                  )}
            </h2>
            <p className={css.body}>
              {intl.formatMessage(
                { id: 'HeroDrop.profile.badge.progressText' },
                {
                  needed,
                  amount: formatMoneyShort(
                    intl,
                    new sdkTypes.Money(QUALIFYING_SALE_MIN_CENTS, 'USD')
                  ),
                }
              )}
            </p>
          </div>
        </div>
        <div className={css.meter}>
          <div
            className={css.steps}
            role="img"
            aria-label={intl.formatMessage(
              { id: 'HeroDrop.profile.badge.progressAria' },
              { sales: done, needed }
            )}
          >
            {Array.from({ length: needed }, (_, i) => (
              <span key={i} className={classNames(css.step, { [css.stepDone]: i < done })} />
            ))}
          </div>
          <div className={css.heroes} aria-hidden="true">
            {BADGE_DRAWINGS.map(style => (
              <img key={style} src={DRAWINGS[style]} alt="" width="40" height="40" />
            ))}
          </div>
        </div>
      </section>
    );
  }

  const handlePick = style => {
    if (style === current) {
      return;
    }
    setPicked(style);
    setSaveFailed(false);
    onPick(style).catch(() => {
      setPicked(null);
      setSaveFailed(true);
    });
  };

  return (
    <section className={css.root} aria-labelledby="badge-title">
      <div className={css.intro}>
        <img
          className={css.bigBadge}
          src={DRAWINGS[badgeDrawingOfStyle(current)]}
          alt=""
          width="108"
          height="108"
        />
        <div className={css.introText}>
          <span className={css.label}>
            {intl.formatMessage({ id: 'HeroDrop.profile.badge.label' }, { style: styleName })}
          </span>
          <h2 className={css.title} id="badge-title">
            {intl.formatMessage({ id: 'HeroDrop.profile.badge.earnedTitle' })}
          </h2>
          <p className={css.body}>
            {Number.isInteger(sales)
              ? intl.formatMessage({ id: 'HeroDrop.profile.badge.earnedText' }, { needed, sales })
              : intl.formatMessage({ id: 'HeroDrop.profile.badge.earnedTextNoCount' }, { needed })}
          </p>
          {saveFailed ? (
            <p className={css.error} role="alert">
              {intl.formatMessage({ id: 'HeroDrop.profile.badge.saveFailed' })}
            </p>
          ) : null}
        </div>
      </div>
      <div
        className={css.picker}
        role="group"
        aria-label={intl.formatMessage({ id: 'HeroDrop.profile.badge.pickerLabel' })}
      >
        {badgeStylesOf().map(style => (
          <button
            key={style}
            type="button"
            className={classNames(css.choice, { [css.choiceSelected]: style === current })}
            aria-pressed={style === current}
            onClick={() => handlePick(style)}
          >
            <img src={DRAWINGS[badgeDrawingOfStyle(style)]} alt="" width="54" height="54" />
            {intl.formatMessage({ id: `HeroDrop.badge.style.${style}` })}
          </button>
        ))}
      </div>
    </section>
  );
};

export default BadgeCard;
