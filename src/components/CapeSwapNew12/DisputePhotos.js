import React, { useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { apiBaseUrl } from '../../util/api';
import { firstsFetch } from '../../util/capeswapFirsts';
import { prepareProofPhoto, PROOF_ACCEPT, withTimeout } from '../../util/capeswapPhotos';
import { useNew12 } from '../../util/capeswapNew12';
import { sealedSettingsOf } from '../../ducks/capeswapSealed.duck';
import { originalDetailsHeaderOf, originalHeaders } from '../../util/capeswapOriginalPhoto';

import firstsCss from '../CapeSwapFirsts/CapeSwapFirsts.module.css';
import css from './DisputePhotos.module.css';

// How long getting one photo ready and sending it may take before the buyer is asked to try
// again, so the button never stays stuck
const PREPARE_MS = 45 * 1000;
const SEND_MS = 120 * 1000;

// The message for each kind of failure (HeroDrop.new12.disputePhotos.error.*)
const ERROR_TEXTS = [
  'busy',
  'conflict',
  'failed',
  'full',
  'login',
  'photo-broken',
  'photo-type',
  'setup-needed',
  'timeout',
  'too-large',
];
export const errorText = code => {
  if (code === 'limit-minute' || code === 'limit-day') {
    return 'busy';
  }
  if (code === 'not-found' || code === 'not-allowed') {
    return 'conflict';
  }
  return ERROR_TEXTS.includes(code) ? code : 'failed';
};

const addressOf = transactionId =>
  `/api/capeswap/dispute-photos?transactionId=${encodeURIComponent(transactionId)}`;

const sendPhoto = (file, transactionId, original = null) => {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function' || !file) {
    return Promise.resolve({ ok: false, error: 'failed' });
  }
  return window
    .fetch(`${apiBaseUrl()}${addressOf(transactionId)}`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': file.type || 'image/jpeg',
        Accept: 'application/json',
        // Anti-swap round 2, gap 3: the original photo's fingerprint and details
        ...originalHeaders(original),
      },
      body: file,
    })
    .then(res =>
      res
        .json()
        .catch(() => ({}))
        .then(json => ({ status: res.status, ...json, ok: res.ok && json?.ok !== false }))
    )
    .catch(() => ({ ok: false, error: 'failed' }));
};

/**
 * Anti-swap round 2, gap 3: claim photos must be original. Shown wherever a buyer adds claim
 * photos while ANTI_SWAP_PLUS is on.
 * TODO: Brandon + lawyer review before prod (denial and suspension are new rules).
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className
 * @returns {JSX.Element|null}
 */
export const OriginalPhotosNotice = ({ className }) => (
  <p className={classNames(className || css.originalNotice)} role="note">
    <strong>
      <FormattedMessage id="CapeSwapAntiSwap.claim.originalTitle" />
    </strong>{' '}
    <FormattedMessage id="CapeSwapAntiSwap.claim.originalText" />
  </p>
);

/**
 * CapeSwap new 12, feature 9: photos inside "Report a problem" (user friction 47).
 *
 * The buyer adds photos of the problem, several at once, up to the order's limit. Each one is
 * made smaller and loses its location and camera details before it is sent; the server keeps it
 * private. Only the buyer and the site's admins can see them. Shows nothing while the feature is
 * off.
 *
 * @component
 * @param {Object} props
 * @param {string} props.transactionId the order's ID (UUID)
 * @param {string} props.idPrefix makes the file field's id unique on the page
 * @param {Function?} props.onCountChange called with how many photos the order has
 * @param {string?} props.titleId the heading's text
 * @param {string?} props.className e.g. the order page's card look
 * @returns {JSX.Element|null}
 */
const DisputePhotos = props => {
  const {
    transactionId,
    idPrefix = 'dispute',
    onCountChange,
    titleId,
    className,
    showOriginalNotice = true,
  } = props;
  const intl = useIntl();
  const isOn = useNew12('disputePhotos');
  // Anti-swap round 2: original photos only, and their fingerprints sent along
  const antiSwap = useSelector(sealedSettingsOf).antiSwap === true;
  const [answer, setAnswer] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [leftOut, setLeftOut] = useState(0);
  const countChange = useRef(onCountChange);
  countChange.current = onCountChange;

  const wanted = isOn && typeof transactionId === 'string' && transactionId !== '';

  useEffect(() => {
    if (!wanted) {
      return undefined;
    }
    let live = true;
    firstsFetch(addressOf(transactionId)).then(got => {
      if (live) {
        setAnswer(got?.ok ? got : null);
        setLoadFailed(!got?.ok);
      }
    });
    return () => {
      live = false;
    };
  }, [wanted, transactionId]);

  const count = answer?.photos?.length || 0;
  useEffect(() => {
    if (countChange.current) {
      countChange.current(count);
    }
  }, [count]);

  if (!wanted || (!answer && !loadFailed)) {
    return null;
  }

  const photos = answer?.photos || [];
  const max = answer?.max || 0;
  const canAdd = !!answer?.canAdd;
  if (answer && !canAdd && photos.length === 0) {
    return null;
  }
  const inputId = `${idPrefix}-dispute-photos`;
  const headingId = `${inputId}-title`;

  const onPick = async e => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    if (picked.length === 0) {
      return;
    }
    const room = Math.max(0, max - photos.length);
    const files = picked.slice(0, room);
    setLeftOut(picked.length - files.length);
    setError(null);
    if (files.length === 0) {
      setError('full');
      return;
    }
    try {
      // One at a time, so a phone on a slow connection isn't asked to send them all at once
      for (let i = 0; i < files.length; i += 1) {
        const step = { number: i + 1, total: files.length };
        setBusy({ ...step, stage: 'preparing' });
        // Read before the photo is made smaller (it loses its camera details then)
        const original = antiSwap ? await originalDetailsHeaderOf(files[i]) : null;
        let prepared;
        try {
          prepared = await withTimeout(prepareProofPhoto(files[i]), PREPARE_MS);
        } catch (err) {
          const code = err?.code;
          setError(['photo-type', 'too-large', 'timeout'].includes(code) ? code : 'photo-broken');
          return;
        }
        setBusy({ ...step, stage: 'sending' });
        const got = await withTimeout(sendPhoto(prepared.file, transactionId, original), SEND_MS);
        if (!got.ok) {
          setError(errorText(got.error));
          return;
        }
        setAnswer(got);
      }
    } catch (err) {
      setError(errorText(err?.code));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className={classNames(className || css.root)} aria-labelledby={headingId}>
      <h3 id={headingId} className={css.title}>
        <FormattedMessage id={titleId || 'HeroDrop.new12.disputePhotos.title'} />
      </h3>
      {canAdd || photos.length > 0 ? (
        <p className={firstsCss.checkoutHint}>
          <FormattedMessage id="HeroDrop.new12.disputePhotos.hint" values={{ max }} />
        </p>
      ) : null}
      {antiSwap && canAdd && showOriginalNotice ? <OriginalPhotosNotice /> : null}
      {photos.length > 0 ? (
        <>
          <ul className={css.grid}>
            {photos.map((photo, i) => (
              <li key={photo.url || `photo-${i}`} className={firstsCss.returnFigure}>
                {photo.url ? (
                  <img
                    className={firstsCss.returnImage}
                    src={photo.url}
                    alt={intl.formatMessage(
                      { id: 'HeroDrop.new12.disputePhotos.alt' },
                      { number: i + 1 }
                    )}
                  />
                ) : (
                  <span className={firstsCss.returnImageMissing}>
                    <FormattedMessage id="HeroDrop.new12.disputePhotos.noLink" />
                  </span>
                )}
              </li>
            ))}
          </ul>
          <p className={firstsCss.checkoutHint}>
            <FormattedMessage
              id="HeroDrop.new12.disputePhotos.count"
              values={{ count: photos.length, max }}
            />
          </p>
        </>
      ) : null}
      {canAdd ? (
        <div className={firstsCss.requestButtons}>
          <input
            id={inputId}
            className={firstsCss.returnFileInput}
            type="file"
            accept={PROOF_ACCEPT}
            multiple
            disabled={!!busy}
            onChange={onPick}
          />
          <label
            htmlFor={inputId}
            className={firstsCss.returnButtonSmall}
            aria-disabled={busy ? 'true' : undefined}
          >
            <FormattedMessage
              id={
                photos.length > 0
                  ? 'HeroDrop.new12.disputePhotos.addMore'
                  : 'HeroDrop.new12.disputePhotos.add'
              }
            />
          </label>
        </div>
      ) : null}
      {busy ? (
        <p className={firstsCss.checkoutHint} role="status">
          <FormattedMessage
            id={`HeroDrop.new12.disputePhotos.${busy.stage}`}
            values={{ number: busy.number, total: busy.total }}
          />
        </p>
      ) : null}
      {leftOut > 0 && !busy ? (
        <p className={firstsCss.checkoutHint} role="status">
          <FormattedMessage
            id="HeroDrop.new12.disputePhotos.leftOut"
            values={{ count: leftOut, max }}
          />
        </p>
      ) : null}
      {loadFailed ? (
        <p className={firstsCss.requestError} role="alert">
          <FormattedMessage id="HeroDrop.new12.disputePhotos.error.load" />
        </p>
      ) : null}
      {error ? (
        <p className={firstsCss.requestError} role="alert">
          <FormattedMessage id={`HeroDrop.new12.disputePhotos.error.${error}`} values={{ max }} />
        </p>
      ) : null}
    </section>
  );
};

export default DisputePhotos;
