import React from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import configCapeSwapTrust from '../../config/configCapeSwapTrust';
import { isBadgeGuideOn, savedSellerTrustOf } from '../../util/capeswapSellerTrust';
import NamedLink from '../NamedLink/NamedLink';

import css from './SellerTrust.module.css';

/**
 * CapeSwap trust rebuild (3-1, 3-4, 1-5): a seller's badges and four numbers, as the server job
 * saved them in their metadata ("sellerTrust"). Every part only reads saved values, and draws
 * nothing for a value that was never saved: nothing is worked out or made up here.
 *
 * Badge names: "HeroDrop.sellerBadges.names.<set>.<badge>" in en.json, with the set picked in
 * configCapeSwapTrust.js (badgeNameSet). The plain meaning is "HeroDrop.sellerBadges.meaning.".
 * Trust badges are drawn with a green mark, so they never look like the paid Premium sticker.
 */

export const ORIGIN_STORY = 'origin-story';

// The small sign in each badge's circle
export const BADGE_SIGNS = {
  'truth-teller': '✓',
  'id-verified': 'ID',
  speedster: '⚡',
  'on-patrol': '◎',
  'fan-favorite': '★',
  'team-up': '↻',
  [ORIGIN_STORY]: '✦',
};

const nameSet = () => configCapeSwapTrust.badgeNameSet || 'original';

export const badgeNameId = id => `HeroDrop.sellerBadges.names.${nameSet()}.${id}`;
export const badgeMeaningId = id => `HeroDrop.sellerBadges.meaning.${id}`;

/**
 * The numbers each badge's rule names, read from the config so the words follow the rules
 */
export const ruleValues = () => {
  const b = configCapeSwapTrust.sellerBadges || {};
  return {
    'truth-teller': { last: b.truthTellerLastSales, min: b.minCompletedSales },
    'id-verified': {},
    speedster: {
      days: b.speedsterMaxBusinessDays,
      last: b.speedsterLastSales,
      min: b.minCompletedSales,
    },
    'on-patrol': { sales: b.onPatrolSales, days: b.onPatrolDays },
    'fan-favorite': { percent: b.fanFavoriteMinPositivePercent, reviews: b.fanFavoriteMinReviews },
    'team-up': { buyers: b.teamUpRepeatBuyers },
  };
};

export const BadgeSign = props => {
  const { id, dim } = props;
  return (
    <span aria-hidden="true" className={classNames(css.sign, { [css.signDim]: dim })}>
      {BADGE_SIGNS[id] || '✓'}
    </span>
  );
};

/**
 * "Member since Feb 2027". The month is read in UTC, so the server and the browser always
 * write the same words.
 */
export const MemberSince = props => {
  const { user, className } = props;
  const intl = useIntl();
  const createdAt = user?.attributes?.createdAt;
  const date = createdAt ? new Date(createdAt) : null;
  if (!date || Number.isNaN(date.getTime())) {
    return null;
  }
  return (
    <span className={className}>
      {intl.formatMessage(
        { id: 'HeroDrop.sellerTrust.memberSince' },
        { date: intl.formatDate(date, { month: 'short', year: 'numeric', timeZone: 'UTC' }) }
      )}
    </span>
  );
};

/**
 * The CapeSwap Guarantee note, for a seller without trust badges yet
 */
export const GuaranteeNote = props => (
  <p className={classNames(css.guarantee, props.className)}>
    <FormattedMessage id="HeroDrop.sellerTrust.guaranteeNote" />
  </p>
);

/**
 * The earned badges: each with its fun name and, in small text, what it means. A new seller
 * (fewer than 5 sales) gets the "New seller" label; a seller without trust badges gets the
 * Guarantee note. Nothing at all while nothing is saved for the seller.
 *
 * @param {Object} props
 * @param {Object} props.user the seller
 * @param {boolean?} props.withGuarantee add the Guarantee note when no badge is earned
 * @param {string?} props.className
 */
export const SellerBadgeRow = props => {
  const { user, withGuarantee = true, className } = props;
  const trust = savedSellerTrustOf(user);
  if (!trust) {
    return null;
  }
  const earned = trust.badges.filter(b => b.earned);
  return (
    <div className={classNames(css.badgeArea, className)}>
      {earned.length > 0 || trust.newSeller ? (
        <ul className={css.badgeRow}>
          {trust.newSeller ? (
            <li className={classNames(css.badge, css.badgeNew)}>
              <BadgeSign id={ORIGIN_STORY} />
              <span className={css.badgeText}>
                <span className={css.badgeName}>
                  <FormattedMessage id={badgeNameId(ORIGIN_STORY)} />
                </span>
                <span className={css.badgeMeaning}>
                  <FormattedMessage id={badgeMeaningId(ORIGIN_STORY)} />
                </span>
              </span>
            </li>
          ) : null}
          {earned.map(badge => (
            <li key={badge.id} className={css.badge}>
              <BadgeSign id={badge.id} />
              <span className={css.badgeText}>
                <span className={css.badgeName}>
                  <FormattedMessage id={badgeNameId(badge.id)} />
                </span>
                <span className={css.badgeMeaning}>
                  <FormattedMessage id={badgeMeaningId(badge.id)} />
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {withGuarantee && earned.length === 0 ? <GuaranteeNote /> : null}
    </div>
  );
};

const NumberTile = props => {
  const { value, label } = props;
  return (
    <li className={css.number}>
      <span className={css.numberValue}>{value}</span>
      <span className={css.numberLabel}>{label}</span>
    </li>
  );
};

/**
 * The four numbers: sales, % positive (last 20 reviews), average days to ship, claims in the
 * last 90 days. A number with nothing behind it yet shows a dash and says why.
 */
export const SellerNumbers = props => {
  const { user, className } = props;
  const intl = useIntl();
  const trust = savedSellerTrustOf(user);
  if (!trust) {
    return null;
  }
  const claimDays = configCapeSwapTrust.sellerNumbers?.claimsDays || 90;
  const msg = (id, values) => intl.formatMessage({ id: `HeroDrop.sellerNumbers.${id}` }, values);
  return (
    <ul className={classNames(css.numbers, className)} aria-label={msg('label')}>
      <NumberTile value={trust.sales} label={msg('sales', { count: trust.sales })} />
      {trust.positivePercent != null ? (
        <NumberTile
          value={`${trust.positivePercent}%`}
          label={msg('positive', { count: trust.positiveOf })}
        />
      ) : (
        <NumberTile value="–" label={msg('noReviews')} />
      )}
      {trust.shipDays != null ? (
        <NumberTile value={msg('shipValue', { days: trust.shipDays })} label={msg('ship')} />
      ) : (
        <NumberTile value="–" label={msg('noShipped')} />
      )}
      <NumberTile
        value={trust.claims90}
        label={msg('claims', { count: trust.claims90, days: claimDays })}
      />
    </ul>
  );
};

/**
 * What a badge not earned yet is missing: "19 of 20 needed", "Not checked yet" ...
 */
const progressText = (intl, badge) => {
  const { note, have, need } = badge;
  const id = `HeroDrop.sellerBadges.progress.${note}`;
  const last = configCapeSwapTrust.sellerBadges?.truthTellerLastSales;
  return note && intl.messages?.[id] ? intl.formatMessage({ id }, { have, need, last }) : null;
};

/**
 * 3-4 "How this seller earned their badges": every badge with its rule. Earned ones say so in
 * green; the others are dimmed and show their progress, from the job's own numbers.
 */
export const SellerBadgeRules = props => {
  const { user, className, headingId = 'seller-badge-rules' } = props;
  const intl = useIntl();
  const trust = savedSellerTrustOf(user);
  if (!trust) {
    return null;
  }
  const values = ruleValues();
  return (
    <section className={classNames(css.rules, className)} aria-labelledby={headingId}>
      <h2 className={css.rulesTitle} id={headingId}>
        <FormattedMessage id="HeroDrop.sellerBadges.rulesTitle" />
      </h2>
      <p className={css.rulesIntro}>
        <FormattedMessage id="HeroDrop.sellerBadges.rulesIntro" />
        {/* 6-1 The badge guide: every badge and rank */}
        {isBadgeGuideOn() ? (
          <>
            {' '}
            <NamedLink name="BadgeGuidePage" className={css.guideLink}>
              <FormattedMessage id="HeroDrop.badgeGuide.link" />
            </NamedLink>
          </>
        ) : null}
      </p>
      <ul className={css.ruleList}>
        {trust.badges.map(badge => {
          const progress = badge.earned ? null : progressText(intl, badge);
          return (
            <li
              key={badge.id}
              className={classNames(css.rule, { [css.ruleNotEarned]: !badge.earned })}
            >
              <BadgeSign id={badge.id} dim={!badge.earned} />
              <div className={css.ruleText}>
                <p className={css.ruleNameRow}>
                  <span className={css.badgeName}>
                    <FormattedMessage id={badgeNameId(badge.id)} />
                  </span>
                  <span className={css.badgeMeaning}>
                    <FormattedMessage id={badgeMeaningId(badge.id)} />
                  </span>
                </p>
                <p className={css.ruleRule}>
                  <FormattedMessage
                    id={`HeroDrop.sellerBadges.rule.${badge.id}`}
                    values={values[badge.id]}
                  />
                </p>
              </div>
              {badge.earned ? (
                <span className={css.earned}>
                  <FormattedMessage id="HeroDrop.sellerBadges.earned" />
                </span>
              ) : (
                <span className={css.progress}>
                  <span className={css.notEarnedHidden}>
                    <FormattedMessage id="HeroDrop.sellerBadges.notEarned" />
                  </span>
                  {progress}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
};
