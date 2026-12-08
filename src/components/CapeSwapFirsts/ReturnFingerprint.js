import React, { useState } from 'react';

import configFirsts from '../../config/configFirsts';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { firstsFetch, firstsUploadPrivatePhoto, useFirst } from '../../util/capeswapFirsts';
import { cleanPhotoForUpload } from '../../util/capeswapPhotos';
import { isReturnPhotoKey, returnStateOf } from '../../util/capeswapProofCore';

import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap Return Fingerprint (16) on the order page, once the CapeSwap team approved a claim
 * as a return (server/api/capeswapFirsts/returns.js has the steps):
 *
 * - The buyer sees the seller's spot names (never the seller's photos) and photographs those
 *   spots. Only then is the seller told to send the prepaid return label.
 * - When the return arrives, the seller compares their close-ups with the buyer's photos and
 *   picks "Same item" or "Not the same item". "Not the same item" pauses the refund for the team.
 */

const formatDay = (intl, iso) =>
  iso ? intl.formatDate(new Date(iso), { weekday: 'short', month: 'short', day: 'numeric' }) : '';

const Message = ({ id, values }) => (
  <p className={css.returnText}>
    <FormattedMessage id={id} values={values} />
  </p>
);

// The buyer photographs the named spots
const BuyerPhotos = props => {
  const { transactionId, spots, onSaved } = props;
  const intl = useIntl();
  const [keys, setKeys] = useState(() => spots.map(() => null));
  const [upload, setUpload] = useState({});
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const busy = Object.values(upload).includes('uploading');
  const ready = keys.every(isReturnPhotoKey);

  const onPick = index => async e => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) {
      return;
    }
    setUpload(current => ({ ...current, [index]: 'uploading' }));
    try {
      const clean = await cleanPhotoForUpload(file, index + 1);
      const answer = await firstsUploadPrivatePhoto(clean, 'return-photo');
      if (!answer.ok || !isReturnPhotoKey(answer.key)) {
        throw new Error(answer.error || 'failed');
      }
      setKeys(current => current.map((k, i) => (i === index ? answer.key : k)));
      setUpload(current => ({ ...current, [index]: null }));
    } catch (err) {
      setUpload(current => ({ ...current, [index]: 'failed' }));
    }
  };

  const onSend = () => {
    if (!ready || busy) {
      setError('missing');
      return;
    }
    setSending(true);
    setError(null);
    firstsFetch('/api/firsts/returns/photos', { transactionId, keys }).then(answer => {
      setSending(false);
      if (!answer.ok || !answer.returnFingerprint) {
        setError('failed');
        return;
      }
      onSaved(answer.returnFingerprint);
    });
  };

  return (
    <>
      <Message id="HeroDrop.firsts.return.buyerPhotosIntro" />
      <ol className={css.returnSpots}>
        {spots.map((name, index) => {
          const inputId = `return-photo-${index}`;
          return (
            <li key={index} className={css.returnSpot}>
              <span className={css.returnSpotName}>{name}</span>
              <span className={css.returnSpotAction}>
                {keys[index] ? (
                  <span className={css.returnAdded}>
                    <FormattedMessage id="HeroDrop.firsts.return.photoAdded" />
                  </span>
                ) : null}
                <input
                  id={inputId}
                  className={css.returnFileInput}
                  type="file"
                  accept="image/*"
                  disabled={upload[index] === 'uploading' || sending}
                  onChange={onPick(index)}
                />
                <label
                  htmlFor={inputId}
                  className={css.returnButtonSmall}
                  aria-label={intl.formatMessage(
                    { id: 'HeroDrop.firsts.return.photoFor' },
                    { spot: name }
                  )}
                >
                  <FormattedMessage
                    id={
                      upload[index] === 'uploading'
                        ? 'HeroDrop.firsts.return.photoUploading'
                        : keys[index]
                        ? 'HeroDrop.firsts.return.photoChange'
                        : 'HeroDrop.firsts.return.photoAdd'
                    }
                  />
                </label>
              </span>
              {upload[index] === 'failed' ? (
                <p className={css.requestError} role="alert">
                  <FormattedMessage id="HeroDrop.firsts.return.photoFailed" />
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
      {error ? (
        <p className={css.requestError} role="alert">
          <FormattedMessage id={`HeroDrop.firsts.return.error.${error}`} />
        </p>
      ) : null}
      <button type="button" className={css.requestSend} disabled={sending || busy} onClick={onSend}>
        <FormattedMessage
          id={sending ? 'HeroDrop.firsts.return.sending' : 'HeroDrop.firsts.return.sendPhotos'}
        />
      </button>
    </>
  );
};

// The seller compares their close-ups with the buyer's photos
const SellerCompare = props => {
  const { transactionId, onSaved } = props;
  const intl = useIntl();
  const [photos, setPhotos] = useState(null);
  const [loading, setLoading] = useState(false);
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  const onOpen = () => {
    setLoading(true);
    setError(null);
    firstsFetch(
      `/api/firsts/returns/compare-photos?transactionId=${encodeURIComponent(transactionId)}`
    ).then(answer => {
      setLoading(false);
      if (!answer.ok || !Array.isArray(answer.spots)) {
        setError('failed');
        return;
      }
      setPhotos(answer.spots);
    });
  };

  const onAnswer = same => {
    setSending(true);
    setError(null);
    firstsFetch('/api/firsts/returns/compare', { transactionId, same, reason }).then(answer => {
      setSending(false);
      if (!answer.ok || !answer.returnFingerprint) {
        setError('failed');
        return;
      }
      onSaved(answer.returnFingerprint);
    });
  };

  if (!photos) {
    return (
      <>
        <Message id="HeroDrop.firsts.return.sellerCompareIntro" />
        {error ? (
          <p className={css.requestError} role="alert">
            <FormattedMessage id="HeroDrop.firsts.return.error.failed" />
          </p>
        ) : null}
        <button type="button" className={css.requestCancel} disabled={loading} onClick={onOpen}>
          <FormattedMessage
            id={loading ? 'HeroDrop.firsts.return.loading' : 'HeroDrop.firsts.return.compare'}
          />
        </button>
      </>
    );
  }

  const reasonId = `return-reason-${transactionId}`;
  return (
    <>
      <ul className={css.returnCompare}>
        {photos.map((spot, i) => (
          <li key={i} className={css.returnCompareRow}>
            <p className={css.returnSpotName}>{spot.name}</p>
            <div className={css.returnPair}>
              {[
                { url: spot.sellerUrl, label: 'HeroDrop.firsts.return.yourPhoto' },
                { url: spot.buyerUrl, label: 'HeroDrop.firsts.return.buyerPhoto' },
              ].map(side => (
                <figure key={side.label} className={css.returnFigure}>
                  {side.url ? (
                    <img
                      className={css.returnImage}
                      src={side.url}
                      alt={intl.formatMessage({ id: `${side.label}Alt` }, { spot: spot.name })}
                    />
                  ) : (
                    <span className={css.returnImageMissing}>
                      <FormattedMessage id="HeroDrop.firsts.return.photoMissing" />
                    </span>
                  )}
                  <figcaption className={css.returnCaption}>
                    <FormattedMessage id={side.label} />
                  </figcaption>
                </figure>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <label className={css.requestNoteLabel} htmlFor={reasonId}>
        <FormattedMessage id="HeroDrop.firsts.return.reasonLabel" />
      </label>
      <input
        id={reasonId}
        className={css.requestNote}
        type="text"
        value={reason}
        maxLength={200}
        autoComplete="off"
        onChange={e => setReason(e.target.value)}
      />
      {error ? (
        <p className={css.requestError} role="alert">
          <FormattedMessage id="HeroDrop.firsts.return.error.failed" />
        </p>
      ) : null}
      <div className={css.requestButtons}>
        <button
          type="button"
          className={css.requestSend}
          disabled={sending}
          onClick={() => onAnswer(true)}
        >
          <FormattedMessage id="HeroDrop.firsts.return.same" />
        </button>
        <button
          type="button"
          className={css.requestCancel}
          disabled={sending}
          onClick={() => onAnswer(false)}
        >
          <FormattedMessage id="HeroDrop.firsts.return.notSame" />
        </button>
      </div>
    </>
  );
};

/**
 * @component
 * @param {Object} props
 * @param {string} props.transactionId the order's ID (text)
 * @param {'customer'|'provider'} props.transactionRole
 * @param {Object?} props.metadata the order's metadata
 * @returns {JSX.Element|null}
 */
const ReturnFingerprint = props => {
  const { transactionId, transactionRole, metadata } = props;
  const intl = useIntl();
  const isOn = useFirst('returnFingerprint');
  // What the server answered last (newer than the order on the page)
  const [saved, setSaved] = useState(null);
  const state = returnStateOf(saved ? { returnFingerprint: saved } : metadata);
  if (!isOn || !transactionId || !state) {
    return null;
  }
  const isCustomer = transactionRole === 'customer';
  const { status, spots } = state;
  const values = {
    date: formatDay(intl, state.labelDueBy),
    days: configFirsts.returnShipDays,
    spots: spots.join(intl.formatMessage({ id: 'HeroDrop.firsts.return.spotJoiner' })),
  };
  const who = isCustomer ? 'buyer' : 'seller';

  let body;
  if (status === 'photos-needed') {
    body = isCustomer ? (
      <BuyerPhotos transactionId={transactionId} spots={spots} onSaved={setSaved} />
    ) : (
      <Message id="HeroDrop.firsts.return.sellerPhotosNeeded" values={values} />
    );
  } else if (status === 'label-due') {
    const labelWords = `HeroDrop.firsts.return.${who}LabelDue${
      spots.length ? '' : 'NoFingerprint'
    }`;
    body = (
      <>
        <Message id={labelWords} values={values} />
        {!isCustomer && state.buyerPhotos.length > 0 ? (
          <SellerCompare transactionId={transactionId} onSaved={setSaved} />
        ) : null}
      </>
    );
  } else {
    body = <Message id={`HeroDrop.firsts.return.${who}.${status}`} values={values} />;
  }

  return (
    <section className={css.returnPanel} aria-labelledby="return-fingerprint-title">
      <h2 id="return-fingerprint-title" className={css.photoRequestTitle}>
        <FormattedMessage id="HeroDrop.firsts.return.title" />
      </h2>
      {body}
    </section>
  );
};

export default ReturnFingerprint;
