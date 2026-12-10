import React, { useEffect, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useFeature22 } from '../../util/capeswapFeatures22';
import {
  SHOTS_APPROVED,
  SHOTS_NONE,
  SHOTS_PER_REVIEW,
  SHOTS_REJECTED,
  SHOTS_WAITING,
  SHOT_FILE_TYPES,
  sendShelfShots,
  shotFileProblem,
  shotsStateOf,
} from '../../util/capeswapShelfShots';

import css from './CapeSwapShelfShots.module.css';

const ERROR_IDS = {
  already: 'HeroDrop.shelfShots.panel.error.already',
  'no-review': 'HeroDrop.shelfShots.panel.error.noReview',
  'too-large': 'HeroDrop.shelfShots.panel.error.size',
  size: 'HeroDrop.shelfShots.panel.error.size',
  type: 'HeroDrop.shelfShots.panel.error.type',
};

/**
 * CapeSwap Shelf shot reviews (22 features, 22), on the buyer's order page: once the buyer has
 * left their review, "Add shelf photos to your review" with up to 2 photos. After sending,
 * the box says where the photos stand: waiting for approval, on the seller's shop, or not
 * approved (the buyer can then send other ones).
 *
 * @component
 * @param {Object} props
 * @param {string} props.transactionId
 * @param {'customer'|'provider'} props.transactionRole
 * @param {Array<Object>} props.transitions the order's steps so far
 * @param {Object?} props.metadata the order's metadata
 * @param {Function?} props.send for tests: (transactionId, files) => Promise
 * @returns {JSX.Element|null}
 */
const ShelfShotsPanel = props => {
  const { transactionId, transactionRole, transitions = [], metadata, send } = props;
  const intl = useIntl();
  const dispatch = useDispatch();
  const isOn = useFeature22('shelfShots');
  const [picked, setPicked] = useState([]); // [{ file, preview }]
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [sent, setSent] = useState(false);
  const previews = useRef([]);

  // The previews are let go of when the box leaves the page
  useEffect(() => () => previews.current.forEach(url => window.URL.revokeObjectURL(url)), []);

  if (!isOn || transactionRole !== 'customer' || !transactionId) {
    return null;
  }
  const state = sent ? SHOTS_WAITING : shotsStateOf({ transitions, metadata });
  if (state === SHOTS_NONE) {
    return null;
  }

  const onPick = e => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    setError(null);
    const room = SHOTS_PER_REVIEW - picked.length;
    const problem = files.map(shotFileProblem).find(Boolean);
    if (problem) {
      setError(problem);
      return;
    }
    const added = files.slice(0, room).map(file => {
      const preview = window.URL.createObjectURL(file);
      previews.current.push(preview);
      return { file, preview };
    });
    setPicked(now => [...now, ...added].slice(0, SHOTS_PER_REVIEW));
  };
  const remove = preview => {
    window.URL.revokeObjectURL(preview);
    setPicked(now => now.filter(p => p.preview !== preview));
  };
  const onSend = () => {
    if (busy || picked.length === 0) {
      return;
    }
    setBusy(true);
    setError(null);
    const files = picked.map(p => p.file);
    const sending = send
      ? send(transactionId, files)
      : dispatch(sendShelfShots(transactionId, files));
    Promise.resolve(sending).then(answer => {
      setBusy(false);
      if (answer?.ok) {
        setSent(true);
        setPicked([]);
      } else {
        setError(answer?.error || 'failed');
      }
    });
  };

  const title = (
    <h3 className={css.panelTitle}>
      <FormattedMessage id="HeroDrop.shelfShots.panel.title" />
    </h3>
  );
  if (state === SHOTS_WAITING || state === SHOTS_APPROVED) {
    return (
      <section className={css.panel}>
        {title}
        <p className={css.panelText} role="status">
          <FormattedMessage id={`HeroDrop.shelfShots.panel.${state}`} />
        </p>
      </section>
    );
  }

  const isFull = picked.length >= SHOTS_PER_REVIEW;
  return (
    <section className={css.panel}>
      {title}
      {state === SHOTS_REJECTED ? (
        <p className={css.panelText}>
          <FormattedMessage id="HeroDrop.shelfShots.panel.rejected" />
        </p>
      ) : null}
      <p className={css.panelText} id="shelf-shots-help">
        <FormattedMessage id="HeroDrop.shelfShots.panel.text" values={{ max: SHOTS_PER_REVIEW }} />
      </p>
      {picked.length > 0 ? (
        <ul className={css.previews}>
          {picked.map((p, i) => (
            <li key={p.preview} className={css.preview}>
              <img
                className={css.previewImage}
                src={p.preview}
                alt={intl.formatMessage(
                  { id: 'HeroDrop.shelfShots.panel.previewAlt' },
                  { number: i + 1 }
                )}
              />
              <button
                type="button"
                className={css.previewRemove}
                onClick={() => remove(p.preview)}
                disabled={busy}
                aria-label={intl.formatMessage(
                  { id: 'HeroDrop.shelfShots.panel.remove' },
                  { number: i + 1 }
                )}
              >
                <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className={css.panelButtons}>
        <input
          id="shelf-shots-file"
          className={css.fileInput}
          type="file"
          accept={SHOT_FILE_TYPES.join(',')}
          multiple
          onChange={onPick}
          disabled={busy || isFull}
          aria-describedby="shelf-shots-help"
        />
        <label className={css.fileButton} htmlFor="shelf-shots-file">
          <FormattedMessage
            id={
              picked.length > 0
                ? 'HeroDrop.shelfShots.panel.pickMore'
                : 'HeroDrop.shelfShots.panel.pick'
            }
          />
        </label>
        {picked.length > 0 ? (
          <button type="button" className={css.sendButton} onClick={onSend} disabled={busy}>
            <FormattedMessage
              id={busy ? 'HeroDrop.shelfShots.panel.sending' : 'HeroDrop.shelfShots.panel.send'}
              values={{ count: picked.length }}
            />
          </button>
        ) : null}
      </div>
      {error ? (
        <p className={css.panelError} role="alert">
          <FormattedMessage id={ERROR_IDS[error] || 'HeroDrop.shelfShots.panel.error.failed'} />
        </p>
      ) : null}
    </section>
  );
};

export default ShelfShotsPanel;
