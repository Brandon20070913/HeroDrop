import React from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { NamedLink } from '../../components';
import { OneTapCard, PillButton, Actions } from '../../components/CapeSwapOneTap/CapeSwapOneTap';

import css from './CapeSwapReviewPage.module.css';

// Why a photo waits, as saved by the Photo proof check
const WHY = [
  'unsure',
  'different',
  'near-code',
  'ai-off',
  'ai-limit',
  'ai-error',
  'seller-limit',
  // The protection suite's handwritten code
  'overlay',
  'unsure-handwriting',
  'failed-unreadable',
  'failed-mismatch',
  'failed-item',
  'failed-not-handwritten',
];

const formatDate = (intl, iso) =>
  iso
    ? intl.formatDate(new Date(iso), {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : '';

const ProofItem = ({ proof, onDecide, busy }) => {
  const intl = useIntl();
  const { listing, pending, photo, codes = [] } = proof;
  const why = WHY.includes(pending.why) ? pending.why : 'unsure';
  return (
    <OneTapCard as="li" className={css.item}>
      <div className={css.itemHead}>
        <ul className={css.kinds}>
          <li className={css.kind}>
            <FormattedMessage id={`HeroDrop.review.proofWhy.${why}`} />
          </li>
        </ul>
        <span className={css.date}>
          <FormattedMessage
            id="HeroDrop.review.proofSent"
            values={{ date: formatDate(intl, pending.at) }}
          />
        </span>
      </div>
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
        ) : null}
      </p>
      {pending.reason ? <p className={css.reasons}>{pending.reason}</p> : null}
      {codes.length > 0 ? (
        <p className={css.meta}>
          <FormattedMessage
            id="HeroDrop.review.proofCodes"
            values={{ codes: <strong>{codes.join(' · ')}</strong> }}
          />
        </p>
      ) : null}
      <div className={css.sideBySide}>
        <div className={css.listingBlock}>
          <p className={css.blockLabel}>
            <FormattedMessage id="HeroDrop.review.proofPhotoLabel" />
          </p>
          {photo?.url ? (
            <ul className={css.shotPhotos}>
              <li className={css.shotPhoto}>
                <a href={photo.url} target="_blank" rel="noopener noreferrer">
                  <img
                    src={photo.url}
                    alt={intl.formatMessage(
                      { id: 'HeroDrop.review.proofPhotoAlt' },
                      { title: listing.title || '' }
                    )}
                  />
                </a>
              </li>
            </ul>
          ) : (
            <p className={css.meta}>
              <FormattedMessage id="HeroDrop.review.proofPhotoMissing" />
            </p>
          )}
        </div>
        <div className={css.listingBlock}>
          <p className={css.blockLabel}>
            <FormattedMessage id="HeroDrop.review.proofListingPhotos" />
          </p>
          <ul className={css.photos}>
            {(listing.photos || []).slice(0, 6).map((p, i) =>
              p.url ? (
                <li key={p.id || i} className={css.photo}>
                  <img src={p.url} alt={listing.title} loading="lazy" />
                </li>
              ) : null
            )}
          </ul>
        </div>
      </div>
      <Actions>
        <PillButton disabled={busy} onClick={() => onDecide('proof-approve', listing.id)}>
          <FormattedMessage id="HeroDrop.review.approve" />
        </PillButton>
        <PillButton
          variant="secondary"
          disabled={busy}
          onClick={() => onDecide('proof-reject', listing.id)}
        >
          <FormattedMessage id="HeroDrop.review.proofReject" />
        </PillButton>
      </Actions>
    </OneTapCard>
  );
};

/**
 * CapeSwap admin page: Photo proof photos waiting for review (the AI couldn't check them, or
 * wasn't sure), oldest first. Approve shows the Photo proof label on the listing; Reject photo
 * takes the photo off the listing, and the seller's card says it wasn't approved.
 *
 * @param {Object} props
 * @param {Array<Object>} props.proofs from GET /api/capeswap/review
 * @param {Function} props.onDecide (action, listingId) => void
 * @param {string?} props.busyId the listing whose button was just pressed
 */
const PhotoProofQueue = ({ proofs, onDecide, busyId }) => {
  const intl = useIntl();
  return (
    <OneTapCard
      title={intl.formatMessage({ id: 'HeroDrop.review.proofsTitle' })}
      intro={intl.formatMessage({ id: 'HeroDrop.review.proofsIntro' })}
    >
      {proofs.length > 0 ? (
        <ul className={css.list}>
          {proofs.map(proof => (
            <ProofItem
              key={proof.listing.id}
              proof={proof}
              onDecide={onDecide}
              busy={busyId === proof.listing.id}
            />
          ))}
        </ul>
      ) : (
        <p className={css.meta}>
          <FormattedMessage id="HeroDrop.review.proofsEmpty" />
        </p>
      )}
    </OneTapCard>
  );
};

export default PhotoProofQueue;
