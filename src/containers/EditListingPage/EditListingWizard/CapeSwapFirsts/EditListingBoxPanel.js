import React, { useRef, useState } from 'react';
import classNames from 'classnames';

import configFirsts from '../../../../config/configFirsts';
import { FormattedMessage } from '../../../../util/reactIntl';
import { cleanPhotoForUpload } from '../../../../util/capeswapPhotos';
import {
  BOX_FACES,
  BOX_FLAW_TYPES,
  cleanBoxFlaws,
  sortBoxFlaws,
} from '../../../../util/capeswapFirstsCore';
import { listingImageApiId, listingImageIdString } from '../../EditListingPage.shared';

import { Button, H3, ResponsiveImage } from '../../../../components';
import BoxDrawing from '../../../../components/CapeSwapFirsts/BoxDrawing';

import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap Box Condition Map (1): the "Box condition" step of the sell form, for an item with a
 * box (not loose, not a graded slab).
 *
 * The seller taps the box drawing where a flaw is, picks the flaw type and the photo that shows
 * it (or adds a close-up, which joins the listing photos), and may add a short note. Up to 12
 * dots. Or one tap on "No box flaws". One or the other is needed.
 *
 * Saved in the listing's public data:
 *   boxFlaws: [{ face, x, y, type, imageIndex, note }] in reading order, or []
 *   boxNoFlaws: true or false
 * imageIndex is the photo's place in the listing photos (0 is the first).
 *
 * Without a mouse: the "Add a dot on the front / side / top" buttons drop a dot in the middle
 * of that face, and the arrow keys move the dot in focus.
 */

const MOVE_STEP = 0.04;
const imageIdOf = image => listingImageIdString(listingImageApiId(image));
const clamp01 = n => Math.min(1, Math.max(0, Math.round(n * 1000) / 1000));

// The saved dots, with the photo each points at as an image ID (safe while photos are added)
const dotsFromSaved = (publicData, listingImages) =>
  cleanBoxFlaws(publicData?.boxFlaws, {
    maxDots: configFirsts.boxMapMaxDots,
    noteMax: configFirsts.boxMapNoteMaxLength,
  }).map((flaw, i) => ({
    key: `saved-${i}`,
    face: flaw.face,
    x: flaw.x,
    y: flaw.y,
    type: flaw.type,
    note: flaw.note,
    imageId: flaw.imageIndex != null ? listingImages[flaw.imageIndex]?.id?.uuid || null : null,
  }));

const Thumb = ({ image, variantPrefix, alt }) => {
  const variants = image?.attributes?.variants || {};
  const names = Object.keys(variants).filter(name => name.startsWith(variantPrefix));
  return names.length > 0 ? (
    <ResponsiveImage
      rootClassName={css.thumbImage}
      image={image}
      variants={names}
      alt={alt}
      sizes="64px"
    />
  ) : (
    <span className={css.thumbEmpty} role="img" aria-label={alt} />
  );
};

/**
 * @component
 * @param {Object} props panel props from EditListingWizardTab, with images, onImageUpload and
 *   listingImageConfig
 * @returns {JSX.Element}
 */
const EditListingBoxPanel = props => {
  const {
    className,
    listing,
    images = [],
    onImageUpload,
    listingImageConfig,
    disabled,
    ready,
    onSubmit,
    submitButtonText,
    panelUpdated,
    updateInProgress,
    errors = {},
    updatePageTitle: UpdatePageTitle,
    intl,
    trustLevel = null,
  } = props;

  const publicData = listing?.attributes?.publicData || {};
  const listingImages = listing?.images || [];
  const maxDots = configFirsts.boxMapMaxDots;
  const noteMax = configFirsts.boxMapNoteMaxLength;
  const variantPrefix = listingImageConfig?.variantPrefix || 'listing-card';

  const [dots, setDots] = useState(() => dotsFromSaved(publicData, listingImages));
  const [noFlaws, setNoFlaws] = useState(publicData.boxNoFlaws === true);
  const [selectedKey, setSelectedKey] = useState(null);
  const [uploadingKey, setUploadingKey] = useState(null);
  const [uploadFailedKey, setUploadFailedKey] = useState(null);
  const [showErrors, setShowErrors] = useState(false);
  const [message, setMessage] = useState(null);
  const nextKey = useRef(0);
  // Close-ups uploaded here: saved with the listing only while a dot points at them
  const uploadedHere = useRef(new Set());

  const t = (id, values) => intl.formatMessage({ id: `HeroDrop.firsts.boxMap.${id}` }, values);
  const faceWord = face => t(`faceInSentence.${face}`);
  const typeWord = type => (type ? t(`typeInSentence.${type}`) : t('typeInSentence.unset'));

  // Reading order, as buyers will see the dots: front, side, top; top to bottom, left to right
  const ordered = sortBoxFlaws(dots);
  const numberOf = key => ordered.findIndex(d => d.key === key) + 1;
  const photoNumberOf = imageId => {
    const index = images.findIndex(img => imageIdOf(img) === imageId);
    return index >= 0 ? index + 1 : null;
  };

  const updateDot = (key, changes) =>
    setDots(current => current.map(d => (d.key === key ? { ...d, ...changes } : d)));

  const addDot = (face, x, y) => {
    if (noFlaws) {
      return;
    }
    if (dots.length >= maxDots) {
      setMessage(t('maxReached', { max: maxDots }));
      return;
    }
    nextKey.current += 1;
    const key = `new-${nextKey.current}`;
    setDots(current => [...current, { key, face, x, y, type: '', note: '', imageId: null }]);
    setSelectedKey(key);
    setMessage(null);
  };

  const removeDot = key => {
    setDots(current => current.filter(d => d.key !== key));
    if (selectedKey === key) {
      setSelectedKey(null);
    }
    setMessage(null);
  };

  const onDotKeyDown = key => e => {
    const moves = {
      ArrowLeft: [-MOVE_STEP, 0],
      ArrowRight: [MOVE_STEP, 0],
      ArrowUp: [0, -MOVE_STEP],
      ArrowDown: [0, MOVE_STEP],
    };
    const move = moves[e.key];
    if (!move) {
      return;
    }
    e.preventDefault();
    const dot = dots.find(d => d.key === key);
    if (dot) {
      updateDot(key, { x: clamp01(dot.x + move[0]), y: clamp01(dot.y + move[1]) });
    }
  };

  const onPickCloseUp = key => async e => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file || typeof onImageUpload !== 'function') {
      return;
    }
    setUploadingKey(key);
    setUploadFailedKey(null);
    try {
      const clean = await cleanPhotoForUpload(file, images.length + 1);
      const result = await onImageUpload(
        { id: `box-close-up_${Date.now()}`, file: clean },
        listingImageConfig
      );
      const imageId = imageIdOf(result?.data);
      if (!imageId) {
        throw new Error('no-image');
      }
      uploadedHere.current.add(imageId);
      updateDot(key, { imageId });
    } catch (err) {
      setUploadFailedKey(key);
    } finally {
      setUploadingKey(null);
    }
  };

  const dotProblems = dot => ({
    type: !BOX_FLAW_TYPES.includes(dot.type),
    photo: !dot.imageId || photoNumberOf(dot.imageId) == null,
  });
  const needOne = !noFlaws && dots.length === 0;
  const hasProblems = needOne || dots.some(d => Object.values(dotProblems(d)).some(Boolean));

  const handleSubmit = e => {
    e.preventDefault();
    if (hasProblems || uploadingKey) {
      setShowErrors(true);
      return;
    }
    const referenced = new Set(dots.map(d => d.imageId).filter(Boolean));
    const addedHere = images.some(img => uploadedHere.current.has(imageIdOf(img)));
    // The listing photos to save: unchanged, or with the close-ups a dot points at
    const finalImages = addedHere
      ? images.filter(img => {
          const id = imageIdOf(img);
          return !uploadedHere.current.has(id) || referenced.has(id);
        })
      : listingImages;
    const ids = finalImages.map(imageIdOf);
    const boxFlaws = noFlaws
      ? []
      : sortBoxFlaws(
          cleanBoxFlaws(
            dots.map(d => ({
              face: d.face,
              x: d.x,
              y: d.y,
              type: d.type,
              imageIndex: ids.indexOf(d.imageId) >= 0 ? ids.indexOf(d.imageId) : null,
              note: d.note,
            })),
            { maxDots, noteMax, imageCount: ids.length }
          )
        );
    onSubmit({
      ...(addedHere ? { images: finalImages } : {}),
      publicData: { boxFlaws, boxNoFlaws: noFlaws },
    });
  };

  const { updateListingError, publishListingError, showListingsError } = errors || {};
  const submitDisabled = disabled || !!uploadingKey;

  const drawingDots = ordered.map(dot => {
    const number = numberOf(dot.key);
    return {
      key: dot.key,
      face: dot.face,
      x: dot.x,
      y: dot.y,
      number,
      selected: dot.key === selectedKey,
      label: t('dotAriaEditor', { number, type: typeWord(dot.type), face: faceWord(dot.face) }),
      onClick: () => {
        setSelectedKey(dot.key);
        const card =
          typeof document !== 'undefined' && document.getElementById(`box-dot-${dot.key}`);
        if (card && card.scrollIntoView) {
          card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      },
      onKeyDown: onDotKeyDown(dot.key),
    };
  });

  return (
    <main className={classNames(css.stepPanel, className)}>
      <UpdatePageTitle panelHeading={t('title')} />
      <H3 as="h1">
        <FormattedMessage id="HeroDrop.firsts.boxMap.title" />
      </H3>
      {/* Boost trust (fix #28): "Trust level 3 of 6" once the listing is live */}
      {trustLevel}

      <form className={css.panelForm} onSubmit={handleSubmit} noValidate>
        <div className={css.group}>
          <p className={css.hint}>
            <FormattedMessage id="HeroDrop.firsts.boxMap.intro" />
          </p>
          <BoxDrawing
            dots={noFlaws ? [] : drawingDots}
            onBoxClick={addDot}
            disabled={noFlaws}
            drawingLabel={t('drawingLabel')}
          />
          <p className={css.hint}>
            <FormattedMessage id="HeroDrop.firsts.boxMap.keyboardHint" />
          </p>
          <div className={css.buttonRow}>
            {BOX_FACES.map(face => (
              <button
                key={face}
                type="button"
                className={css.smallButton}
                disabled={noFlaws || dots.length >= maxDots}
                onClick={() => addDot(face, 0.5, 0.5)}
              >
                <FormattedMessage id={`HeroDrop.firsts.boxMap.addOn.${face}`} />
              </button>
            ))}
          </div>
          {message ? (
            <p className={css.hint} role="status">
              {message}
            </p>
          ) : null}

          <div className={css.noFlawsRow}>
            <button
              type="button"
              className={classNames(css.toggleButton, { [css.toggleOn]: noFlaws })}
              aria-pressed={noFlaws}
              disabled={dots.length > 0}
              onClick={() => {
                setNoFlaws(on => !on);
                setShowErrors(false);
              }}
            >
              <FormattedMessage id="HeroDrop.firsts.boxMap.noFlaws" />
            </button>
            <span className={css.hint}>
              <FormattedMessage
                id={
                  dots.length > 0
                    ? 'HeroDrop.firsts.boxMap.noFlawsNeedsNoDots'
                    : noFlaws
                    ? 'HeroDrop.firsts.boxMap.noFlawsOn'
                    : 'HeroDrop.firsts.boxMap.noFlawsOff'
                }
              />
            </span>
          </div>
          {showErrors && needOne ? (
            <p className={css.error} role="alert">
              <FormattedMessage id="HeroDrop.firsts.boxMap.needOne" />
            </p>
          ) : null}
        </div>

        {!noFlaws && ordered.length > 0 ? (
          <ol className={css.dotList}>
            {ordered.map(dot => {
              const number = numberOf(dot.key);
              const problems = dotProblems(dot);
              const typeId = `box-dot-type-${dot.key}`;
              const noteId = `box-dot-note-${dot.key}`;
              const fileId = `box-dot-file-${dot.key}`;
              const photoGroupId = `box-dot-photos-${dot.key}`;
              return (
                <li
                  key={dot.key}
                  id={`box-dot-${dot.key}`}
                  className={classNames(css.group, css.dotCard, {
                    [css.dotCardSelected]: dot.key === selectedKey,
                  })}
                >
                  <div className={css.dotHead}>
                    <h2 className={css.groupTitle}>
                      <FormattedMessage
                        id="HeroDrop.firsts.boxMap.dotTitle"
                        values={{ number, face: t(`face.${dot.face}`) }}
                      />
                    </h2>
                    <button
                      type="button"
                      className={css.linkButton}
                      onClick={() => removeDot(dot.key)}
                    >
                      <FormattedMessage id="HeroDrop.firsts.boxMap.remove" values={{ number }} />
                    </button>
                  </div>

                  <label className={css.fieldLabel} htmlFor={typeId}>
                    <FormattedMessage id="HeroDrop.firsts.boxMap.typeLabel" />
                  </label>
                  <select
                    id={typeId}
                    className={css.select}
                    value={dot.type}
                    onChange={e => updateDot(dot.key, { type: e.target.value })}
                    aria-invalid={showErrors && problems.type ? 'true' : undefined}
                  >
                    <option value="" disabled>
                      {t('typePlaceholder')}
                    </option>
                    {BOX_FLAW_TYPES.map(type => (
                      <option key={type} value={type}>
                        {t(`type.${type}`)}
                      </option>
                    ))}
                  </select>
                  {showErrors && problems.type ? (
                    <p className={css.error} role="alert">
                      <FormattedMessage id="HeroDrop.firsts.boxMap.typeRequired" />
                    </p>
                  ) : null}

                  <p className={css.fieldLabel} id={photoGroupId}>
                    <FormattedMessage id="HeroDrop.firsts.boxMap.photoLabel" />
                  </p>
                  <div className={css.thumbRow} role="radiogroup" aria-labelledby={photoGroupId}>
                    {images.map((image, index) => {
                      const id = imageIdOf(image);
                      const inputId = `box-dot-photo-${dot.key}-${index}`;
                      const photoName = t('photoOption', { number: index + 1 });
                      return (
                        <label
                          key={id || index}
                          htmlFor={inputId}
                          className={classNames(css.thumb, {
                            [css.thumbPicked]: dot.imageId === id,
                          })}
                        >
                          <input
                            id={inputId}
                            className={css.thumbRadio}
                            type="radio"
                            name={`box-dot-photo-${dot.key}`}
                            checked={dot.imageId === id}
                            onChange={() => updateDot(dot.key, { imageId: id })}
                          />
                          <Thumb image={image} variantPrefix={variantPrefix} alt={photoName} />
                          <span className={css.thumbNumber} aria-hidden="true">
                            {index + 1}
                          </span>
                        </label>
                      );
                    })}
                    <span className={css.closeUp}>
                      <input
                        id={fileId}
                        className={css.fileInput}
                        type="file"
                        accept="image/*"
                        onChange={onPickCloseUp(dot.key)}
                      />
                      <label htmlFor={fileId} className={css.photoButton}>
                        <FormattedMessage id="HeroDrop.firsts.boxMap.addCloseUp" />
                      </label>
                    </span>
                  </div>
                  {uploadingKey === dot.key ? (
                    <p className={css.hint} role="status">
                      <FormattedMessage id="HeroDrop.firsts.boxMap.closeUpUploading" />
                    </p>
                  ) : null}
                  {uploadFailedKey === dot.key ? (
                    <p className={css.error} role="alert">
                      <FormattedMessage id="HeroDrop.firsts.boxMap.closeUpFailed" />
                    </p>
                  ) : null}
                  {showErrors && problems.photo ? (
                    <p className={css.error} role="alert">
                      <FormattedMessage id="HeroDrop.firsts.boxMap.photoRequired" />
                    </p>
                  ) : null}

                  <label className={css.fieldLabel} htmlFor={noteId}>
                    <FormattedMessage id="HeroDrop.firsts.boxMap.noteLabel" />
                  </label>
                  <input
                    id={noteId}
                    className={css.textInput}
                    type="text"
                    value={dot.note}
                    maxLength={noteMax}
                    placeholder={t('notePlaceholder')}
                    onChange={e => updateDot(dot.key, { note: e.target.value })}
                  />
                </li>
              );
            })}
          </ol>
        ) : null}

        {updateListingError ? (
          <p className={css.error} role="alert">
            <FormattedMessage id="HeroDrop.firsts.wizard.saveFailed" />
          </p>
        ) : null}
        {publishListingError || showListingsError ? (
          <p className={css.error} role="alert">
            <FormattedMessage id="HeroDrop.firsts.wizard.publishFailed" />
          </p>
        ) : null}

        <Button
          className={css.submitButton}
          type="submit"
          inProgress={updateInProgress}
          disabled={submitDisabled}
          ready={panelUpdated || ready}
        >
          {submitButtonText}
        </Button>
      </form>
    </main>
  );
};

export default EditListingBoxPanel;
