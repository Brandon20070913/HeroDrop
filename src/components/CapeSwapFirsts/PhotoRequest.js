import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useLocation } from 'react-router-dom';

import configFirsts from '../../config/configFirsts';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { firstsFetch, useFirst } from '../../util/capeswapFirsts';
import { imageLabelsOf } from '../../util/capeswapFirstsFields';
import {
  myPhotoRequestsOf,
  photoNoteError,
  photoRequestLabel,
  photoRequestsOf,
} from '../../util/capeswapProofCore';
import { fetchCurrentUser } from '../../ducks/user.duck';

import Modal from '../Modal/Modal';
import NamedLink from '../NamedLink/NamedLink';
import ListingPhotoWindow from './ListingPhotoWindow';
import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap Photo Request (2) on the listing page, for a signed-in buyer who isn't the seller:
 *
 * - "Request a photo": they pick an angle (Feet or base, Back, ...) and may add a short note.
 *   It is not a chat: the seller never sees who asked, and the note can't hold contact details.
 * - Their own requests for this listing, with how each went: waiting, "Answered: Feet or base"
 *   (which opens the new photo), or "The seller didn't add this photo" after 7 days.
 *
 * The site can't send custom emails, so this page is where buyers see the answer.
 */

const NOTE_ID = 'photo-request-note';
const NOTE_HELP_ID = 'photo-request-note-help';

const readOptions = () => ({
  openDays: configFirsts.photoRequestOpenDays,
  angles: configFirsts.photoRequestAngles,
});

// The listing photo added for a request, or null
const answeredImageOf = (listing, request) => {
  const label = photoRequestLabel(request.angle, request.id);
  const labels = imageLabelsOf(listing?.attributes?.publicData);
  return (listing?.images || []).find(img => labels[(img?.id?.uuid)] === label) || null;
};

const RequestForm = props => {
  const { requests, inProgress, error, onSubmit, onCancel } = props;
  const intl = useIntl();
  const [angle, setAngle] = useState(null);
  const [note, setNote] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const max = configFirsts.photoRequestNoteMax;
  const noteError = photoNoteError(note, max);
  const angleMissing = !angle;
  const openByAngle = requests
    .filter(r => r.status === 'open')
    .reduce((all, r) => ({ ...all, [r.angle]: r.count }), {});

  const handleSubmit = e => {
    e.preventDefault();
    if (angleMissing || noteError) {
      setShowErrors(true);
      return;
    }
    onSubmit({ angle, note: note.trim() });
  };

  return (
    <form className={css.requestForm} onSubmit={handleSubmit} noValidate>
      <fieldset className={css.requestAngles}>
        <legend className={css.requestLegend}>
          <FormattedMessage id="HeroDrop.firsts.photoRequest.angleLegend" />
        </legend>
        {configFirsts.photoRequestAngles.map(id => (
          <label key={id} className={css.requestAngle}>
            <input
              type="radio"
              name="photo-request-angle"
              value={id}
              checked={angle === id}
              onChange={() => setAngle(id)}
            />
            <span className={css.requestAngleText}>
              <FormattedMessage id={`HeroDrop.firsts.photoRequest.angle.${id}`} />
              {openByAngle[id] ? (
                <span className={css.requestAngleAsked}>
                  <FormattedMessage
                    id="HeroDrop.firsts.photoRequest.angleAsked"
                    values={{ count: openByAngle[id] }}
                  />
                </span>
              ) : null}
            </span>
          </label>
        ))}
        {showErrors && angleMissing ? (
          <p className={css.requestError} role="alert">
            <FormattedMessage id="HeroDrop.firsts.photoRequest.angleRequired" />
          </p>
        ) : null}
      </fieldset>

      <label className={css.requestNoteLabel} htmlFor={NOTE_ID}>
        <FormattedMessage id="HeroDrop.firsts.photoRequest.noteLabel" />
      </label>
      <input
        id={NOTE_ID}
        className={css.requestNote}
        type="text"
        value={note}
        maxLength={max}
        autoComplete="off"
        placeholder={intl.formatMessage({ id: 'HeroDrop.firsts.photoRequest.notePlaceholder' })}
        aria-describedby={NOTE_HELP_ID}
        aria-invalid={showErrors && noteError ? true : undefined}
        onChange={e => setNote(e.target.value)}
      />
      <p id={NOTE_HELP_ID} className={css.requestHint}>
        <FormattedMessage
          id="HeroDrop.firsts.photoRequest.noteHelp"
          values={{ count: note.length, max }}
        />
      </p>
      {showErrors && noteError ? (
        <p className={css.requestError} role="alert">
          <FormattedMessage id={`HeroDrop.firsts.photoRequest.noteError.${noteError}`} />
        </p>
      ) : null}
      {error ? (
        <p className={css.requestError} role="alert">
          <FormattedMessage id={`HeroDrop.firsts.photoRequest.error.${error}`} />
        </p>
      ) : null}

      <div className={css.requestButtons}>
        <button type="submit" className={css.requestSend} disabled={inProgress}>
          <FormattedMessage
            id={
              inProgress
                ? 'HeroDrop.firsts.photoRequest.sending'
                : 'HeroDrop.firsts.photoRequest.send'
            }
          />
        </button>
        <button type="button" className={css.requestCancel} onClick={onCancel}>
          <FormattedMessage id="HeroDrop.firsts.photoRequest.cancel" />
        </button>
      </div>
    </form>
  );
};

const KNOWN_ERRORS = ['daily-limit', 'listing-full', 'already-asked', 'not-open'];

/**
 * @component
 * @param {Object} props
 * @param {Object} props.listing with its images
 * @param {boolean} props.isOwnListing
 * @param {Object?} props.currentUser the signed-in user, with their private data
 * @param {Function} props.onManageDisableScrolling
 * @returns {JSX.Element|null}
 */
const PhotoRequest = props => {
  const { listing, isOwnListing, currentUser, onManageDisableScrolling, askButton = null } = props;
  const intl = useIntl();
  // Signed in at all. Only the browser knows: the server draws every page as signed out.
  const isAuthenticated = useSelector(state => !!state.auth?.isAuthenticated);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  const location = useLocation();
  const dispatch = useDispatch();
  const isOn = useFirst('photoRequest');
  // What the server answered last (newer than the listing and the user on the page)
  const [saved, setSaved] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [inProgress, setInProgress] = useState(false);
  const [error, setError] = useState(null);
  const [sent, setSent] = useState(null);
  const [photoOf, setPhotoOf] = useState(null);

  const listingId = listing?.id?.uuid;
  // Fix #15: with "Ask about this item" beside it, the section is "Questions before you buy"
  const title = (
    <h2 id="photo-request-title" className={css.photoRequestTitle}>
      <FormattedMessage
        id={askButton ? 'HeroDrop.item.questionsTitle' : 'HeroDrop.firsts.photoRequest.title'}
      />
    </h2>
  );
  // Until the page has loaded, draw what the server drew: the server never knows who is signed
  // in, so the user, "own listing" and the log-in link wait for the browser (like the template's
  // top bar). Otherwise React redraws the whole page.
  const user = mounted ? currentUser : null;
  const isOwn = mounted && isOwnListing;
  if (!isOn || !listingId || isOwn || !user?.id) {
    // A visitor who isn't signed in gets "Request a photo" too: it asks them to log in first.
    // Someone signed in whose details are still loading gets nothing yet.
    const loginToAsk =
      mounted &&
      isOn &&
      !!listingId &&
      !isAuthenticated &&
      !isOwn &&
      listing.attributes?.state === 'published';
    return askButton || loginToAsk ? (
      <section className={css.photoRequest} aria-labelledby="photo-request-title">
        {title}
        <div className={css.photoRequestActions}>
          {askButton}
          {loginToAsk ? (
            <NamedLink
              name="LoginPage"
              to={{ state: { from: location } }}
              className={css.photoRequestButton}
            >
              <FormattedMessage id="HeroDrop.firsts.photoRequest.button" />
            </NamedLink>
          ) : null}
        </div>
      </section>
    ) : null;
  }

  const now = Date.now();
  const requests = photoRequestsOf(
    saved ? { photoRequests: saved.photoRequests } : listing.attributes?.metadata,
    { now, ...readOptions() }
  );
  const mine = (saved
    ? myPhotoRequestsOf({ myPhotoRequests: saved.myPhotoRequests })
    : myPhotoRequestsOf(currentUser.attributes?.profile?.privateData)
  ).filter(r => r.listingId === listingId);
  const myRequests = mine
    .map(r => requests.find(req => req.id === r.requestId))
    .filter(Boolean)
    .filter((r, i, all) => all.findIndex(other => other.id === r.id) === i);
  const canAsk = listing.attributes?.state === 'published';

  const angleWords = angle =>
    intl.formatMessage({ id: `HeroDrop.firsts.photoRequest.angle.${angle}` });

  const onSubmit = ({ angle, note }) => {
    setInProgress(true);
    setError(null);
    firstsFetch('/api/firsts/photo-requests', { listingId, angle, note }).then(answer => {
      setInProgress(false);
      if (!answer.ok) {
        const reason = answer.reason || answer.error;
        setError(KNOWN_ERRORS.includes(reason) ? reason : 'failed');
        return;
      }
      setSaved({
        photoRequests: answer.photoRequests,
        myPhotoRequests: answer.myPhotoRequests,
      });
      setSent(answer.joined ? 'joined' : 'sent');
      setFormOpen(false);
      // The signed-in user's own list changed: other pages read it from there
      dispatch(fetchCurrentUser({ enforce: true, updateNotifications: false })).catch(() => null);
    });
  };

  const openPhoto = photoOf ? answeredImageOf(listing, photoOf) : null;

  return (
    <section className={css.photoRequest} aria-labelledby="photo-request-title">
      {title}

      {myRequests.length > 0 ? (
        <ul className={css.photoRequestList}>
          {myRequests.map(request => {
            const angle = angleWords(request.angle);
            const image = request.status === 'answered' ? answeredImageOf(listing, request) : null;
            return (
              <li key={request.id} className={css.photoRequestItem}>
                {request.status === 'answered' ? (
                  <>
                    <FormattedMessage
                      id="HeroDrop.firsts.photoRequest.statusAnswered"
                      values={{ angle }}
                    />
                    {image ? (
                      <>
                        {' '}
                        <button
                          type="button"
                          className={css.photoRequestLink}
                          onClick={() => setPhotoOf(request)}
                        >
                          <FormattedMessage id="HeroDrop.firsts.photoRequest.seePhoto" />
                        </button>
                      </>
                    ) : null}
                  </>
                ) : request.status === 'closed' ? (
                  <FormattedMessage
                    id="HeroDrop.firsts.photoRequest.statusClosed"
                    values={{ angle }}
                  />
                ) : (
                  <FormattedMessage
                    id="HeroDrop.firsts.photoRequest.statusOpen"
                    values={{ angle }}
                  />
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={css.photoRequestIntro}>
          <FormattedMessage id="HeroDrop.firsts.photoRequest.intro" />
        </p>
      )}

      {sent ? (
        <p className={css.photoRequestSent} role="status">
          <FormattedMessage
            id={
              sent === 'joined'
                ? 'HeroDrop.firsts.photoRequest.joined'
                : 'HeroDrop.firsts.photoRequest.sent'
            }
          />
        </p>
      ) : null}

      <div className={css.photoRequestActions}>
        {askButton}
        {canAsk ? (
          <button
            type="button"
            className={css.photoRequestButton}
            onClick={() => {
              setError(null);
              setFormOpen(true);
            }}
          >
            <FormattedMessage id="HeroDrop.firsts.photoRequest.button" />
          </button>
        ) : null}
      </div>

      <Modal
        id="CapeSwapPhotoRequest"
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        onManageDisableScrolling={onManageDisableScrolling}
        usePortal
      >
        {formOpen ? (
          <div className={css.flawWindow}>
            <h2 className={css.flawWindowTitle}>
              <FormattedMessage id="HeroDrop.firsts.photoRequest.windowTitle" />
            </h2>
            <p className={css.flawWindowText}>
              <FormattedMessage id="HeroDrop.firsts.photoRequest.windowText" />
            </p>
            <RequestForm
              requests={requests}
              inProgress={inProgress}
              error={error}
              onSubmit={onSubmit}
              onCancel={() => setFormOpen(false)}
            />
          </div>
        ) : null}
      </Modal>

      <ListingPhotoWindow
        id="CapeSwapPhotoRequestPhoto"
        image={openPhoto}
        title={
          photoOf ? (
            <FormattedMessage
              id="HeroDrop.firsts.photoRequest.photoLabel"
              values={{ angle: angleWords(photoOf.angle) }}
            />
          ) : null
        }
        alt={
          photoOf
            ? intl.formatMessage(
                { id: 'HeroDrop.firsts.photoRequest.photoLabel' },
                { angle: angleWords(photoOf.angle) }
              )
            : ''
        }
        onClose={() => setPhotoOf(null)}
        onManageDisableScrolling={onManageDisableScrolling}
      />
    </section>
  );
};

export default PhotoRequest;
