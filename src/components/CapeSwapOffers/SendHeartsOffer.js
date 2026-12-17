import React, { useState } from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { LISTING_STATE_PUBLISHED } from '../../util/types';
import * as core from '../../util/capeswapOffersCore';
import { centsOfText, formatCents, sendHeartsOffer, useOffersOn } from '../../util/capeswapOffers';

import { problemText } from './problems';
import css from './CapeSwapOffers.module.css';

/**
 * CapeSwap offers (Build 6, OFFERS): "Send offer to Hearts", for the seller on their own
 * listing. One private lower price (at least 5% off) for everyone who hearted the item, valid
 * 48 hours, first to pay gets it, at most once in 7 days for one listing.
 *
 * The price is never shown publicly: only a buyer who hearted the item sees it, on the item
 * page, and the server checks that again when they pay.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className
 * @param {Object} props.listing the seller's own listing, loaded with its stock
 * @param {Object?} props.seller { canSend, nextAt, maxInCents, hearts, active } from useHearts
 * @param {Function} props.onSent called after a price was sent (to read the state again)
 * @returns {JSX.Element|null}
 */
export const SendHeartsOffer = props => {
  const { className, listing, seller, onSent } = props;
  const intl = useIntl();
  const offersOn = useOffersOn();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  const price = listing?.attributes?.price;
  const hasStock = (listing?.currentStock?.attributes?.quantity || 0) > 0;
  const forSale =
    listing?.attributes?.state === LISTING_STATE_PUBLISHED &&
    listing?.attributes?.publicData?.unitType === 'item' &&
    price?.currency === 'USD' &&
    hasStock;
  if (!offersOn || !seller || !forSale) {
    return null;
  }

  const money = cents => formatCents(intl, cents);
  const dateOf = iso =>
    intl.formatDate(new Date(iso), {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  const maxInCents = seller.maxInCents || core.maxHeartsPriceInCents(price.amount);
  const priceInCents = centsOfText(text);
  const typed = text.trim().length > 0;
  const problem = typed
    ? core.heartsPriceProblem({ priceInCents, listPriceInCents: price.amount })
    : null;
  const canSend = seller.canSend && seller.hearts !== 0 && typed && !problem && !sending;
  const inputId = `CapeSwapHeartsOffer.price.${listing.id.uuid}`;
  const problemId = `${inputId}.problem`;

  const onSubmit = e => {
    e.preventDefault();
    if (!canSend) {
      return;
    }
    setSending(true);
    setError(null);
    sendHeartsOffer({ listingId: listing.id.uuid, priceInCents }).then(answer => {
      setSending(false);
      if (answer?.ok) {
        setText('');
        onSent();
      } else {
        setError({ code: answer?.error || 'failed', nextAt: answer?.nextAt });
      }
    });
  };

  const shownProblem = problem
    ? problemText(intl, problem === 'too-high' ? 'too-high' : 'amount', { max: money(maxInCents) })
    : error
    ? problemText(intl, error.code, {
        max: money(maxInCents),
        date: error.nextAt ? dateOf(error.nextAt) : '',
      })
    : '';

  return (
    <div className={classNames(css.heartsBox, className)}>
      <h3 className={css.heartsBoxTitle}>
        <FormattedMessage id="HeroDrop.offers.hearts.title" />
      </h3>
      <p className={css.noteText}>
        <FormattedMessage id="HeroDrop.offers.hearts.intro" />
      </p>
      {Number.isInteger(seller.hearts) ? (
        <p className={css.noteText}>
          <FormattedMessage id="HeroDrop.offers.hearts.count" values={{ count: seller.hearts }} />
        </p>
      ) : null}
      {seller.active ? (
        <p className={css.noteText} role="status">
          <FormattedMessage
            id="HeroDrop.offers.hearts.active"
            values={{ price: money(seller.active.priceInCents), date: dateOf(seller.active.until) }}
          />
        </p>
      ) : null}
      {!seller.canSend && seller.nextAt ? (
        <p className={css.noteText}>
          <FormattedMessage
            id="HeroDrop.offers.hearts.next"
            values={{ date: dateOf(seller.nextAt) }}
          />
        </p>
      ) : seller.canSend && seller.hearts !== 0 ? (
        <form className={css.field} onSubmit={onSubmit} noValidate>
          <label className={css.label} htmlFor={inputId}>
            <FormattedMessage id="HeroDrop.offers.hearts.priceLabel" />
          </label>
          <div className={css.heartsForm}>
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
              aria-invalid={!!problem}
            />
            <button type="submit" className={css.small} disabled={!canSend}>
              <FormattedMessage
                id={sending ? 'HeroDrop.offers.hearts.sending' : 'HeroDrop.offers.hearts.send'}
              />
            </button>
          </div>
          <p className={css.hint}>
            <FormattedMessage
              id="HeroDrop.offers.hearts.priceHint"
              values={{ max: money(maxInCents) }}
            />
          </p>
          <p id={problemId} className={css.problem} role="alert">
            {shownProblem}
          </p>
        </form>
      ) : null}
    </div>
  );
};

export default SendHeartsOffer;
