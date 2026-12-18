import React, { useEffect, useRef, useState } from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { createSlug } from '../../util/urlHelpers';
import * as core from '../../util/capeswapOffersCore';
import {
  answerOffer,
  centsOfText,
  checkOffer,
  formatCents,
  makeOffer,
  timeLeftOf,
  timeLeftText,
  useOffersAutopayOn,
} from '../../util/capeswapOffers';
import { formatMoney } from '../../util/currency';

import { NamedLink } from '../../components';

import AutopayChoice from './AutopayChoice';
import { problemText } from './problems';
import css from './CapeSwapOffers.module.css';

const ENDED_KEYS = {
  [core.STATES.DECLINED]: 'declined',
  [core.STATES.WITHDRAWN]: 'withdrawn',
  [core.STATES.EXPIRED]: 'expired',
  [core.STATES.CLOSED]: 'closed',
  [core.STATES.HOLD_EXPIRED]: 'holdExpired',
};

const roleKey = role => (role === core.PROVIDER ? 'Seller' : 'Buyer');

// Build 6B: why the automatic payment did not go through. The buyer hears when it was the saved
// address (gone, needing a state or a 5-digit ZIP code, or a place the item doesn't ship to):
// the card was never tried then.
const autopayFailedKey = (failed, role) =>
  role !== core.PROVIDER && failed.reason === 'address'
    ? 'HeroDrop.offers.autopay.failedBuyerAddress'
    : `HeroDrop.offers.autopay.failed${roleKey(role)}`;

/**
 * The words for an offer that ended, for the person looking: the seller is never thanked for
 * the offer, and the one who declined or withdrew reads "You ...".
 */
const endedId = (lastTransition, state, role) => {
  const isSeller = role === core.PROVIDER;
  const ended = ENDED_KEYS[state] || 'closed';
  const step = `${lastTransition || ''}`;
  if (ended === 'holdExpired') {
    return `HeroDrop.offers.ended.holdExpired${roleKey(role)}`;
  }
  if (ended === 'declined') {
    // The buyer said no to the seller's counter
    if (step.startsWith('transition/decline-counter-')) {
      return isSeller
        ? 'HeroDrop.offers.ended.declinedCounterSeller'
        : 'HeroDrop.offers.ended.declinedCounterBuyer';
    }
    if (isSeller) {
      // The seller's "Decline right away below" amount, or the seller's own tap
      return step.endsWith('-auto-decline')
        ? 'HeroDrop.offers.ended.declinedAutoSeller'
        : 'HeroDrop.offers.ended.declinedSeller';
    }
    return 'HeroDrop.offers.ended.declined';
  }
  if (ended === 'withdrawn' && !isSeller) {
    return 'HeroDrop.offers.ended.withdrawnBuyer';
  }
  if (ended === 'closed' && isSeller) {
    return 'HeroDrop.offers.ended.closedSeller';
  }
  return `HeroDrop.offers.ended.${ended}`;
};

/**
 * The words for where an offer stands, for the person looking.
 */
const statusId = (standing, role, lastTransition) => {
  if (standing.onHold) {
    return `HeroDrop.offers.status.hold${roleKey(role)}`;
  }
  if (standing.open) {
    const whose = standing.turn === core.PROVIDER ? 'sellerTurn' : 'buyerTurn';
    return `HeroDrop.offers.status.${whose}${roleKey(role)}`;
  }
  return endedId(lastTransition, standing.state, role);
};

/**
 * CapeSwap offers (Build 6, OFFERS): one offer on the Inbox's Offers tab.
 *
 * It shows the item, the amount on the table, whose turn it is and the time left, and the
 * answers the person can give with one tap: Accept, Counter and Decline for the seller;
 * Accept, Counter and Decline (after a counter), Withdraw or Pay now for the buyer. Amounts
 * only: there is no message field, and no name of the other side.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.tx the order with its listing
 * @param {'customer'|'provider'} props.role who is looking
 * @param {number|null} props.now for the countdown (null until the page is in the browser)
 * @param {Function} props.onChanged called after an answer went through (to load the list
 *   again), with the server's answer
 * @returns {JSX.Element|null}
 *
 * Build 6B (OFFERS_AUTOPAY): a seller reads "Pays instantly if you accept" on an offer whose
 * buyer chose to pay automatically; the buyer can tick that box with their next offer; and
 * both read it when the card could not be charged.
 */
export const OfferRow = props => {
  const { tx, role, now, onChanged } = props;
  const intl = useIntl();
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [countering, setCountering] = useState(false);
  const [text, setText] = useState('');
  // Build 6B: what the buyer has saved for paying automatically, asked when they open the
  // form for their next offer
  const autopayOn = useOffersAutopayOn();
  const [autopayInfo, setAutopayInfo] = useState(null);
  const [autopayTicked, setAutopayTicked] = useState(false);
  // After this person's own answer went through, the new status line gets the focus, so a
  // keyboard or screen reader user hears what happened instead of landing at the page's top
  const statusRef = useRef(null);
  const [answered, setAnswered] = useState(false);

  const attributes = tx?.attributes || {};
  const lastStep = attributes.lastTransition;
  useEffect(() => {
    if (answered && statusRef.current) {
      statusRef.current.focus();
      setAnswered(false);
    }
  }, [answered, lastStep]);
  const standing = core.standingOf(attributes.lastTransition);
  const listing = tx?.listing;
  const listingId = listing?.id?.uuid || null;
  const note = core.offerNoteOf(attributes.metadata);
  const asksAutopay =
    countering &&
    !!standing &&
    role === core.CUSTOMER &&
    autopayOn &&
    note.autopayOk &&
    !!listingId;
  useEffect(() => {
    if (!asksAutopay) {
      setAutopayInfo(null);
      setAutopayTicked(false);
      return undefined;
    }
    let active = true;
    checkOffer(listingId).then(answer => {
      if (active) {
        setAutopayInfo(
          answer?.autopay ? { info: answer.autopay, shippingInCents: answer.shippingInCents } : null
        );
      }
    });
    return () => {
      active = false;
    };
  }, [asksAutopay, listingId]);

  if (!standing) {
    return null;
  }
  const txId = tx.id.uuid;
  const title = listing?.attributes?.title || '';
  const deleted = !!listing?.attributes?.deleted;
  const last = core.lastAmountOf(note);
  // Build 6B: the buyer's choice counts while their own amount is on the table
  const autopayChoice = autopayOn && standing.turn === core.PROVIDER ? core.autopayOf(note) : null;
  const autopayFailed = standing.onHold ? note.autopayFailed : null;
  const money = cents => formatCents(intl, cents);
  const left = standing.open
    ? timeLeftOf(core.deadlineOf(tx), now, core.clockLengthOf(standing))
    : null;
  // Once the time is up, Sharetribe ends the offer within a minute or so: no buttons meanwhile
  const actions = now == null || left?.over ? [] : core.actionsFor(attributes.lastTransition, role);
  const priceInCents =
    listing?.attributes?.price?.currency === 'USD' ? listing.attributes.price.amount : null;
  const image = listing?.images?.[0]?.attributes?.variants?.['square-small']?.url || null;
  const shownAmount = note.acceptedInCents || last?.inCents || null;
  // What the order comes to at the amount on the table: the server's own price lines
  const total = role === core.PROVIDER ? attributes.payoutTotal : attributes.payinTotal;

  const run = (name, call) => {
    setBusy(name);
    setError(null);
    call.then(answer => {
      setBusy(null);
      if (answer?.ok) {
        setCountering(false);
        setText('');
        setAnswered(true);
        onChanged(answer);
      } else {
        setError({ code: answer?.error || 'failed', minInCents: answer?.minInCents });
        // Someone else moved first (it was answered, or it ran out): show what is true now
        if (answer?.error === 'moved-on') {
          onChanged();
        }
      }
    });
  };
  const answer = action => run(action, answerOffer({ transactionId: txId, action }));

  const counterInCents = centsOfText(text);
  const typed = text.trim().length > 0;
  const counterProblem = !typed
    ? null
    : role === core.PROVIDER
    ? core.counterProblem({
        amountInCents: counterInCents,
        priceInCents,
        offerInCents: core.lastAmountBy(note, core.CUSTOMER)?.inCents,
      })
    : core.nextOfferProblem({
        amountInCents: counterInCents,
        priceInCents,
        minPercent: core.minPercentOf({}),
        ownInCents: core.lastAmountBy(note, core.CUSTOMER)?.inCents,
        counterInCents: core.lastAmountBy(note, core.PROVIDER)?.inCents,
      });
  const canCounter = typed && !counterProblem && !busy;
  const wantsAutopay = autopayTicked && autopayInfo?.info?.ready === true;
  // Build 6B: the total shown in the box; the charge is never more than that
  const autopayTotalInCents =
    counterInCents && !counterProblem && Number.isInteger(autopayInfo?.shippingInCents)
      ? counterInCents + autopayInfo.shippingInCents
      : null;
  const sendCounter = e => {
    e.preventDefault();
    if (!canCounter) {
      return;
    }
    run(
      'counter',
      role === core.PROVIDER
        ? answerOffer({ transactionId: txId, action: 'counter', amountInCents: counterInCents })
        : makeOffer({
            transactionId: txId,
            amountInCents: counterInCents,
            ...(wantsAutopay
              ? {
                  autopay: true,
                  ...(autopayTotalInCents ? { seenTotalInCents: autopayTotalInCents } : {}),
                }
              : {}),
          })
    );
  };
  const problemValues = {
    min: money(error?.minInCents || core.minOfferInCents(priceInCents, core.minPercentOf({}))),
    price: money(priceInCents),
  };
  const inputId = `CapeSwapOfferRow.counter.${txId}`;
  const problemId = `${inputId}.problem`;

  const button = (action, primary) => (
    <button
      key={action}
      type="button"
      className={classNames(css.action, { [css.actionPrimary]: primary })}
      disabled={!!busy}
      onClick={action === 'counter' ? () => setCountering(true) : () => answer(action)}
    >
      <FormattedMessage
        id={busy === action ? 'HeroDrop.offers.action.working' : `HeroDrop.offers.action.${action}`}
      />
    </button>
  );

  return (
    <li className={classNames(css.row, { [css.rowEnded]: !standing.open })}>
      <div className={css.rowTop}>
        {image ? (
          <img className={css.thumb} src={image} alt="" width="64" height="64" />
        ) : (
          <div className={css.thumb} aria-hidden="true" />
        )}
        <div className={css.rowMain}>
          {listing?.id && !deleted ? (
            <NamedLink
              className={css.rowTitle}
              name="ListingPage"
              params={{ id: listing.id.uuid, slug: createSlug(title) }}
            >
              {title}
            </NamedLink>
          ) : (
            <p className={css.rowTitle}>
              <FormattedMessage id="HeroDrop.offers.row.itemGone" />
            </p>
          )}
          <p className={css.rowRole}>
            <FormattedMessage
              id={`HeroDrop.offers.row.as${roleKey(role)}`}
              values={{ price: priceInCents ? money(priceInCents) : '' }}
            />
          </p>
          {shownAmount ? <p className={css.rowAmount}>{money(shownAmount)}</p> : null}
        </div>
      </div>

      <p className={css.rowStatus} ref={statusRef} tabIndex={-1}>
        <FormattedMessage
          id={statusId(standing, role, attributes.lastTransition)}
          values={{ amount: shownAmount ? money(shownAmount) : '' }}
        />
      </p>
      {left ? <p className={css.countdown}>{timeLeftText(intl, left)}</p> : null}
      {autopayChoice && role === core.PROVIDER ? (
        <>
          <p className={css.autopayBadge}>
            <FormattedMessage id="HeroDrop.offers.autopay.sellerBadge" />
          </p>
          <p className={css.history}>
            <FormattedMessage id="HeroDrop.offers.autopay.sellerHint" />
          </p>
        </>
      ) : null}
      {autopayChoice && role === core.CUSTOMER ? (
        <p className={css.history}>
          <FormattedMessage
            id="HeroDrop.offers.autopay.buyerOn"
            values={{ total: money(autopayChoice.maxTotalInCents) }}
          />
        </p>
      ) : null}
      {autopayFailed ? (
        <p className={css.autopayFailed}>
          <FormattedMessage id={autopayFailedKey(autopayFailed, role)} />
        </p>
      ) : null}
      {standing.open && total ? (
        <p className={css.history}>
          <FormattedMessage
            id={`HeroDrop.offers.row.total${roleKey(role)}`}
            values={{ total: formatMoney(intl, total) }}
          />
        </p>
      ) : null}
      {note.amounts.length > 1 ? (
        <p className={css.history}>
          <FormattedMessage
            id="HeroDrop.offers.row.history"
            values={{
              amounts: note.amounts
                .map(a =>
                  intl.formatMessage(
                    { id: `HeroDrop.offers.row.by${roleKey(a.by)}` },
                    { amount: money(a.inCents) }
                  )
                )
                .join(' › '),
            }}
          />
        </p>
      ) : null}

      {actions.includes('pay') ? (
        <div className={css.actions}>
          <NamedLink
            className={classNames(css.action, css.actionPrimary)}
            name="OrderDetailsPage"
            params={{ id: txId }}
          >
            <FormattedMessage id="HeroDrop.offers.payNow" />
          </NamedLink>
        </div>
      ) : actions.length > 0 && !countering ? (
        <div className={classNames(css.actions, { [css.actionsThree]: actions.length === 3 })}>
          {actions.map(action => button(action, action === 'accept'))}
        </div>
      ) : null}

      {countering && actions.includes('counter') ? (
        <form className={css.counterForm} onSubmit={sendCounter} noValidate>
          <label className={css.label} htmlFor={inputId}>
            <FormattedMessage id={`HeroDrop.offers.counter.label${roleKey(role)}`} />
          </label>
          <div className={css.counterRow}>
            <span className={css.dollar} aria-hidden="true">
              $
            </span>
            <input
              id={inputId}
              className={css.amountInput}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              autoFocus
              value={text}
              onChange={e => {
                setText(e.target.value);
                setError(null);
              }}
              aria-describedby={problemId}
              aria-invalid={!!counterProblem}
            />
            <button type="submit" className={css.small} disabled={!canCounter}>
              <FormattedMessage
                id={
                  busy === 'counter'
                    ? 'HeroDrop.offers.action.working'
                    : 'HeroDrop.offers.counter.send'
                }
              />
            </button>
            <button
              type="button"
              className={classNames(css.small, css.smallQuiet)}
              disabled={!!busy}
              onClick={() => {
                setCountering(false);
                setText('');
                setError(null);
              }}
            >
              <FormattedMessage id="HeroDrop.offers.counter.cancel" />
            </button>
          </div>
          <p className={css.hint}>
            <FormattedMessage id={`HeroDrop.offers.counter.hint${roleKey(role)}`} />
          </p>
          <p id={problemId} className={css.problem} role="alert">
            {counterProblem ? problemText(intl, counterProblem, problemValues) : ''}
          </p>
          {asksAutopay && autopayInfo ? (
            <AutopayChoice
              id={`CapeSwapOfferRow.autopay.${txId}`}
              info={autopayInfo.info}
              totalInCents={autopayTotalInCents}
              checked={autopayTicked}
              disabled={!!busy}
              onChange={setAutopayTicked}
            />
          ) : null}
        </form>
      ) : null}

      {error ? (
        <p className={css.problem} role="alert">
          {problemText(intl, error.code, problemValues)}
        </p>
      ) : null}
    </li>
  );
};

export default OfferRow;
