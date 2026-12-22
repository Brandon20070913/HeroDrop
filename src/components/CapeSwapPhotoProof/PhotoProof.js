import React, { useState } from 'react';
import { useDispatch } from 'react-redux';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { postJson } from '../../util/capeswapOneTap';
import { prepareProofPhoto, PROOF_ACCEPT, withTimeout } from '../../util/capeswapPhotos';
import {
  OneTapCard,
  PillButton,
  Actions,
  StatusLine,
  styles,
} from '../CapeSwapOneTap/CapeSwapOneTap';
import ProofSteps from './ProofSteps';

import css from './PhotoProof.module.css';

/**
 * The date a photo proof was taken, like "Dec 7".
 */
export const proofDateText = (date, intl) =>
  intl.formatDate(`${date}T12:00:00Z`, { month: 'short', day: 'numeric', timeZone: 'UTC' });

// How long each step may take before the seller is asked to try again, so the button never
// stays stuck on a slow phone connection
export const STEP_LIMITS_MS = {
  start: 30 * 1000,
  prepare: 45 * 1000,
  check: 75 * 1000,
  upload: 120 * 1000,
  confirm: 30 * 1000,
};

// The message for each kind of failure
const PROBLEM_IDS = {
  unreadable: 'HeroDrop.photoProof.problem.unreadable',
  mismatch: 'HeroDrop.photoProof.problem.mismatch',
  item: 'HeroDrop.photoProof.problem.item',
  'not-handwritten': 'HeroDrop.photoProof.problem.notHandwritten',
  busy: 'HeroDrop.photoProof.problem.busy',
  'limit-minute': 'HeroDrop.photoProof.problem.busy',
  'photo-type': 'HeroDrop.photoProof.problem.photoType',
  'photo-broken': 'HeroDrop.photoProof.problem.photoBroken',
  'too-large': 'HeroDrop.photoProof.problem.tooLarge',
  upload: 'HeroDrop.photoProof.problem.upload',
  timeout: 'HeroDrop.photoProof.problem.timeout',
  'new-code': 'HeroDrop.photoProof.problem.newCode',
  'no-photos': 'HeroDrop.photoProof.needPhotos',
  login: 'HeroDrop.oneTap.error.login',
  'limit-day': 'HeroDrop.oneTap.error.limitDay',
  off: 'HeroDrop.oneTap.error.resting',
};

/**
 * The text for a failure.
 *
 * @param {string} problem a check's why ('unreadable', 'mismatch', 'item'), a server error code
 *   or a browser one ('photo-type', 'upload', 'timeout' ...)
 * @param {Object?} values e.g. { code } for 'mismatch'
 * @returns {{ id: string, values?: Object }}
 */
export const problemFor = (problem, values) => ({
  id: PROBLEM_IDS[problem] || 'HeroDrop.photoProof.problem.failed',
  values,
});

// What preparing the photo can fail with, as the seller's message
const photoProblem = code =>
  ['photo-type', 'too-large', 'timeout'].includes(code) ? code : 'photo-broken';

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

const WORKING_IDS = {
  starting: 'HeroDrop.oneTap.working',
  preparing: 'HeroDrop.photoProof.preparing',
  checking: 'HeroDrop.photoProof.checking',
  adding: 'HeroDrop.photoProof.adding',
};

/**
 * CapeSwap feature 7, Photo proof: the seller gets a code (kept with the listing on the server
 * for at least 24 hours), takes a photo of the item with the code, and the AI checks it.
 * Passed: the listing shows "Photo proof · Dec 7" with the photo. When the AI is not sure, or
 * can't check right now: "Waiting for review", and the label shows once the CapeSwap team
 * approves the photo.
 *
 * @param {Object} props
 * @param {Object} props.listing the seller's own listing (id and images)
 * @param {Function} props.onDone called after the photo was added, to load the listing again
 */
const PhotoProof = ({ listing, onDone }) => {
  const intl = useIntl();
  const dispatch = useDispatch();
  // stage: idle, starting, code, preparing, checking, adding, added, review
  const [state, setState] = useState({ stage: 'idle' });
  const [file, setFile] = useState(null);
  // A new key empties the file picker, so the same photo can be picked again
  const [pickerKey, setPickerKey] = useState(0);
  const listingId = listing?.id?.uuid;
  // A photo saved earlier that still waits for the CapeSwap team, or that it didn't approve
  const savedMetadata = listing?.attributes?.metadata || {};
  const waitingBefore = !!savedMetadata.photoProofPending;
  const rejectedBefore = !waitingBefore && !!savedMetadata.photoProofRejected;

  const update = changes => setState(prev => ({ ...prev, ...changes }));
  const emptyPicker = () => {
    setFile(null);
    setPickerKey(k => k + 1);
  };

  const getCode = (notice = null) => {
    setState({ stage: 'starting' });
    emptyPicker();
    withTimeout(postJson('/api/ai/photo-proof/start', { listingId }), STEP_LIMITS_MS.start)
      .then(data =>
        data && data.ok
          ? setState({ stage: 'code', code: data.code, expiresAt: data.expiresAt, problem: notice })
          : setState({
              stage: 'idle',
              problem: problemFor(data?.error === 'bad-request' ? 'no-photos' : data?.error),
            })
      )
      .catch(e => setState({ stage: 'idle', problem: problemFor(e?.code) }));
  };

  // The last step: the server adds the label (or sends the photo for review)
  const finish = (result, imageId) => {
    update({ stage: 'adding', problem: null, retry: null });
    return withTimeout(
      postJson('/api/ai/photo-proof/confirm', { result, imageId }),
      STEP_LIMITS_MS.confirm
    )
      .then(confirmed => {
        if (confirmed && confirmed.ok) {
          setState({ stage: confirmed.state, date: confirmed.date });
          if (onDone) {
            onDone();
          }
        } else if (confirmed?.error === 'expired') {
          // The check's answer ran out: a new photo is checked again
          update({ stage: 'code', problem: problemFor('failed') });
          emptyPicker();
        } else {
          // The photo is on the listing: trying again only repeats this step
          update({
            stage: 'code',
            retry: { result, imageId },
            problem: problemFor(confirmed?.error),
          });
        }
      })
      .catch(e =>
        update({ stage: 'code', retry: { result, imageId }, problem: problemFor(e?.code) })
      );
  };

  const check = async () => {
    if (state.retry) {
      return finish(state.retry.result, state.retry.imageId);
    }
    if (!file) {
      return undefined;
    }
    const stopWith = (problem, values) => {
      update({ stage: 'code', problem: problemFor(problem, values) });
      emptyPicker();
    };
    try {
      update({ stage: 'preparing', problem: null });
      let prepared;
      try {
        prepared = await withTimeout(prepareProofPhoto(file), STEP_LIMITS_MS.prepare);
      } catch (e) {
        return stopWith(photoProblem(e?.code));
      }

      update({ stage: 'checking' });
      const data = await withTimeout(
        postJson('/api/ai/photo-proof/check', { listingId, photo: prepared.check }),
        STEP_LIMITS_MS.check
      );
      if (!data || !data.ok) {
        if (data?.error === 'expired') {
          // Every code of the listing ran out: show a new one at once
          return getCode(problemFor('new-code'));
        }
        return stopWith(data?.error);
      }
      if (data.outcome === 'failed') {
        return stopWith(data.why, { code: data.code || state.code });
      }

      update({ stage: 'adding' });
      let imageId;
      try {
        imageId = await withTimeout(
          dispatch(addPhotoToListing(listing.id, prepared.file)),
          STEP_LIMITS_MS.upload
        );
      } catch (e) {
        return stopWith(e?.code === 'timeout' ? 'timeout' : 'upload');
      }
      return finish(data.result, imageId.uuid);
    } catch (e) {
      return stopWith(e?.code === 'timeout' ? 'timeout' : 'failed');
    }
  };

  const { stage, problem } = state;
  const working = !!WORKING_IDS[stage];
  const showsCode = ['code', 'preparing', 'checking', 'adding'].includes(stage) && !!state.code;
  const until = state.expiresAt
    ? intl.formatDate(state.expiresAt, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : null;

  const problemLine =
    problem && !working ? (
      <StatusLine error>
        <FormattedMessage id={problem.id} values={problem.values} />
      </StatusLine>
    ) : null;
  const workingLine = working ? (
    <StatusLine className={css.working}>
      <FormattedMessage id={WORKING_IDS[stage]} />
    </StatusLine>
  ) : null;

  return (
    <OneTapCard
      title={intl.formatMessage({ id: 'HeroDrop.photoProof.title' })}
      intro={intl.formatMessage({ id: 'HeroDrop.photoProof.intro2' })}
    >
      {stage === 'idle' || stage === 'starting' ? (
        <>
          {(waitingBefore || rejectedBefore) && !problem ? (
            <StatusLine>
              <FormattedMessage
                id={waitingBefore ? 'HeroDrop.photoProof.waiting' : 'HeroDrop.photoProof.rejected'}
              />
            </StatusLine>
          ) : null}
          {problemLine}
          <Actions>
            <PillButton
              type="button"
              variant="secondary"
              onClick={() => getCode()}
              disabled={working}
            >
              <FormattedMessage id="HeroDrop.photoProof.button" />
            </PillButton>
          </Actions>
          {workingLine}
        </>
      ) : null}

      {showsCode ? (
        <>
          <div className={css.codeBox}>
            <span className={css.code} aria-label={state.code.split('').join(' ')}>
              {state.code}
            </span>
            {until ? (
              <span className={css.codeUntil}>
                <FormattedMessage id="HeroDrop.photoProof.codeUntil" values={{ time: until }} />
              </span>
            ) : null}
          </div>
          <ProofSteps code={state.code} className={css.stepsRow} listClassName={css.steps} />
          {state.retry ? null : (
            <>
              <label className={styles.fieldLabel} htmlFor={`capeswapProof-${listingId}`}>
                <FormattedMessage id="HeroDrop.photoProof.photoLabel" />
              </label>
              <input
                key={pickerKey}
                id={`capeswapProof-${listingId}`}
                type="file"
                accept={PROOF_ACCEPT}
                disabled={working}
                onChange={e => setFile(e.target.files?.[0] || null)}
              />
            </>
          )}
          {problemLine}
          <Actions>
            <PillButton type="button" onClick={check} disabled={working || (!file && !state.retry)}>
              <FormattedMessage
                id={
                  working
                    ? WORKING_IDS[stage]
                    : state.retry
                    ? 'HeroDrop.photoProof.tryAgain'
                    : 'HeroDrop.photoProof.check'
                }
              />
            </PillButton>
          </Actions>
          {workingLine}
        </>
      ) : null}

      {stage === 'added' ? (
        <StatusLine>
          <FormattedMessage
            id="HeroDrop.photoProof.added"
            values={{ date: proofDateText(state.date, intl) }}
          />
        </StatusLine>
      ) : null}

      {stage === 'review' ? (
        <StatusLine>
          <FormattedMessage id="HeroDrop.photoProof.waiting" />
        </StatusLine>
      ) : null}
    </OneTapCard>
  );
};

export default PhotoProof;
