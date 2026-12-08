import React, { useState } from 'react';

import configFirsts from '../../../../config/configFirsts';
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { firstsUploadPrivatePhoto } from '../../../../util/capeswapFirsts';
import { cleanPhotoForUpload } from '../../../../util/capeswapPhotos';
import {
  FINGERPRINT_SPOTS,
  isFingerprintKey,
  isFingerprintRequired,
} from '../../../../util/capeswapProofCore';

import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap Return Fingerprint (16): the "Return fingerprint" part of the Proof step. 2 private
 * close-ups of marks only this item has, each with the spot's name. Required from $100
 * (configFirsts.js), optional below.
 *
 * The photos go straight to the private storage; the step saves the spots in the listing's
 * privateData.fingerprint [{ name, photoKey }], which only the seller and the server read. If
 * the item comes back as a return, the buyer sees the spot names (never the photos) and
 * photographs the same spots.
 */

/**
 * The spots the part starts with, from the listing's private data.
 */
export const fingerprintValuesOf = listing => {
  const saved = Array.isArray(listing?.attributes?.privateData?.fingerprint)
    ? listing.attributes.privateData.fingerprint
    : [];
  return Array.from({ length: FINGERPRINT_SPOTS }, (_, i) => ({
    name: typeof saved[i]?.name === 'string' ? saved[i].name : '',
    photoKey: isFingerprintKey(saved[i]?.photoKey) ? saved[i].photoKey : null,
  }));
};

/**
 * Is the fingerprint required for this listing (its price)?
 */
export const isFingerprintRequiredFor = listing =>
  isFingerprintRequired(listing?.attributes?.price, configFirsts.fingerprintRequiredFromCents);

/**
 * What the step saves.
 *
 * @returns {{ ok: true, fingerprint: Array|null } | { ok: false, error: 'required'|'incomplete' }}
 *   fingerprint null takes it off the listing
 */
export const planFingerprint = (spots, listing) => {
  const filled = spots.filter(s => s.name.trim() !== '' || s.photoKey);
  const complete = spots.filter(s => s.name.trim() !== '' && s.photoKey);
  if (filled.length === 0) {
    return isFingerprintRequiredFor(listing)
      ? { ok: false, error: 'required' }
      : { ok: true, fingerprint: null };
  }
  if (complete.length !== FINGERPRINT_SPOTS) {
    return { ok: false, error: 'incomplete' };
  }
  return {
    ok: true,
    fingerprint: complete.map(s => ({ name: s.name.trim(), photoKey: s.photoKey })),
  };
};

/**
 * @component
 * @param {Object} props
 * @param {Object} props.listing the seller's own listing
 * @param {Array} props.spots the 2 spots: { name, photoKey }
 * @param {Function} props.onChange (spots) => void
 * @param {Function} props.onBusy (busy) => void, true while a photo uploads
 * @param {string?} props.error 'required' or 'incomplete'
 * @returns {JSX.Element}
 */
const FingerprintProofPart = props => {
  const { listing, spots, onChange, onBusy, error } = props;
  const intl = useIntl();
  // spot index => 'uploading' | 'failed'
  const [upload, setUpload] = useState({});
  const required = isFingerprintRequiredFor(listing);
  const errorId = 'proof-fingerprint-error';

  const setSpot = (index, changes) =>
    onChange(spots.map((spot, i) => (i === index ? { ...spot, ...changes } : spot)));

  const onPickPhoto = index => async e => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) {
      return;
    }
    setUpload(current => ({ ...current, [index]: 'uploading' }));
    onBusy(true);
    try {
      const clean = await cleanPhotoForUpload(file, index + 1);
      const answer = await firstsUploadPrivatePhoto(clean, 'fingerprint');
      if (!answer.ok || !isFingerprintKey(answer.key)) {
        throw new Error(answer.error || 'failed');
      }
      setSpot(index, { photoKey: answer.key });
      setUpload(current => ({ ...current, [index]: null }));
    } catch (err) {
      setUpload(current => ({ ...current, [index]: 'failed' }));
    }
    onBusy(false);
  };

  return (
    <fieldset className={css.group} aria-describedby={error ? errorId : undefined}>
      <legend className={css.groupTitle}>
        <FormattedMessage
          id={
            required
              ? 'HeroDrop.firsts.fingerprint.formTitleRequired'
              : 'HeroDrop.firsts.fingerprint.formTitle'
          }
        />
      </legend>
      <p className={css.hint}>
        <FormattedMessage id="HeroDrop.firsts.fingerprint.formHint" />
      </p>
      <ol className={css.spotList}>
        {spots.map((spot, index) => {
          const nameId = `proof-fingerprint-name-${index}`;
          const fileId = `proof-fingerprint-photo-${index}`;
          return (
            <li key={index} className={css.spot}>
              <label className={css.fieldLabel} htmlFor={nameId}>
                <FormattedMessage
                  id="HeroDrop.firsts.fingerprint.spotLabel"
                  values={{ number: index + 1 }}
                />
              </label>
              <input
                id={nameId}
                className={css.textInput}
                type="text"
                value={spot.name}
                maxLength={configFirsts.fingerprintSpotNameMax}
                autoComplete="off"
                placeholder={intl.formatMessage({
                  id: `HeroDrop.firsts.fingerprint.spotPlaceholder${index + 1}`,
                })}
                onChange={e => setSpot(index, { name: e.target.value })}
              />
              <div className={css.spotPhotoRow}>
                {spot.photoKey ? (
                  <p className={css.receiptPhotoLine}>
                    <FormattedMessage id="HeroDrop.firsts.fingerprint.photoSaved" />
                  </p>
                ) : null}
                <input
                  id={fileId}
                  className={css.fileInput}
                  type="file"
                  accept="image/*"
                  disabled={upload[index] === 'uploading'}
                  onChange={onPickPhoto(index)}
                />
                <label
                  htmlFor={fileId}
                  className={css.photoButton}
                  aria-label={intl.formatMessage(
                    {
                      id: spot.photoKey
                        ? 'HeroDrop.firsts.fingerprint.photoChangeFor'
                        : 'HeroDrop.firsts.fingerprint.photoAddFor',
                    },
                    { number: index + 1 }
                  )}
                >
                  <FormattedMessage
                    id={
                      spot.photoKey
                        ? 'HeroDrop.firsts.fingerprint.photoChange'
                        : 'HeroDrop.firsts.fingerprint.photoAdd'
                    }
                  />
                </label>
              </div>
              {upload[index] === 'uploading' ? (
                <p className={css.hint} role="status">
                  <FormattedMessage id="HeroDrop.firsts.fingerprint.photoUploading" />
                </p>
              ) : null}
              {upload[index] === 'failed' ? (
                <p className={css.error} role="alert">
                  <FormattedMessage id="HeroDrop.firsts.fingerprint.photoFailed" />
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
      {error ? (
        <p id={errorId} className={css.error} role="alert">
          <FormattedMessage id={`HeroDrop.firsts.fingerprint.error.${error}`} />
        </p>
      ) : null}
    </fieldset>
  );
};

export default FingerprintProofPart;
