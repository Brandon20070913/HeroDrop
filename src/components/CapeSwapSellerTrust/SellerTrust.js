import React, { useId, useState } from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import configCapeSwapTrust from '../../config/configCapeSwapTrust';
import configSellerReliability from '../../config/configSellerReliability';
import { isBadgeGuideOn, savedSellerTrustOf } from '../../util/capeswapSellerTrust';
import {
  sellerBadgeMeaningKey,
  sellerBadgeNameKey,
  sellerBadgeRuleKey,
} from '../../util/capeswapSellerBadgesCore';
import { useLaunchBasic } from '../../util/capeswapLaunchBasics';
import { useReliability } from '../../util/capeswapSellerReliability';
import NamedLink from '../NamedLink/NamedLink';

import css from './SellerTrust.module.css';

/**
 * CapeSwap trust rebuild (3-1, 3-4, 1-5): a seller's badges and four numbers, as the server job
 * saved them in their metadata ("sellerTrust"). Every part only reads saved values, and draws
 * nothing for a value that was never saved: nothing is worked out or made up here.
 *
 * Badge names: "HeroDrop.sellerBadges.names.<set>.<badge>" in en.json, with the set picked in
 * configCapeSwapTrust.js (badgeNameSet). The plain meaning is "HeroDrop.sellerBadges.meaning.".
 * The ID badge is the one exception: it is always "ID checked", with no meaning line.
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

// The ID badge is "ID checked" in every case, with no meaning line (null)
export const badgeNameId = id => sellerBadgeNameKey(id, nameSet());
export const badgeMeaningId = id => sellerBadgeMeaningKey(id);

// CapeSwap launch basics, Build 3: the ID badge ("ID checked" in every case) is explained by one
// sentence ("This seller confirmed their identity with our payment partner.") that lives only in
// en.json under ID_CHECKED_SENTENCE_ID. Every place that explains the badge uses that key.
export const ID_BADGE = 'id-verified';
export const ID_CHECKED_NAME_ID = 'HeroDrop.launch.idChecked.name';
export const ID_CHECKED_SENTENCE_ID = 'HeroDrop.launch.idChecked.sentence';

// Fix round 2, fix 4: "sale" has one meaning (a delivered order, never refunded), so the lines
// that read paid or shipped orders say so (the rules: sellerBadgeRuleKey). New keys, so words
// saved in the Console under the old keys can't bring the old sentences back.
// The ID badge's line says "confirmed", as its rule does (owner's choice, Dec 18 2026).
const PROGRESS_IDS = {
  claim: 'HeroDrop.sellerBadges.progress.claimInPaidOrders',
  'no-shipped': 'HeroDrop.sellerBadges.progress.noShippedOrders',
  'not-verified': 'HeroDrop.sellerBadges.progress.idNotConfirmed',
};

/**
 * The words for each seller badge: its name, its plain meaning (null: none, the name says it)
 * and its rule. While Build 3 is on, the ID badge's rule is its one sentence.
 *
 * @returns {{ idChecked: boolean, nameId: Function, meaningId: Function, ruleId: Function }}
 */
export const useBadgeWords = () => {
  const idChecked = useLaunchBasic('idChecked');
  const isIdChecked = id => idChecked && id === ID_BADGE;
  return {
    idChecked,
    nameId: badgeNameId,
    meaningId: badgeMeaningId,
    ruleId: id => (isIdChecked(id) ? ID_CHECKED_SENTENCE_ID : sellerBadgeRuleKey(id)),
  };
};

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
  const words = useBadgeWords();
  const [idOpen, setIdOpen] = useState(false);
  const sentenceId = useId();
  const trust = savedSellerTrustOf(user);
  if (!trust) {
    return null;
  }
  const earned = trust.badges.filter(b => b.earned);
  const idCheckedEarned = words.idChecked && earned.some(b => b.id === ID_BADGE);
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
          {earned.map(badge =>
            words.idChecked && badge.id === ID_BADGE ? (
              // Build 3: "ID checked". Tapping it shows its one sentence under the badges.
              <li key={badge.id} className={css.badgeItem}>
                <button
                  type="button"
                  className={classNames(css.badge, css.badgeButton)}
                  aria-expanded={idOpen}
                  aria-controls={sentenceId}
                  onClick={() => setIdOpen(open => !open)}
                >
                  <BadgeSign id={badge.id} />
                  <span className={css.badgeText}>
                    <span className={css.badgeName}>
                      <FormattedMessage id={ID_CHECKED_NAME_ID} />
                    </span>
                  </span>
                </button>
              </li>
            ) : (
              <li key={badge.id} className={css.badge}>
                <BadgeSign id={badge.id} />
                <span className={css.badgeText}>
                  <span className={css.badgeName}>
                    <FormattedMessage id={badgeNameId(badge.id)} />
                  </span>
                  {badgeMeaningId(badge.id) ? (
                    <span className={css.badgeMeaning}>
                      <FormattedMessage id={badgeMeaningId(badge.id)} />
                    </span>
                  ) : null}
                </span>
              </li>
            )
          )}
        </ul>
      ) : null}
      {idCheckedEarned ? (
        <p id={sentenceId} className={css.idCheckedSentence} hidden={!idOpen}>
          <FormattedMessage id={ID_CHECKED_SENTENCE_ID} />
        </p>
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
 * Fix round 3: "avg. to ship" needs at least one sale and one shipped order behind it. A seller
 * with no sales yet (for example one whose only shipped order was refunded) shows a dash and
 * "no shipped sales yet", never "0 days".
 */
const hasShippedSales = trust =>
  trust.shipDays != null && trust.sales > 0 && trust.shipOrders !== 0;

/**
 * The four numbers: sales, % positive (last 20 reviews), average days to ship, claims in the
 * last 90 days. A number with nothing behind it yet shows a dash and says why.
 *
 * Seller reliability, Build 1: while it is switched on, a fifth number, late orders in the last
 * 90 days, once the seller has been counted.
 */
export const SellerNumbers = props => {
  const { user, className } = props;
  const intl = useIntl();
  const lateOn = useReliability('lateShipping');
  const trust = savedSellerTrustOf(user);
  if (!trust) {
    return null;
  }
  const claimDays = configCapeSwapTrust.sellerNumbers?.claimsDays || 90;
  const lateDays = configSellerReliability.lateShipping?.windowDays || 90;
  const showLate = lateOn && trust.late90 != null;
  const msg = (id, values) => intl.formatMessage({ id: `HeroDrop.sellerNumbers.${id}` }, values);
  return (
    <ul
      className={classNames(css.numbers, { [css.numbersFive]: showLate }, className)}
      aria-label={msg('label')}
    >
      <NumberTile value={trust.sales} label={msg('sales', { count: trust.sales })} />
      {trust.positivePercent != null ? (
        <NumberTile
          value={`${trust.positivePercent}%`}
          label={msg('positive', { count: trust.positiveOf })}
        />
      ) : (
        <NumberTile value="–" label={msg('noReviews')} />
      )}
      {hasShippedSales(trust) ? (
        <NumberTile value={msg('shipValue', { days: trust.shipDays })} label={msg('ship')} />
      ) : (
        <NumberTile value="–" label={msg('noShippedOrders')} />
      )}
      <NumberTile
        value={trust.claims90}
        label={msg('claims', { count: trust.claims90, days: claimDays })}
      />
      {showLate ? (
        <NumberTile
          value={trust.late90}
          label={msg('late', { count: trust.late90, days: lateDays })}
        />
      ) : null}
    </ul>
  );
};

/**
 * What a badge not earned yet is missing: "19 of 20 needed", "Not checked yet" ...
 */
const progressText = (intl, badge) => {
  const { note, have, need } = badge;
  const id = PROGRESS_IDS[note] || `HeroDrop.sellerBadges.progress.${note}`;
  const last = configCapeSwapTrust.sellerBadges?.truthTellerLastSales;
  return note && intl.messages?.[id] ? intl.formatMessage({ id }, { have, need, last }) : null;
};

/**
 * 3-4 "How this seller earned their badges": each badge with its rule. Earned ones say so in
 * green. Only the seller (showProgress) also sees the badges not earned yet, dimmed, with their
 * progress from the job's own numbers; visitors see the earned badges only, and nothing when
 * there are none (Rival Radar fixes: a seller's progress is theirs alone).
 *
 * @param {Object} props
 * @param {Object} props.user the seller
 * @param {boolean?} props.showProgress the seller looking at their own profile (after mount)
 * @param {string?} props.className
 * @param {string?} props.headingId
 */
export const SellerBadgeRules = props => {
  const { user, className, headingId = 'seller-badge-rules', showProgress = false } = props;
  const intl = useIntl();
  const words = useBadgeWords();
  const trust = savedSellerTrustOf(user);
  const shown = trust ? trust.badges.filter(b => showProgress || b.earned) : [];
  if (shown.length === 0) {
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
        {shown.map(badge => {
          // Build 3: nothing is said about a seller's payout setup that isn't finished
          const quiet = words.idChecked && badge.id === ID_BADGE;
          const progress = badge.earned || quiet ? null : progressText(intl, badge);
          const meaningId = words.meaningId(badge.id);
          return (
            <li
              key={badge.id}
              className={classNames(css.rule, { [css.ruleNotEarned]: !badge.earned })}
            >
              <BadgeSign id={badge.id} dim={!badge.earned} />
              <div className={css.ruleText}>
                <p className={css.ruleNameRow}>
                  <span className={css.badgeName}>
                    <FormattedMessage id={words.nameId(badge.id)} />
                  </span>
                  {meaningId ? (
                    <span className={css.badgeMeaning}>
                      <FormattedMessage id={meaningId} />
                    </span>
                  ) : null}
                </p>
                <p className={css.ruleRule}>
                  <FormattedMessage id={words.ruleId(badge.id)} values={values[badge.id]} />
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
