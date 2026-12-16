import React, { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { apiBaseUrl } from '../../util/api';
import { firstsFetch } from '../../util/capeswapFirsts';
import { prepareProofPhoto, PROOF_ACCEPT, withTimeout } from '../../util/capeswapPhotos';
import { useReliability } from '../../util/capeswapSellerReliability';
import shipPhotoCore from '../../util/capeswapShipPhotoCore';
import configSellerReliability from '../../config/configSellerReliability';
import { addMarketplaceEntities } from '../../ducks/marketplaceData.duck';
import ProofSteps from '../CapeSwapPhotoProof/ProofSteps';

import css from '../CapeSwapFirsts/CapeSwapFirsts.module.css';

const overCents = configSellerReliability.shipPhotoProof?.overCents || 30000;

// The element the "I've shipped this order" button sends the seller to while the photo is missing
export const SHIP_PHOTO_ELEMENT_ID = 'capeswap-ship-photo';

// How long getting the photo ready and sending it may take before the seller is asked to try
// again, so the button never stays stuck
const PREPARE_MS = 45 * 1000;
const SEND_MS = 120 * 1000;

// The message for each kind of failure (HeroDrop.reliability.shipPhoto.error.*)
const ERROR_TEXTS = [
  'busy',
  'conflict',
  'failed',
  'login',
  'photo-broken',
  'photo-type',
  'setup-needed',
  'timeout',
  'too-large',
];
// The AI check's answers that ask for a new photo: Photo proof's own messages
// (HeroDrop.photoProof.problem.*), e.g. "That code doesn't match. Your code is ACD34."
const CHECK_PROBLEMS = ['unreadable', 'mismatch', 'item'];
const errorText = code => {
  if (CHECK_PROBLEMS.includes(code)) {
    return code;
  }
  if (code === 'limit-minute' || code === 'limit-day') {
    return 'busy';
  }
  if (code === 'not-found' || code === 'not-allowed') {
    return 'conflict';
  }
  return ERROR_TEXTS.includes(code) ? code : 'failed';
};

// The order again from Sharetribe, so the page knows the photo is saved
const reloadOrder = txId => (dispatch, getState, sdk) =>
  sdk?.transactions
    ? sdk.transactions
        .show({ id: txId }, { expand: true })
        .then(response => dispatch(addMarketplaceEntities(response)))
        .catch(() => null)
    : Promise.resolve(null);

const sendPhoto = (file, transactionId) => {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function' || !file) {
    return Promise.resolve({ ok: false, error: 'failed' });
  }
  return window
    .fetch(
      `${apiBaseUrl()}/api/capeswap/ship-photo?transactionId=${encodeURIComponent(transactionId)}`,
      {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': file.type || 'image/jpeg', Accept: 'application/json' },
        body: file,
      }
    )
    .then(res =>
      res
        .json()
        .catch(() => ({}))
        .then(json => ({ status: res.status, ...json, ok: res.ok && json?.ok !== false }))
    )
    .catch(() => ({ ok: false, error: 'failed' }));
};

/**
 * CapeSwap seller reliability, Build 3: photo proof before shipping, on the order page of an
 * order whose item price is over $300.
 *
 * - The seller, while the order waits to be shipped, sees a short code and takes one photo of
 *   the item next to it. Until the photo is saved, "I've shipped this order" brings them here
 *   (TransactionPage). The server checks it with Photo proof's AI check first: with no code it
 *   can read, another code or no item, it is not saved and the seller sees why.
 * - The buyer (and the seller) then see the photo, labeled "Photo taken before shipping".
 *
 * The photo is kept private: the server gives a link that works for 5 minutes, only to the
 * order's buyer and seller (and admins).
 *
 * @component
 * @param {Object} props
 * @param {Object} props.transactionId the order's ID (UUID)
 * @param {'customer'|'provider'} props.transactionRole
 * @param {boolean} props.waitsToShip the order is paid and not shipped yet
 * @param {Array<Object>?} props.lineItems
 * @param {Object?} props.protectedData
 * @param {Object?} props.metadata
 * @returns {JSX.Element|null}
 */
const ShipPhotoProof = props => {
  const { transactionId, transactionRole, waitsToShip, lineItems, protectedData, metadata } = props;
  const intl = useIntl();
  const dispatch = useDispatch();
  const isOn = useReliability('shipPhotoProof');
  const [answer, setAnswer] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const needed = shipPhotoCore.needsShipPhoto({ attributes: { lineItems, protectedData } });
  const saved = shipPhotoCore.shipPhotoOf(metadata);
  const isSeller = transactionRole === 'provider';
  const txId = transactionId?.uuid;
  // The seller needs the code while it waits to ship; anyone needs a link once it is saved
  const wanted = isOn && needed && !!txId && ((isSeller && waitsToShip) || !!saved);
  const savedKey = saved?.photoKey || null;

  useEffect(() => {
    if (!wanted) {
      return undefined;
    }
    let live = true;
    firstsFetch(`/api/capeswap/ship-photo?transactionId=${encodeURIComponent(txId)}`).then(got => {
      if (live) {
        setAnswer(got?.ok ? got : null);
        setLoadFailed(!got?.ok);
      }
    });
    return () => {
      live = false;
    };
  }, [wanted, txId, savedKey]);

  if (!wanted || (!answer && !loadFailed)) {
    return null;
  }

  const photo = answer?.photo || null;
  const code = answer?.code || null;

  const onPick = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) {
      return;
    }
    setBusy('preparing');
    setError(null);
    try {
      // Any kind of phone photo, made smaller and with no location or camera details
      let prepared;
      try {
        prepared = await withTimeout(prepareProofPhoto(file), PREPARE_MS);
      } catch (err) {
        const code = err?.code;
        setError(['photo-type', 'too-large', 'timeout'].includes(code) ? code : 'photo-broken');
        return;
      }
      setBusy('sending');
      const got = await withTimeout(sendPhoto(prepared.file, txId), SEND_MS);
      if (!got.ok) {
        setError(errorText(got.error));
        return;
      }
      setAnswer(got);
      dispatch(reloadOrder(transactionId));
    } catch (err) {
      setError(errorText(err?.code));
    } finally {
      setBusy(false);
    }
  };

  const takenOn = photo?.takenAt
    ? intl.formatDate(photo.takenAt, { month: 'short', day: 'numeric' })
    : null;
  const inputId = `${SHIP_PHOTO_ELEMENT_ID}-file`;

  return (
    <section
      id={SHIP_PHOTO_ELEMENT_ID}
      className={css.weatherPanel}
      aria-label={intl.formatMessage({ id: 'HeroDrop.reliability.shipPhoto.label' })}
      tabIndex={-1}
    >
      {isSeller && waitsToShip && code ? (
        <>
          <p className={css.headsUpLine}>
            <FormattedMessage
              id={
                photo
                  ? 'HeroDrop.reliability.shipPhoto.savedIntro'
                  : 'HeroDrop.reliability.shipPhoto.intro'
              }
              values={{
                amount: intl.formatNumber(overCents / 100, {
                  style: 'currency',
                  currency: 'USD',
                  maximumFractionDigits: 0,
                }),
              }}
            />
          </p>
          <p className={css.headsUpLine}>
            <FormattedMessage
              id="HeroDrop.reliability.shipPhoto.code"
              values={{ code: <strong>{code}</strong> }}
            />
          </p>
          <ProofSteps code={code} listClassName={css.checkoutHint} />
          <p className={css.checkoutHint}>
            <FormattedMessage id="HeroDrop.reliability.shipPhoto.buyerSees" />
          </p>
          <div className={css.requestButtons}>
            <input
              id={inputId}
              className={css.returnFileInput}
              type="file"
              accept={PROOF_ACCEPT}
              disabled={!!busy}
              onChange={onPick}
            />
            <label
              htmlFor={inputId}
              className={photo ? css.returnButtonSmall : css.requestSend}
              aria-disabled={busy ? 'true' : undefined}
            >
              <FormattedMessage
                id={
                  busy === 'preparing'
                    ? 'HeroDrop.reliability.shipPhoto.preparing'
                    : busy
                    ? 'HeroDrop.reliability.shipPhoto.sending'
                    : photo
                    ? 'HeroDrop.reliability.shipPhoto.again'
                    : 'HeroDrop.reliability.shipPhoto.add'
                }
              />
            </label>
          </div>
          {busy ? (
            <p className={css.checkoutHint} role="status">
              <FormattedMessage
                id={
                  busy === 'preparing'
                    ? 'HeroDrop.reliability.shipPhoto.preparing'
                    : 'HeroDrop.reliability.shipPhoto.sending'
                }
              />
            </p>
          ) : null}
        </>
      ) : null}
      {photo ? (
        <div className={css.returnPair}>
          <figure className={css.returnFigure}>
            {photo.url ? (
              <img
                className={css.returnImage}
                src={photo.url}
                alt={intl.formatMessage({ id: 'HeroDrop.reliability.shipPhoto.alt' })}
              />
            ) : (
              <span className={css.returnImageMissing}>
                <FormattedMessage id="HeroDrop.reliability.shipPhoto.noLink" />
              </span>
            )}
            <figcaption className={css.returnCaption}>
              <strong>
                <FormattedMessage id="HeroDrop.reliability.shipPhoto.caption" />
              </strong>
              {takenOn ? (
                <>
                  <br />
                  <FormattedMessage
                    id={
                      photo.code
                        ? 'HeroDrop.reliability.shipPhoto.takenWithCode'
                        : 'HeroDrop.reliability.shipPhoto.taken'
                    }
                    values={{ date: takenOn, code: photo.code }}
                  />
                </>
              ) : null}
            </figcaption>
          </figure>
        </div>
      ) : null}
      {loadFailed ? (
        <p className={css.requestError} role="alert">
          <FormattedMessage id="HeroDrop.reliability.shipPhoto.error.load" />
        </p>
      ) : null}
      {error ? (
        <p className={css.requestError} role="alert">
          {CHECK_PROBLEMS.includes(error) ? (
            <FormattedMessage id={`HeroDrop.photoProof.problem.${error}`} values={{ code }} />
          ) : (
            <FormattedMessage id={`HeroDrop.reliability.shipPhoto.error.${error}`} />
          )}
        </p>
      ) : null}
    </section>
  );
};

export default ShipPhotoProof;
