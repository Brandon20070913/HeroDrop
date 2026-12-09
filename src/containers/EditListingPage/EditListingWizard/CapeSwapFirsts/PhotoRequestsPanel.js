import React, { useState } from 'react';
import { useDispatch } from 'react-redux';

import configFirsts from '../../../../config/configFirsts';
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { firstsFetch, useFirst } from '../../../../util/capeswapFirsts';
import { cleanPhotoForUpload } from '../../../../util/capeswapPhotos';
import { photoRequestClosesAt, photoRequestsOf } from '../../../../util/capeswapProofCore';

import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap Photo Request (2) on the photos step of a live listing: the photos buyers asked for,
 * each with "Add photo". The photo is cleaned of location details like every listing photo,
 * uploaded, and then the server adds it to the listing with the label "Added on request: Feet
 * or base" and marks the request answered (server/api/capeswapFirsts/photoRequests.js).
 *
 * The seller never sees who asked: only the angle, the note and how many buyers asked.
 */

// Uploads a photo with the seller's own Sharetribe session, without adding it to the photos
// form: the server adds it to the listing.
const uploadImage = file => (dispatch, getState, sdk) =>
  sdk.images.upload({ image: file }, { expand: true }).then(res => res?.data?.data || null);

/**
 * @component
 * @param {Object} props
 * @param {Object} props.listing the seller's own live listing
 * @param {Function} props.onAdded called after a photo was added (to load the listing again)
 * @returns {JSX.Element|null}
 */
const PhotoRequestsPanel = props => {
  const { listing, onAdded } = props;
  const intl = useIntl();
  const dispatch = useDispatch();
  const isOn = useFirst('photoRequest');
  // requestId => 'uploading' | 'added' | 'failed'
  const [progress, setProgress] = useState({});

  const listingId = listing?.id?.uuid;
  if (!isOn || !listingId || listing.attributes?.state !== 'published') {
    return null;
  }
  const openDays = configFirsts.photoRequestOpenDays;
  const open = photoRequestsOf(listing.attributes?.metadata, {
    openDays,
    angles: configFirsts.photoRequestAngles,
  }).filter(r => r.status === 'open' || progress[r.id] === 'added');
  if (open.length === 0) {
    return null;
  }

  const setStep = (requestId, step) => setProgress(current => ({ ...current, [requestId]: step }));

  const onPickPhoto = request => async e => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) {
      return;
    }
    setStep(request.id, 'uploading');
    try {
      const clean = await cleanPhotoForUpload(file, (listing.images || []).length + 1);
      const image = await dispatch(uploadImage(clean));
      const imageId = image?.id?.uuid;
      if (!imageId) {
        throw new Error('no-image');
      }
      const answer = await firstsFetch('/api/firsts/photo-requests/answer', {
        listingId,
        requestId: request.id,
        imageId,
      });
      if (!answer.ok) {
        throw new Error(answer.reason || answer.error || 'failed');
      }
      setStep(request.id, 'added');
      if (typeof onAdded === 'function') {
        onAdded();
      }
    } catch (err) {
      setStep(request.id, 'failed');
    }
  };

  return (
    <section className={css.requestPanel} aria-labelledby="photo-requests-title">
      <h2 id="photo-requests-title" className={css.groupTitle}>
        <FormattedMessage id="HeroDrop.firsts.photoRequest.sellerTitle" />
      </h2>
      <p className={css.hint}>
        <FormattedMessage id="HeroDrop.firsts.photoRequest.sellerIntro" values={{ openDays }} />
      </p>
      <ul className={css.requestRows}>
        {open.map(request => {
          const step = progress[request.id];
          const angle = intl.formatMessage({
            id: `HeroDrop.firsts.photoRequest.angle.${request.angle}`,
          });
          const inputId = `photo-request-${request.id}`;
          const closesAt = photoRequestClosesAt(request, openDays);
          return (
            <li key={request.id} className={css.requestRow}>
              <div className={css.requestRowText}>
                <p className={css.requestRowAngle}>{angle}</p>
                {request.note ? (
                  <p className={css.hint}>
                    <FormattedMessage
                      id="HeroDrop.firsts.photoRequest.sellerNote"
                      values={{ note: request.note }}
                    />
                  </p>
                ) : null}
                <p className={css.hint}>
                  <FormattedMessage
                    id="HeroDrop.firsts.photoRequest.sellerAsked"
                    values={{
                      count: request.count,
                      date: intl.formatDate(closesAt, { month: 'short', day: 'numeric' }),
                    }}
                  />
                </p>
              </div>
              {step === 'added' ? (
                <p className={css.requestAdded} role="status">
                  <FormattedMessage id="HeroDrop.firsts.photoRequest.sellerAdded" />
                </p>
              ) : (
                <div>
                  <input
                    id={inputId}
                    className={css.fileInput}
                    type="file"
                    accept="image/*"
                    disabled={step === 'uploading'}
                    onChange={onPickPhoto(request)}
                  />
                  <label
                    htmlFor={inputId}
                    className={css.photoButton}
                    aria-label={intl.formatMessage(
                      { id: 'HeroDrop.firsts.photoRequest.sellerAddPhotoFor' },
                      { angle }
                    )}
                  >
                    <FormattedMessage id="HeroDrop.firsts.photoRequest.sellerAddPhoto" />
                  </label>
                  {step === 'uploading' ? (
                    <p className={css.hint} role="status">
                      <FormattedMessage id="HeroDrop.firsts.photoRequest.sellerUploading" />
                    </p>
                  ) : null}
                  {step === 'failed' ? (
                    <p className={css.error} role="alert">
                      <FormattedMessage id="HeroDrop.firsts.photoRequest.sellerFailed" />
                    </p>
                  ) : null}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default PhotoRequestsPanel;
