import React, { useState } from 'react';
import { useDispatch } from 'react-redux';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { postJson, oneTapErrorId } from '../../util/capeswapOneTap';
import { prepareProofPhoto, PROOF_ACCEPT } from '../../util/capeswapPhotos';
import {
  OneTapCard,
  PillButton,
  Actions,
  StatusLine,
  styles,
} from '../CapeSwapOneTap/CapeSwapOneTap';

import css from './PhotoProof.module.css';

/**
 * The date a photo proof was taken, like "Dec 7".
 */
export const proofDateText = (date, intl) =>
  intl.formatDate(`${date}T12:00:00Z`, { month: 'short', day: 'numeric', timeZone: 'UTC' });

// Uploads the cleaned photo with the browser's Sharetribe SDK and adds it to the listing. The
// listing's photos are read again first: the page's copy can be older (a photo added since
// would otherwise be dropped).
const addPhotoToListing = (listingId, file) => (dispatch, getState, sdk) =>
  sdk.images.upload({ image: file }).then(uploaded => {
    const imageId = uploaded?.data?.data?.id;
    return sdk.ownListings.show({ id: listingId, include: ['images'] }).then(shown => {
      const current = (shown?.data?.data?.relationships?.images?.data || []).map(i => i.id);
      const images = [...current.filter(id => id?.uuid !== imageId?.uuid), imageId];
      return sdk.ownListings.update({ id: listingId, images }).then(() => imageId);
    });
  });

/**
 * CapeSwap feature 7, Photo proof: the seller gets a code (kept with the listing on the server
 * for at least 24 hours), takes a photo of the item with the code, and the AI checks it. Passed: the listing shows "Photo
 * proof · Dec 7" with the photo. Not sure: the photo goes to the CapeSwap team.
 *
 * @param {Object} props
 * @param {Object} props.listing the seller's own listing (id and images)
 * @param {Function} props.onDone called after the photo was added, to load the listing again
 */
const PhotoProof = ({ listing, onDone }) => {
  const intl = useIntl();
  const dispatch = useDispatch();
  const [state, setState] = useState({ status: 'idle' });
  const [file, setFile] = useState(null);
  const listingId = listing?.id?.uuid;

  const fail = error => setState({ status: 'error', error });

  const start = () => {
    setState({ status: 'starting' });
    setFile(null);
    postJson('/api/ai/photo-proof/start', { listingId }).then(data =>
      data && data.ok ? setState({ status: 'code', ...data }) : fail(data?.error)
    );
  };

  const check = () => {
    if (!file) {
      return;
    }
    const { code, expiresAt } = state;
    setState({ status: 'checking', code, expiresAt });
    let prepared = null;
    prepareProofPhoto(file)
      .then(ready => {
        prepared = ready;
        return postJson('/api/ai/photo-proof/check', { listingId, photo: ready.check });
      })
      .then(data => {
        if (!data || !data.ok) {
          return fail(data?.error);
        }
        if (data.outcome === 'failed') {
          return setState({ status: 'failed', why: data.why, reason: data.reason });
        }
        setState({ status: 'adding' });
        return dispatch(addPhotoToListing(listing.id, prepared.file))
          .then(imageId =>
            postJson('/api/ai/photo-proof/confirm', { result: data.result, imageId: imageId.uuid })
          )
          .then(confirmed => {
            if (!confirmed || !confirmed.ok) {
              return fail(confirmed?.error);
            }
            setState({ status: confirmed.state, date: confirmed.date });
            if (onDone) {
              onDone();
            }
          });
      })
      .catch(() => fail('failed'));
  };

  const working = ['starting', 'checking', 'adding'].includes(state.status);

  return (
    <OneTapCard
      title={intl.formatMessage({ id: 'HeroDrop.photoProof.title' })}
      intro={intl.formatMessage({ id: 'HeroDrop.photoProof.intro' })}
    >
      {state.status === 'idle' || state.status === 'error' ? (
        <>
          {state.status === 'error' ? (
            <StatusLine error>
              <FormattedMessage
                id={
                  state.error === 'expired'
                    ? 'HeroDrop.photoProof.expired'
                    : state.error === 'bad-request'
                    ? 'HeroDrop.photoProof.needPhotos'
                    : oneTapErrorId(state.error)
                }
              />
            </StatusLine>
          ) : null}
          <Actions>
            <PillButton type="button" variant="secondary" onClick={start}>
              <FormattedMessage id="HeroDrop.photoProof.button" />
            </PillButton>
          </Actions>
        </>
      ) : null}

      {state.status === 'code' || state.status === 'checking' ? (
        <>
          <div className={css.codeBox}>
            <span className={css.code} aria-label={state.code.split('').join(' ')}>
              {state.code}
            </span>
          </div>
          <ol className={css.steps}>
            <li>
              <FormattedMessage id="HeroDrop.photoProof.step1" />
            </li>
            <li>
              <FormattedMessage id="HeroDrop.photoProof.step2" />
            </li>
            <li>
              <FormattedMessage id="HeroDrop.photoProof.step3" />
            </li>
          </ol>
          <label className={styles.fieldLabel} htmlFor={`capeswapProof-${listingId}`}>
            <FormattedMessage id="HeroDrop.photoProof.photoLabel" />
          </label>
          <input
            id={`capeswapProof-${listingId}`}
            type="file"
            accept={PROOF_ACCEPT}
            onChange={e => setFile(e.target.files?.[0] || null)}
          />
          <Actions>
            <PillButton type="button" onClick={check} disabled={!file || working}>
              <FormattedMessage
                id={
                  state.status === 'checking'
                    ? 'HeroDrop.photoProof.checking'
                    : 'HeroDrop.photoProof.check'
                }
              />
            </PillButton>
          </Actions>
        </>
      ) : null}

      {state.status === 'starting' || state.status === 'adding' ? (
        <StatusLine>
          <FormattedMessage
            id={
              state.status === 'adding' ? 'HeroDrop.photoProof.adding' : 'HeroDrop.oneTap.working'
            }
          />
        </StatusLine>
      ) : null}

      {state.status === 'failed' ? (
        <>
          <StatusLine error>
            <FormattedMessage
              id={
                state.why === 'item'
                  ? 'HeroDrop.photoProof.failedItem'
                  : 'HeroDrop.photoProof.failedCode'
              }
            />
          </StatusLine>
          <Actions>
            <PillButton type="button" variant="secondary" onClick={start}>
              <FormattedMessage id="HeroDrop.photoProof.newCode" />
            </PillButton>
          </Actions>
        </>
      ) : null}

      {state.status === 'added' ? (
        <StatusLine>
          <FormattedMessage
            id="HeroDrop.photoProof.added"
            values={{ date: proofDateText(state.date, intl) }}
          />
        </StatusLine>
      ) : null}

      {state.status === 'review' ? (
        <StatusLine>
          <FormattedMessage id="HeroDrop.photoProof.review" />
        </StatusLine>
      ) : null}
    </OneTapCard>
  );
};

export default PhotoProof;
