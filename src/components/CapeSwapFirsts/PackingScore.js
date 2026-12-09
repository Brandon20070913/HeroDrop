import React, { useState } from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { firstsFetch, useFirst } from '../../util/capeswapFirsts';
import { PACKING_CHIPS, packingBadgeOf, packingStateOf } from '../../util/capeswapPackingScoreCore';

import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap Packing Score (15).
 *
 * - PackingScore: on the buyer's order page, once a shipped order is received (or 2 days after
 *   it was marked delivered): "How was the packing?" with 1 to 5 boxes, one tap, and the
 *   optional chips. Changeable for 7 days. Saved by POST /api/firsts/packing.
 * - PackingBadge: next to the seller's Trusted Seller seal, from 3 ratings: "Packs like a pro ·
 *   4.9" (4.5 or more) or "Packing 4.1 (12 ratings)".
 *
 * Nothing shows while the feature is switched off.
 */

const SCORES = [1, 2, 3, 4, 5];

const BoxIcon = ({ className, filled }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    width="28"
    height="28"
    fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z" />
    <path
      d="M3.5 7.5 12 12l8.5-4.5M12 12v9"
      fill="none"
      stroke={filled ? 'var(--colorWhite)' : 'currentColor'}
    />
  </svg>
);

const dayOf = (intl, iso) =>
  iso ? intl.formatDate(new Date(iso), { weekday: 'short', month: 'short', day: 'numeric' }) : '';

/**
 * @component
 * @param {Object} props
 * @param {string} props.transactionId
 * @param {'customer'|'provider'} props.transactionRole
 * @param {Array<Object>} props.transitions the order's transitions
 * @param {string?} props.deliveryMethod
 * @param {Object?} props.metadata the order's metadata (packingScore)
 * @returns {JSX.Element|null}
 */
export const PackingScore = props => {
  const { transactionId, transactionRole, transitions = [], deliveryMethod, metadata } = props;
  const intl = useIntl();
  const isOn = useFirst('packingScore');
  const [saved, setSaved] = useState(metadata?.packingScore || null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  if (!isOn || transactionRole !== 'customer' || !transactionId) {
    return null;
  }
  const lastTransition = transitions[transitions.length - 1]?.transition;
  const state = packingStateOf({
    lastTransition,
    transitions,
    deliveryMethod,
    saved,
    now: Date.now(),
  });
  if (state.status === 'none') {
    return null;
  }
  const score = state.saved?.score || null;
  const chips = state.saved?.chips || [];
  const canChange = state.status === 'open';

  const send = (nextScore, nextChips) => {
    setBusy(true);
    setFailed(false);
    firstsFetch('/api/firsts/packing', {
      transactionId,
      score: nextScore,
      chips: nextChips,
    }).then(answer => {
      setBusy(false);
      if (answer.ok && answer.packingScore) {
        setSaved(answer.packingScore);
      } else {
        setFailed(true);
      }
    });
  };
  const toggleChip = chip =>
    send(score, chips.includes(chip) ? chips.filter(c => c !== chip) : [...chips, chip]);

  const titleId = `packing-${transactionId}`;
  return (
    <section className={css.packing} aria-labelledby={titleId}>
      <h2 className={css.checkoutCardTitle} id={titleId}>
        <FormattedMessage id="HeroDrop.firsts.packing.title" />
      </h2>
      <div
        className={css.packingBoxes}
        role="group"
        aria-label={intl.formatMessage({ id: 'HeroDrop.firsts.packing.boxesLabel' })}
      >
        {SCORES.map(n => (
          <button
            key={n}
            type="button"
            className={css.packingBox}
            aria-pressed={score === n}
            aria-label={intl.formatMessage(
              { id: 'HeroDrop.firsts.packing.boxLabel' },
              { count: n }
            )}
            disabled={!canChange || busy}
            onClick={() => send(n, chips)}
          >
            <BoxIcon className={css.packingBoxIcon} filled={!!score && n <= score} />
          </button>
        ))}
      </div>
      {score ? (
        <div
          className={css.packingChips}
          role="group"
          aria-label={intl.formatMessage({ id: 'HeroDrop.firsts.packing.chipsLabel' })}
        >
          {PACKING_CHIPS.filter(chip => canChange || chips.includes(chip)).map(chip => (
            <button
              key={chip}
              type="button"
              className={classNames(css.packingChip, {
                [css.packingChipOn]: chips.includes(chip),
              })}
              aria-pressed={chips.includes(chip)}
              disabled={!canChange || busy}
              onClick={() => toggleChip(chip)}
            >
              <FormattedMessage id={`HeroDrop.firsts.packing.chip.${chip}`} />
            </button>
          ))}
        </div>
      ) : null}
      {failed ? (
        <p className={css.requestError} role="alert">
          <FormattedMessage id="HeroDrop.firsts.packing.failed" />
        </p>
      ) : score ? (
        <p className={css.checkoutHint} role="status">
          {canChange ? (
            <FormattedMessage
              id="HeroDrop.firsts.packing.saved"
              values={{ day: dayOf(intl, state.changeUntil) }}
            />
          ) : (
            <FormattedMessage id="HeroDrop.firsts.packing.locked" values={{ score }} />
          )}
        </p>
      ) : null}
    </section>
  );
};

/**
 * @component
 * @param {Object} props
 * @param {Object} props.user the seller (their profile metadata.packingScore)
 * @param {string} [props.className]
 * @returns {JSX.Element|null}
 */
export const PackingBadge = props => {
  const { user, className } = props;
  const isOn = useFirst('packingScore');
  const badge = packingBadgeOf(user?.attributes?.profile?.metadata?.packingScore);
  if (!isOn || !badge) {
    return null;
  }
  return (
    <span className={classNames(css.packingBadge, className)}>
      <BoxIcon className={css.packingBadgeIcon} filled={badge.pro} />
      <FormattedMessage
        id={badge.pro ? 'HeroDrop.firsts.packing.badgePro' : 'HeroDrop.firsts.packing.badge'}
        values={{ average: badge.average, count: badge.count }}
      />
    </span>
  );
};

export default PackingScore;
