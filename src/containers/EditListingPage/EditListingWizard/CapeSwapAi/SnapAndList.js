import React, { useEffect, useRef, useState } from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { postAi, shrinkPhoto, aiErrorMessageId } from '../../../../util/capeswapAi';
import { NamedLink } from '../../../../components';

import css from './SnapAndList.module.css';

const MAX_PHOTOS = 8;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const ACCEPT = 'image/jpeg,image/png,image/webp';
const IDENTIFIED_ORDER = [
  'brand',
  'line',
  'character',
  'itemNumber',
  'edition',
  'scale',
  'included',
  'itemCondition',
  'boxCondition',
];

let photoCounter = 0;

const Confidence = ({ level }) => (
  <span className={css.confidence}>
    <FormattedMessage id={`HeroDrop.ai.confidence.${level}`} />
  </span>
);

const PhotoThumb = props => {
  const { photo, onRemove, removable } = props;
  const intl = useIntl();
  return (
    <li className={css.thumb}>
      <img className={css.thumbImage} src={photo.previewUrl} alt="" />
      {photo.status === 'uploading' ? (
        <span className={css.thumbStatus}>
          <FormattedMessage id="HeroDrop.ai.snap.uploading" />
        </span>
      ) : photo.status === 'failed' ? (
        <span className={classNames(css.thumbStatus, css.thumbFailed)}>
          <FormattedMessage id="HeroDrop.ai.snap.uploadFailed" />
        </span>
      ) : null}
      {removable ? (
        <button
          type="button"
          className={css.thumbRemove}
          onClick={() => onRemove(photo.key)}
          aria-label={intl.formatMessage({ id: 'HeroDrop.ai.snap.removePhoto' })}
        >
          <span aria-hidden="true">×</span>
        </button>
      ) : null}
    </li>
  );
};

/**
 * "Moving from eBay? Import your listings ›": under Snap and list, or on its own when Snap and
 * list is off.
 */
export const EbayImportLink = ({ standalone }) => (
  <p className={classNames(css.importRow, { [css.importRowStandalone]: standalone })}>
    <span className={css.importText}>
      <FormattedMessage id="HeroDrop.ai.import.prompt" />
    </span>
    <NamedLink name="CapeSwapEbayImportPage" className={css.importLink}>
      <FormattedMessage id="HeroDrop.ai.import.link" />
    </NamedLink>
  </p>
);

export const SnapSummary = props => {
  const { suggestion, filledCount } = props;
  const { status, identified = {}, flaws = [], missing = [], knockoffSigns = [] } = suggestion;

  if (status === 'not-allowed' || status === 'not-collectible') {
    return (
      <div className={css.notice} role="status">
        <FormattedMessage
          id={
            status === 'not-allowed'
              ? 'HeroDrop.ai.snap.notAllowed'
              : 'HeroDrop.ai.snap.notCollectible'
          }
        />
      </div>
    );
  }

  const identifiedKeys = IDENTIFIED_ORDER.filter(key => identified[key]);

  return (
    <div className={css.summary}>
      <p className={css.done} role="status">
        <span className={css.doneTick} aria-hidden="true">
          ✓
        </span>
        <FormattedMessage id="HeroDrop.ai.snap.done" values={{ count: filledCount }} />
      </p>

      {knockoffSigns.length > 0 ? (
        <div className={css.privateWarning}>
          <h3 className={css.privateTitle}>
            <FormattedMessage id="HeroDrop.ai.snap.knockoffTitle" />
          </h3>
          <p className={css.privateText}>
            <FormattedMessage id="HeroDrop.ai.snap.knockoffIntro" />
          </p>
          <ul className={css.list}>
            {knockoffSigns.map(sign => (
              <li key={sign}>{sign}</li>
            ))}
          </ul>
          <p className={css.privateText}>
            <FormattedMessage id="HeroDrop.ai.snap.knockoffAdvice" />
          </p>
        </div>
      ) : null}

      {identifiedKeys.length > 0 ? (
        <section className={css.section}>
          <h3 className={css.sectionTitle}>
            <FormattedMessage id="HeroDrop.ai.snap.identifiedTitle" />
          </h3>
          <dl className={css.identified}>
            {identifiedKeys.map(key => (
              <div className={css.identifiedRow} key={key}>
                <dt>
                  <FormattedMessage id={`HeroDrop.ai.snap.identified.${key}`} />
                </dt>
                <dd>
                  {identified[key].value} <Confidence level={identified[key].confidence} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      <section className={css.section}>
        <h3 className={css.sectionTitle}>
          <FormattedMessage id="HeroDrop.ai.snap.flawsTitle" />
        </h3>
        {flaws.length > 0 ? (
          <ul className={css.list}>
            {flaws.map(flaw => (
              <li key={flaw}>{flaw}</li>
            ))}
          </ul>
        ) : (
          <p className={css.sectionText}>
            <FormattedMessage id="HeroDrop.ai.snap.noFlaws" />
          </p>
        )}
      </section>

      {missing.length > 0 ? (
        <section className={css.section}>
          <h3 className={css.sectionTitle}>
            <FormattedMessage id="HeroDrop.ai.snap.missingTitle" />
          </h3>
          <ul className={css.list}>
            {missing.map(note => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </section>
      ) : null}

      <p className={css.reviewNote}>
        {/* User friction #40: it said "on the last step", but the checks are on the price step
            (or the photos step in the older form order) */}
        <FormattedMessage id="HeroDrop.ai.snap.reviewNoteBeforePublish" />
      </p>
    </div>
  );
};

/**
 * CapeSwap AI: "Snap and list", at the top of the first step of the sell form.
 *
 * The seller adds 1 to 8 photos. They are uploaded to the listing like any photo, and a shrunk
 * copy goes to the site's server, which asks the AI for suggestions. The suggestions fill only
 * empty fields; the seller checks them all.
 *
 * @param {Object} props
 * @param {'new'|'gaps'} props.mode 'gaps': an imported draft that still needs photos
 * @param {boolean} props.showImportLink show "Import your listings" next to it
 * @param {Function} props.onImageUpload the sell form's photo upload ({ id, file }, config)
 * @param {Object} props.listingImageConfig
 * @param {Function} props.onFill (suggestion) => number of fields filled
 * @param {Function} props.onPhotosChange (uploadedImages, isUploading) => void
 */
const SnapAndList = props => {
  const {
    mode = 'new',
    showImportLink,
    onImageUpload,
    listingImageConfig,
    onFill,
    onPhotosChange,
  } = props;

  const [photos, setPhotos] = useState([]);
  const [phase, setPhase] = useState('pick'); // pick, working, done, error
  const [pickError, setPickError] = useState(null);
  const [error, setError] = useState(null);
  const [suggestion, setSuggestion] = useState(null);
  const [filledCount, setFilledCount] = useState(0);
  const photosRef = useRef(photos);
  photosRef.current = photos;

  // Free the photo previews when the box goes away
  useEffect(() => () => photosRef.current.forEach(p => URL.revokeObjectURL(p.previewUrl)), []);

  // Tell the form which photos are uploaded (to attach) and whether any are still uploading
  useEffect(() => {
    if (onPhotosChange) {
      onPhotosChange(
        photos.filter(p => p.status === 'uploaded' && p.image).map(p => p.image),
        photos.some(p => p.status === 'uploading')
      );
    }
  }, [photos]);

  const updatePhoto = (key, changes) =>
    setPhotos(current => current.map(p => (p.key === key ? { ...p, ...changes } : p)));

  const addFiles = fileList => {
    setPickError(null);
    const files = Array.from(fileList || []);
    const room = MAX_PHOTOS - photos.length;
    const usable = files.filter(
      f => ACCEPT.split(',').includes(f.type) && f.size <= MAX_FILE_BYTES
    );
    if (usable.length < files.length) {
      setPickError('HeroDrop.ai.snap.photoTypeError');
    } else if (usable.length > room) {
      setPickError('HeroDrop.ai.snap.tooManyPhotos');
    }
    const added = usable.slice(0, Math.max(0, room)).map(file => {
      photoCounter += 1;
      return {
        key: `snap_${Date.now()}_${photoCounter}`,
        file,
        previewUrl: URL.createObjectURL(file),
        status: 'ready',
        image: null,
      };
    });
    setPhotos(current => [...current, ...added]);
  };

  const removePhoto = key => {
    setPhotos(current => {
      const photo = current.find(p => p.key === key);
      if (photo) {
        URL.revokeObjectURL(photo.previewUrl);
      }
      return current.filter(p => p.key !== key);
    });
  };

  // Upload each photo to the listing, like the photos step does
  const uploadPhotos = list => {
    list
      .filter(p => p.status === 'ready' || p.status === 'failed')
      .forEach(photo => {
        updatePhoto(photo.key, { status: 'uploading' });
        Promise.resolve(onImageUpload({ id: photo.key, file: photo.file }, listingImageConfig))
          .then(result => {
            const image = result?.data || result;
            updatePhoto(
              photo.key,
              image?.imageId ? { status: 'uploaded', image } : { status: 'failed' }
            );
          })
          .catch(() => updatePhoto(photo.key, { status: 'failed' }));
      });
  };

  const askAi = async list => {
    setPhase('working');
    setError(null);
    let shrunk;
    try {
      shrunk = await Promise.all(list.map(p => shrinkPhoto(p.file)));
    } catch (e) {
      setError('bad-request');
      setPhase('error');
      return;
    }
    const result = await postAi('/api/ai/snap', { photos: shrunk });
    if (!result.ok) {
      setError(result.error || 'failed');
      setPhase('error');
      return;
    }
    const s = result.suggestion || {};
    const count = s.status === 'not-allowed' || s.status === 'not-collectible' ? 0 : onFill(s) || 0;
    setSuggestion(s);
    setFilledCount(count);
    setPhase('done');
  };

  const handleStart = () => {
    if (photos.length === 0) {
      return;
    }
    uploadPhotos(photos);
    askAi(photos);
  };

  const headingId = mode === 'gaps' ? 'HeroDrop.ai.snap.gapsTitle' : 'HeroDrop.ai.snap.title';
  const introId = mode === 'gaps' ? 'HeroDrop.ai.snap.gapsIntro' : 'HeroDrop.ai.snap.intro';
  const canEditPhotos = phase === 'pick';
  const inputId = 'capeswap-snap-photos';

  return (
    <section className={css.root} aria-labelledby="capeswap-snap-title">
      <h2 className={css.title} id="capeswap-snap-title">
        <FormattedMessage id={headingId} />
      </h2>
      <p className={css.intro}>
        <FormattedMessage id={introId} />
      </p>

      {photos.length > 0 ? (
        <ul className={css.thumbs}>
          {photos.map(photo => (
            <PhotoThumb
              key={photo.key}
              photo={photo}
              removable={canEditPhotos}
              onRemove={removePhoto}
            />
          ))}
        </ul>
      ) : null}

      {canEditPhotos && photos.length < MAX_PHOTOS ? (
        <div className={css.dropBox}>
          <input
            id={inputId}
            className={css.fileInput}
            type="file"
            accept={ACCEPT}
            multiple
            onChange={e => {
              addFiles(e.target.files);
              // Let the same file be picked again after it was removed
              e.target.value = '';
            }}
          />
          <label htmlFor={inputId} className={css.dropLabel}>
            <span className={css.plus} aria-hidden="true">
              +
            </span>
            <span className={css.dropText}>
              {photos.length === 0 ? (
                <FormattedMessage id="HeroDrop.ai.snap.addPhotos" />
              ) : (
                <FormattedMessage id="HeroDrop.ai.snap.addMorePhotos" />
              )}
            </span>
            <span className={css.dropHint}>
              <FormattedMessage
                id="HeroDrop.ai.snap.photoCount"
                values={{ count: photos.length, max: MAX_PHOTOS }}
              />
            </span>
          </label>
        </div>
      ) : null}

      {pickError ? (
        <p className={css.error} role="alert">
          <FormattedMessage id={pickError} values={{ max: MAX_PHOTOS }} />
        </p>
      ) : null}

      {phase === 'pick' ? (
        <button
          type="button"
          className={css.startButton}
          onClick={handleStart}
          disabled={photos.length === 0}
        >
          <FormattedMessage id="HeroDrop.ai.snap.start" />
        </button>
      ) : null}

      {phase === 'working' ? (
        <p className={css.working} role="status" aria-live="polite">
          <span className={css.spinner} aria-hidden="true" />
          <FormattedMessage id="HeroDrop.ai.snap.working" />
        </p>
      ) : null}

      {phase === 'error' ? (
        <div className={css.errorBox} role="alert">
          <p className={css.errorText}>
            <FormattedMessage id={aiErrorMessageId(error)} />
          </p>
          <p className={css.errorText}>
            <FormattedMessage id="HeroDrop.ai.snap.fillByHand" />
          </p>
          {['failed', 'timeout', 'busy'].includes(error) ? (
            <button type="button" className={css.retryButton} onClick={() => askAi(photos)}>
              <FormattedMessage id="HeroDrop.ai.snap.tryAgain" />
            </button>
          ) : null}
        </div>
      ) : null}

      {phase === 'done' && suggestion ? (
        <SnapSummary suggestion={suggestion} filledCount={filledCount} />
      ) : null}

      {phase === 'pick' ? (
        <p className={css.footnote}>
          <FormattedMessage id="HeroDrop.ai.snap.footnote" />
        </p>
      ) : null}

      {showImportLink ? <EbayImportLink /> : null}
    </section>
  );
};

export default SnapAndList;
