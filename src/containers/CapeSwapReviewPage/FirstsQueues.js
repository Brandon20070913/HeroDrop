import React, { useCallback, useEffect, useState } from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { firstsFetch } from '../../util/capeswapFirsts';
import { gradingCompanyName } from '../../util/capeswapGrades';

import { NamedLink } from '../../components';
import {
  OneTapCard,
  PillButton,
  Actions,
  StatusLine,
  styles as oneTap,
} from '../../components/CapeSwapOneTap/CapeSwapOneTap';

import css from './CapeSwapReviewPage.module.css';

/**
 * CapeSwap 20 Firsts: the four new queues on /admin/review (0.5): Mature flags (10), Edition
 * duplicates (6), Receipts (7) and Returns (16: claims waiting for the return decision, and
 * returns the seller said aren't the same item). A queue shows only while its feature is on.
 * The server checks ADMIN_EMAILS for every request; private photos come as 5-minute links.
 */

const QUEUES = ['mature', 'edition', 'certs', 'receipts', 'returns'];

const formatDate = (intl, iso) =>
  iso ? intl.formatDate(new Date(iso), { month: 'short', day: 'numeric', year: 'numeric' }) : '';

const Photos = ({ photos, alt }) =>
  photos && photos.length > 0 ? (
    <ul className={css.photos}>
      {photos.slice(0, 6).map((p, i) =>
        p.url ? (
          <li key={p.id || i} className={css.photo}>
            <img src={p.url} alt={alt} loading="lazy" />
          </li>
        ) : null
      )}
    </ul>
  ) : null;

// Launch basics, Build 2: "CGC certificate 4363925001"
const CertLine = ({ company, number }) => {
  const intl = useIntl();
  const name = gradingCompanyName(intl, company);
  return name ? (
    <FormattedMessage id="HeroDrop.launch.cert.review.certOf" values={{ company: name, number }} />
  ) : (
    <FormattedMessage id="HeroDrop.launch.cert.review.certOnly" values={{ number }} />
  );
};

const ListingBlock = ({ listing, label }) =>
  listing ? (
    <div className={css.listingBlock}>
      {label ? <p className={css.blockLabel}>{label}</p> : null}
      <NamedLink
        className={css.listingTitle}
        name="ListingPageCanonical"
        params={{ id: listing.id }}
      >
        {listing.title || listing.id}
      </NamedLink>
      <p className={css.meta}>
        {listing.authorName ? (
          <FormattedMessage id="HeroDrop.review.seller" values={{ name: listing.authorName }} />
        ) : null}{' '}
        <FormattedMessage id={`HeroDrop.review.state.${listing.state || 'unknown'}`} />
        {listing.certNumber ? (
          <>
            {' · '}
            <CertLine company={listing.gradingCompany} number={listing.certNumber} />
          </>
        ) : null}
        {listing.editionNumber && listing.editionSize ? (
          <>
            {' · '}
            <FormattedMessage
              id="HeroDrop.firsts.review.editionOf"
              values={{ number: listing.editionNumber, size: listing.editionSize }}
            />
          </>
        ) : null}
      </p>
      <Photos photos={listing.photos} alt={listing.title} />
    </div>
  ) : null;

// A private photo behind a 5-minute link, opened in a new tab
const PrivatePhoto = ({ url, label }) =>
  url ? (
    <a className={css.privatePhoto} href={url} target="_blank" rel="noopener noreferrer">
      <img src={url} alt={label} loading="lazy" />
      <span>{label}</span>
    </a>
  ) : (
    <span className={css.meta}>
      <FormattedMessage id="HeroDrop.firsts.review.photoMissing" />
    </span>
  );

const Row = props => {
  const { queue, item, busy, onDecide } = props;
  const intl = useIntl();
  const [reason, setReason] = useState('');
  const reasonId = `firsts-reason-${queue}-${item.id}`;
  const askReason = queue === 'edition' || queue === 'certs';
  // Returns (16): a claim waiting for the return decision has its own words
  const wordsOf = queue === 'returns' && item.kind === 'approve' ? 'returnsApprove' : queue;

  return (
    <OneTapCard as="li" className={css.item}>
      <div className={css.itemHead}>
        <ul className={css.kinds}>
          <li className={css.kind}>
            <FormattedMessage id={`HeroDrop.firsts.review.kind.${wordsOf}`} />
          </li>
        </ul>
        <span className={css.date}>{formatDate(intl, item.at)}</span>
      </div>

      {queue === 'mature' ? (
        <>
          <p className={css.meta}>
            <FormattedMessage id="HeroDrop.firsts.review.matureWhy" />
            {item.reason ? ` ${item.reason}` : null}
          </p>
          <ListingBlock listing={item.listing} />
        </>
      ) : null}

      {queue === 'edition' ? (
        <>
          <p className={css.meta}>
            <FormattedMessage
              id={
                item.kind === 'history'
                  ? 'HeroDrop.firsts.review.editionChanged'
                  : item.banned
                  ? 'HeroDrop.firsts.review.editionBanned'
                  : 'HeroDrop.firsts.review.editionWhy'
              }
            />
          </p>
          <div className={item.other ? css.sideBySide : null}>
            <ListingBlock
              listing={item.listing}
              label={intl.formatMessage({ id: 'HeroDrop.firsts.review.newerListing' })}
            />
            <ListingBlock
              listing={item.other}
              label={intl.formatMessage({ id: 'HeroDrop.firsts.review.olderListing' })}
            />
          </div>
        </>
      ) : null}

      {queue === 'certs' ? (
        <>
          <p className={css.meta}>
            <FormattedMessage id="HeroDrop.launch.cert.review.why" />
          </p>
          <div className={item.other ? css.sideBySide : null}>
            <ListingBlock
              listing={item.listing}
              label={intl.formatMessage({ id: 'HeroDrop.launch.cert.review.thisListing' })}
            />
            <ListingBlock
              listing={item.other}
              label={intl.formatMessage({ id: 'HeroDrop.launch.cert.review.otherListing' })}
            />
          </div>
        </>
      ) : null}

      {queue === 'receipts' ? (
        <>
          <p className={css.meta}>
            <FormattedMessage
              id="HeroDrop.firsts.review.receiptFacts"
              values={{ store: item.store || '—', month: item.month || '—' }}
            />
          </p>
          <div className={css.sideBySide}>
            <ListingBlock listing={item.listing} />
            <PrivatePhoto
              url={item.receiptUrl}
              label={intl.formatMessage({ id: 'HeroDrop.firsts.review.receiptPhoto' })}
            />
          </div>
        </>
      ) : null}

      {queue === 'returns' && item.kind === 'approve' ? (
        <>
          <p className={css.meta}>
            <FormattedMessage id="HeroDrop.firsts.review.returnClaim" />{' '}
            <FormattedMessage id="HeroDrop.firsts.review.orderId" values={{ id: item.id }} />
          </p>
          <ListingBlock listing={item.listing} />
          <p className={css.meta}>
            {(item.spots || []).length > 0 ? (
              <FormattedMessage
                id="HeroDrop.firsts.review.returnSpots"
                values={{ spots: item.spots.map(spot => spot.name).join(' · ') }}
              />
            ) : (
              <FormattedMessage id="HeroDrop.firsts.review.returnNoSpots" />
            )}
          </p>
        </>
      ) : null}

      {queue === 'returns' && item.kind !== 'approve' ? (
        <>
          <p className={css.meta}>
            <FormattedMessage id="HeroDrop.firsts.review.returnWhy" />{' '}
            {/* Admins can't open other people's order pages on the site: Console can */}
            <FormattedMessage id="HeroDrop.firsts.review.orderId" values={{ id: item.id }} />
          </p>
          <ListingBlock listing={item.listing} />
          {item.reason ? (
            <p className={css.meta}>
              <FormattedMessage
                id="HeroDrop.firsts.review.returnSellerSaid"
                values={{ reason: item.reason }}
              />
            </p>
          ) : null}
          <ul className={css.spotList}>
            {(item.spots || []).map((spot, i) => (
              <li key={i} className={css.sideBySide}>
                <PrivatePhoto
                  url={spot.sellerUrl}
                  label={intl.formatMessage(
                    { id: 'HeroDrop.firsts.review.sellerSpot' },
                    { name: spot.name }
                  )}
                />
                <PrivatePhoto
                  url={spot.buyerUrl}
                  label={intl.formatMessage(
                    { id: 'HeroDrop.firsts.review.buyerSpot' },
                    { name: spot.name }
                  )}
                />
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {askReason ? (
        <>
          <label className={oneTap.fieldLabel} htmlFor={reasonId}>
            <FormattedMessage id="HeroDrop.firsts.review.reasonLabel" />
          </label>
          <input
            id={reasonId}
            className={oneTap.textInput}
            value={reason}
            maxLength={200}
            onChange={e => setReason(e.target.value)}
            placeholder={intl.formatMessage({ id: 'HeroDrop.firsts.review.reasonPlaceholder' })}
          />
        </>
      ) : null}
      <Actions>
        <PillButton disabled={busy} onClick={() => onDecide(queue, item.id, 'approve')}>
          <FormattedMessage id={`HeroDrop.firsts.review.approve.${wordsOf}`} />
        </PillButton>
        <PillButton
          variant="secondary"
          disabled={busy}
          onClick={() => onDecide(queue, item.id, 'reject', reason)}
        >
          <FormattedMessage id={`HeroDrop.firsts.review.reject.${wordsOf}`} />
        </PillButton>
      </Actions>
    </OneTapCard>
  );
};

/**
 * @component
 * @returns {JSX.Element|null} the four queues, or nothing for someone who isn't an admin
 */
const FirstsQueues = () => {
  const intl = useIntl();
  const [data, setData] = useState({ loading: true });
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(false);

  const load = useCallback(fresh => {
    firstsFetch(`/api/firsts/review${fresh ? '?fresh=1' : ''}`).then(result => {
      setData({ loading: false, ...result });
    });
  }, []);

  useEffect(() => {
    load(false);
  }, [load]);

  const onDecide = (queue, id, action, reason) => {
    setBusy(id);
    setError(false);
    firstsFetch('/api/firsts/review/decide', { queue, id, action, reason }).then(result => {
      setBusy(null);
      if (result.ok) {
        load(true);
      } else {
        setError(true);
      }
    });
  };

  // Nothing for a visitor who isn't an admin, or while the queues are off
  if (data.loading || !data.ok || !Array.isArray(data.on) || data.on.length === 0) {
    return null;
  }

  return (
    <section className={css.firsts} aria-labelledby="firsts-queues-title">
      <h2 id="firsts-queues-title" className={css.firstsTitle}>
        <FormattedMessage id="HeroDrop.firsts.review.title" />
      </h2>
      {error ? (
        <StatusLine error>
          <FormattedMessage id="HeroDrop.review.actionFailed" />
        </StatusLine>
      ) : null}
      {QUEUES.filter(q => data.on.includes(q)).map(queue => {
        const items = data[queue] || [];
        return (
          <OneTapCard
            key={queue}
            title={intl.formatMessage(
              { id: `HeroDrop.firsts.review.queue.${queue}` },
              { count: items.length }
            )}
            intro={intl.formatMessage({ id: `HeroDrop.firsts.review.intro.${queue}` })}
          >
            {items.length > 0 ? (
              <ul className={css.list}>
                {items.map(item => (
                  <Row
                    key={item.id}
                    queue={queue}
                    item={item}
                    busy={busy === item.id}
                    onDecide={onDecide}
                  />
                ))}
              </ul>
            ) : (
              <p className={css.meta}>
                <FormattedMessage id="HeroDrop.firsts.review.empty" />
              </p>
            )}
          </OneTapCard>
        );
      })}
    </section>
  );
};

export default FirstsQueues;
