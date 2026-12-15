import React from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { proofDateText } from './PhotoProof';

import css from './PhotoProof.module.css';

const VARIANTS = ['scaled-small', 'listing-card', 'scaled-medium', 'default'];

/**
 * CapeSwap Photo proof on the listing page: "Photo proof · Dec 7" with the photo, when the
 * listing has one (written by the server in listing metadata). Never called verified or
 * authentic: it only shows the seller had the item in hand on that day.
 *
 * @param {Object} props
 * @param {Object} props.listing with attributes.metadata.photoProof and images
 */
const PhotoProofBadge = ({ listing }) => {
  const intl = useIntl();
  const proof = listing?.attributes?.metadata?.photoProof;
  if (!proof || typeof proof.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(proof.date)) {
    return null;
  }
  const image = (listing.images || []).find(i => i?.id?.uuid === proof.imageId);
  const variants = image?.attributes?.variants || {};
  const url = VARIANTS.map(v => variants[v]?.url).find(Boolean);
  const date = proofDateText(proof.date, intl);
  const label = intl.formatMessage({ id: 'HeroDrop.photoProof.badge' }, { date });

  return (
    <div className={css.badge}>
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className={css.badgePhotoLink}>
          <img
            className={css.badgePhoto}
            src={url}
            alt={intl.formatMessage({ id: 'HeroDrop.photoProof.badgePhotoAlt' }, { date })}
          />
        </a>
      ) : null}
      <span className={css.badgeText}>
        <span className={css.badgeLabel}>{label}</span>
        <span className={css.badgeNote}>
          <FormattedMessage id="HeroDrop.photoProof.badgeNote2" />
        </span>
      </span>
    </div>
  );
};

export default PhotoProofBadge;
