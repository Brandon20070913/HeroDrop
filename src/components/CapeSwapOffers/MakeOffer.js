import React, { useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import * as core from '../../util/capeswapOffersCore';
import {
  canTakeOffers,
  centsOfText,
  checkOffer,
  formatCents,
  makeOffer,
  useOffersOn,
} from '../../util/capeswapOffers';

import { Modal, NamedLink } from '../../components';

import AutopayChoice from './AutopayChoice';
import { problemText } from './problems';
import css from './CapeSwapOffers.module.css';

const textOfCents = cents => (cents / 100).toFixed(2);

/**
 * The sheet's body: the amount, the quick picks, the buyer's total and what an offer means.
 */
const OfferForm = props => {
  const { intl, listingId, check, onDone, onRefresh } = props;
  const { priceInCents, minInCents, minPercent, shippingInCents, picks = [], left } = check;
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  // Build 6B: "Pay automatically if the seller accepts". Never ticked for the buyer.
  const [autopay, setAutopay] = useState(false);
  const wantsAutopay = autopay && check.autopay?.ready === true;

  const amountInCents = centsOfText(text);
  const typed = text.trim().length > 0;
  const amountProblem = typed
    ? core.offerProblem({ amountInCents, priceInCents, minPercent })
    : null;
  const canSend = typed && !amountProblem && !sending;
  const totalInCents =
    amountInCents && !amountProblem ? amountInCents + (shippingInCents || 0) : null;
  const money = cents => formatCents(intl, cents);

  const onSubmit = e => {
    e.preventDefault();
    if (!canSend) {
      return;
    }
    setSending(true);
    setError(null);
    // Build 6B: the total shown in the box is sent too; the charge is never more than that
    const autopayMaybe = wantsAutopay ? { autopay: true, seenTotalInCents: totalInCents } : {};
    makeOffer({ listingId, amountInCents, ...autopayMaybe }).then(answer => {
      setSending(false);
      if (answer?.ok) {
        onDone({
          ...answer,
          amountInCents,
          left: Math.max(0, (left || 1) - 1),
          autopayChosen: wantsAutopay,
        });
      } else {
        setError(answer?.error || 'failed');
        // The shipping (so the total) changed since the sheet opened: show the new numbers
        if (answer?.error === 'autopay-total-changed' && onRefresh) {
          onRefresh();
        }
      }
    });
  };

  const inputId = `CapeSwapOffer.amount.${listingId}`;
  const problemId = `${inputId}.problem`;
  const shownProblem = amountProblem
    ? problemText(intl, amountProblem, { min: money(minInCents), price: money(priceInCents) })
    : error
    ? problemText(intl, error, { min: money(minInCents), price: money(priceInCents) })
    : '';

  return (
    <form className={css.sheet} onSubmit={onSubmit} noValidate>
      <h2 className={css.sheetTitle}>
        <FormattedMessage id="HeroDrop.offers.sheet.title" />
      </h2>
      <p className={css.sheetPrice}>
        <FormattedMessage
          id="HeroDrop.offers.sheet.price"
          values={{ price: money(priceInCents) }}
        />
      </p>

      {picks.length > 0 ? (
        <ul
          className={css.picks}
          aria-label={intl.formatMessage({ id: 'HeroDrop.offers.sheet.picks' })}
        >
          {picks.map(pick => (
            <li key={pick.percent}>
              <button
                type="button"
                className={classNames(css.pick, {
                  [css.pickOn]: amountInCents === pick.amountInCents,
                })}
                aria-pressed={amountInCents === pick.amountInCents}
                onClick={() => {
                  setText(textOfCents(pick.amountInCents));
                  setError(null);
                }}
              >
                <span>{money(pick.amountInCents)}</span>
                <span className={css.pickSmall}>
                  <FormattedMessage
                    id="HeroDrop.offers.sheet.pickOff"
                    values={{ percent: pick.percent }}
                  />
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <div className={css.field}>
        <label className={css.label} htmlFor={inputId}>
          <FormattedMessage id="HeroDrop.offers.sheet.amountLabel" />
        </label>
        <div className={css.amountRow}>
          <span className={css.dollar} aria-hidden="true">
            $
          </span>
          <input
            id={inputId}
            className={css.amountInput}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={text}
            onChange={e => {
              setText(e.target.value);
              setError(null);
            }}
            aria-describedby={problemId}
            aria-invalid={!!amountProblem}
          />
        </div>
        <p className={css.hint}>
          <FormattedMessage
            id="HeroDrop.offers.sheet.amountHint"
            values={{ min: money(minInCents), price: money(priceInCents) }}
          />
        </p>
        <p id={problemId} className={css.problem} role="alert">
          {shownProblem}
        </p>
      </div>

      <div className={css.total}>
        <p className={css.totalRow}>
          <FormattedMessage id="HeroDrop.offers.sheet.totalOffer" />
          <span>{totalInCents ? money(amountInCents) : '-'}</span>
        </p>
        <p className={css.totalRow}>
          <FormattedMessage id="HeroDrop.offers.sheet.totalShipping" />
          <span>
            {shippingInCents == null
              ? intl.formatMessage({ id: 'HeroDrop.offers.sheet.totalPickup' })
              : shippingInCents === 0
              ? intl.formatMessage({ id: 'HeroDrop.offers.sheet.free' })
              : money(shippingInCents)}
          </span>
        </p>
        <p className={classNames(css.totalRow, css.totalRowBig)}>
          <FormattedMessage id="HeroDrop.offers.sheet.totalAll" />
          <span>{totalInCents ? money(totalInCents) : '-'}</span>
        </p>
        <p className={css.hint}>
          <FormattedMessage id="HeroDrop.offers.sheet.totalNote" />
        </p>
      </div>

      <AutopayChoice
        id={`CapeSwapOffer.autopay.${listingId}`}
        info={check.autopay || null}
        totalInCents={totalInCents}
        checked={autopay}
        disabled={sending}
        onChange={ticked => {
          setAutopay(ticked);
          setError(null);
        }}
      />

      <ul className={css.rules}>
        <li>
          <FormattedMessage id="HeroDrop.offers.sheet.ruleLasts" />
        </li>
        <li className={css.rulesStrong}>
          <FormattedMessage
            id="HeroDrop.offers.sheet.ruleHold"
            values={{
              link: (
                <NamedLink name="TermsOfServicePage" className={css.link}>
                  <FormattedMessage id="HeroDrop.offers.sheet.ruleHoldLink" />
                </NamedLink>
              ),
            }}
          />
        </li>
        <li>
          <FormattedMessage id="HeroDrop.offers.sheet.ruleAmountsOnly" />
        </li>
        {Number.isInteger(left) ? (
          <li>
            <FormattedMessage id="HeroDrop.offers.sheet.ruleLeft" values={{ left }} />
          </li>
        ) : null}
      </ul>

      <button type="submit" className={css.primary} disabled={!canSend}>
        {canSend || sending ? (
          <FormattedMessage
            id={sending ? 'HeroDrop.offers.sheet.sending' : 'HeroDrop.offers.sheet.send'}
            values={{ amount: money(amountInCents) }}
          />
        ) : (
          <FormattedMessage id="HeroDrop.offers.sheet.sendEmpty" />
        )}
      </button>
    </form>
  );
};

/**
 * The title of the screen after sending. It takes the focus when it shows, so a keyboard or
 * screen reader user hears the answer instead of landing at the top of the page.
 */
const DoneTitle = props => {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.focus();
    }
  }, []);
  return (
    <h2 className={css.sheetTitle} ref={ref} tabIndex={-1}>
      {props.children}
    </h2>
  );
};

/**
 * What the sheet says after an offer was sent: it waits, it was accepted at once (the seller's
 * hidden amount), or it was declined at once.
 */
const OfferDone = props => {
  const { intl, done, onAgain, onClose } = props;
  const amount = formatCents(intl, done.amountInCents);
  // Build 6B: the seller's hidden amount accepted it and the saved card was charged
  if (done.auto === 'accept' && done.autopay === 'paid') {
    return (
      <div className={css.sheet}>
        <DoneTitle>
          <FormattedMessage id="HeroDrop.offers.done.paidTitle" />
        </DoneTitle>
        <p className={css.sheetText}>
          <FormattedMessage id="HeroDrop.offers.done.paidText" values={{ amount }} />
        </p>
        <NamedLink
          className={css.primary}
          name="OrderDetailsPage"
          params={{ id: done.transactionId }}
        >
          <FormattedMessage id="HeroDrop.offers.done.seeOrder" />
        </NamedLink>
      </div>
    );
  }
  if (done.auto === 'accept') {
    return (
      <div className={css.sheet}>
        <DoneTitle>
          <FormattedMessage id="HeroDrop.offers.done.acceptedTitle" />
        </DoneTitle>
        <p className={css.sheetText}>
          <FormattedMessage id="HeroDrop.offers.done.acceptedText" values={{ amount }} />
        </p>
        {done.autopay === 'failed' ? (
          <p className={css.autopayFailed}>
            <FormattedMessage id="HeroDrop.offers.done.cardFailed" />
          </p>
        ) : null}
        <NamedLink
          className={css.primary}
          name="OrderDetailsPage"
          params={{ id: done.transactionId }}
        >
          <FormattedMessage id="HeroDrop.offers.payNow" />
        </NamedLink>
      </div>
    );
  }
  if (done.auto === 'decline') {
    return (
      <div className={css.sheet}>
        <DoneTitle>
          <FormattedMessage id="HeroDrop.offers.done.declinedTitle" />
        </DoneTitle>
        <p className={css.sheetText}>
          <FormattedMessage
            id="HeroDrop.offers.done.declinedText"
            values={{ amount, left: done.left }}
          />
        </p>
        {done.left > 0 ? (
          <button type="button" className={css.primary} onClick={onAgain}>
            <FormattedMessage id="HeroDrop.offers.done.again" />
          </button>
        ) : (
          <button type="button" className={css.primary} onClick={onClose}>
            <FormattedMessage id="HeroDrop.offers.done.close" />
          </button>
        )}
      </div>
    );
  }
  return (
    <div className={css.sheet}>
      <DoneTitle>
        <FormattedMessage id="HeroDrop.offers.done.sentTitle" />
      </DoneTitle>
      <p className={css.sheetText}>
        <FormattedMessage id="HeroDrop.offers.done.sentText" values={{ amount }} />
      </p>
      {done.autopayChosen ? (
        <p className={css.sheetText}>
          <FormattedMessage id="HeroDrop.offers.done.sentAutopay" />
        </p>
      ) : null}
      <NamedLink className={css.primary} name="InboxPage" params={{ tab: 'offers' }}>
        <FormattedMessage id="HeroDrop.offers.done.seeOffers" />
      </NamedLink>
    </div>
  );
};

/**
 * Why this person can't make an offer right now, with the way on where there is one.
 */
const OfferStopped = props => {
  const { intl, check } = props;
  const { problem } = check;
  const way =
    problem === 'login' ? (
      <NamedLink className={css.primary} name="LoginPage">
        <FormattedMessage id="HeroDrop.offers.stopped.logIn" />
      </NamedLink>
    ) : problem === 'email' ? (
      <NamedLink className={css.primary} name="ContactDetailsPage">
        <FormattedMessage id="HeroDrop.offers.stopped.confirmEmail" />
      </NamedLink>
    ) : problem === 'already-open' || problem === 'limit-open' ? (
      <NamedLink className={css.primary} name="InboxPage" params={{ tab: 'offers' }}>
        <FormattedMessage id="HeroDrop.offers.done.seeOffers" />
      </NamedLink>
    ) : null;
  return (
    <div className={css.sheet}>
      <h2 className={css.sheetTitle}>
        <FormattedMessage id="HeroDrop.offers.sheet.title" />
      </h2>
      <p className={css.sheetText}>{problemText(intl, problem || 'failed')}</p>
      {way}
    </div>
  );
};

/**
 * CapeSwap offers (Build 6, OFFERS): the "Make offer" button on the item page, and its sheet.
 *
 * The button is there for a listing that takes offers and has a unit in stock, and not for the
 * seller's own listing. Who may really send an offer (signed in, email confirmed, not paused,
 * the limits) is asked from the server when the sheet opens, and checked again when the offer
 * is sent. An offer is an amount only: there is no message field.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className
 * @param {Object} props.listing the listing, loaded with its author and its stock
 * @param {Function} props.onManageDisableScrolling
 * @returns {JSX.Element|null}
 */
export const MakeOffer = props => {
  const { className, listing, onManageDisableScrolling } = props;
  const intl = useIntl();
  const offersOn = useOffersOn();
  const isAuthenticated = useSelector(state => state.auth.isAuthenticated);
  const currentUserId = useSelector(state => state.user.currentUser?.id?.uuid);

  const [mounted, setMounted] = useState(false);
  const [isOpen, setOpen] = useState(false);
  const [check, setCheck] = useState(null);
  const [done, setDone] = useState(null);
  useEffect(() => {
    setMounted(true);
  }, []);

  const listingId = listing?.id?.uuid;
  const hasStock = (listing?.currentStock?.attributes?.quantity || 0) > 0;
  const offered = offersOn && !!listingId && canTakeOffers(listing) && hasStock;
  if (!offered) {
    return null;
  }
  const isOwnListing = !!currentUserId && currentUserId === listing?.author?.id?.uuid;
  const isUserPending = isAuthenticated && !currentUserId;
  // Until it is known who is looking, the button's place is kept, so the page does not jump
  if (!mounted || isUserPending) {
    return (
      <div className={classNames(css.makeOffer, className)} aria-hidden="true">
        <div className={css.placeholder} />
      </div>
    );
  }
  if (isOwnListing) {
    return null;
  }

  const ask = () => {
    setCheck(null);
    checkOffer(listingId).then(answer => {
      setCheck(answer?.ok ? answer : { canOffer: false, problem: answer?.error || 'failed' });
    });
  };
  // New numbers without closing the form (the typed amount and the message stay)
  const refresh = () => {
    checkOffer(listingId).then(answer => {
      if (answer?.ok) {
        setCheck(answer);
      }
    });
  };
  const buttonId = `CapeSwapMakeOfferButton.${listingId}`;
  const open = () => {
    setDone(null);
    setOpen(true);
    ask();
  };

  return (
    <div className={classNames(css.makeOffer, className)}>
      <button id={buttonId} type="button" className={css.makeOfferButton} onClick={open}>
        <FormattedMessage id="HeroDrop.offers.makeOffer" />
      </button>
      <Modal
        id={`CapeSwapMakeOffer.${listingId}`}
        isOpen={isOpen}
        onClose={() => setOpen(false)}
        onManageDisableScrolling={onManageDisableScrolling}
        // Closing the sheet puts the keyboard back on the button that opened it
        focusElementId={buttonId}
        usePortal
      >
        {!isOpen ? null : done ? (
          <OfferDone
            intl={intl}
            done={done}
            onClose={() => setOpen(false)}
            onAgain={() => {
              setDone(null);
              ask();
            }}
          />
        ) : !check ? (
          <div className={css.sheet}>
            <h2 className={css.sheetTitle}>
              <FormattedMessage id="HeroDrop.offers.sheet.title" />
            </h2>
            <p className={css.sheetText} role="status">
              <FormattedMessage id="HeroDrop.offers.sheet.checking" />
            </p>
          </div>
        ) : check.canOffer ? (
          <OfferForm
            intl={intl}
            listingId={listingId}
            check={check}
            onDone={setDone}
            onRefresh={refresh}
          />
        ) : (
          <OfferStopped intl={intl} check={check} />
        )}
      </Modal>
    </div>
  );
};

export default MakeOffer;
