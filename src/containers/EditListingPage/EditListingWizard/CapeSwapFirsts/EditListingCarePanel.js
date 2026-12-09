import React, { useRef, useState } from 'react';
import classNames from 'classnames';

import { FormattedMessage } from '../../../../util/reactIntl';
import { cleanPhotoForUpload } from '../../../../util/capeswapPhotos';
import {
  CARE_KEYS,
  LIGHTS_TESTED,
  labelledImageOf,
  remapPhotoNumbers,
  withImageLabel,
} from '../../../../util/capeswapFirstsFields';
import { listingImageApiId, listingImageIdString } from '../../EditListingPage.shared';

import { Button, H3, ResponsiveImage } from '../../../../components';

import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap Care Badges (4): the "Care" step of the sell form.
 *
 * Five answers, saved in the listing's public data. "Has lights or sound" asks for one photo
 * of the item lit up: it is cleaned of location details like every listing photo, joins the
 * listing photos, and carries the label "lights-tested" (publicData.imageLabels), which shows
 * the "Lights tested" badge.
 */

const imageIdOf = image => listingImageIdString(listingImageApiId(image));

const PhotoPreview = ({ image, variantPrefix, alt }) => {
  const variants = image?.attributes?.variants || {};
  const names = Object.keys(variants).filter(name => name.startsWith(variantPrefix));
  return (
    <div className={css.photoPreview}>
      {names.length > 0 ? (
        <ResponsiveImage
          rootClassName={css.photoPreviewImage}
          image={image}
          variants={names}
          alt={alt}
          sizes="160px"
        />
      ) : (
        <span className={css.photoPreviewEmpty} role="img" aria-label={alt} />
      )}
    </div>
  );
};

/**
 * @component
 * @param {Object} props panel props from EditListingWizardTab, with images, onImageUpload and
 *   listingImageConfig
 * @returns {JSX.Element}
 */
const EditListingCarePanel = props => {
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
  const [answers, setAnswers] = useState(() =>
    CARE_KEYS.reduce((all, key) => ({ ...all, [key]: publicData[key] === true }), {})
  );
  // The photo of the item lit up: the saved one, or one uploaded here
  const [lightsPhotoId, setLightsPhotoId] = useState(
    () => labelledImageOf(listing, LIGHTS_TESTED)?.id?.uuid || null
  );
  // Photos uploaded here and then changed for another: they are not saved
  const replacedIds = useRef(new Set());
  const [upload, setUpload] = useState('idle');
  const [showErrors, setShowErrors] = useState(false);
  const fileInputRef = useRef(null);

  const lightsPhoto = images.find(img => imageIdOf(img) === lightsPhotoId) || null;
  const photoMissing = answers.lightsUp && !lightsPhoto;
  const variantPrefix = listingImageConfig?.variantPrefix || 'listing-card';

  const toggle = key => e => {
    const checked = e.target.checked;
    setAnswers(current => ({ ...current, [key]: checked }));
  };

  const onPickPhoto = async e => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file || typeof onImageUpload !== 'function') {
      return;
    }
    setUpload('uploading');
    try {
      const clean = await cleanPhotoForUpload(file, images.length + 1);
      const result = await onImageUpload(
        { id: `lights-tested_${Date.now()}`, file: clean },
        listingImageConfig
      );
      const newId = imageIdOf(result?.data);
      if (!newId) {
        throw new Error('no-image');
      }
      if (lightsPhotoId) {
        replacedIds.current.add(lightsPhotoId);
      }
      replacedIds.current.delete(newId);
      setLightsPhotoId(newId);
      setUpload('idle');
    } catch (err) {
      setUpload('failed');
    }
  };

  const handleSubmit = e => {
    e.preventDefault();
    if (photoMissing || upload === 'uploading') {
      setShowErrors(true);
      return;
    }
    const keepLabel = answers.lightsUp && lightsPhotoId;
    const savedIds = new Set((listing?.images || []).map(img => img?.id?.uuid).filter(Boolean));
    // A lit-up photo uploaded here is saved only while "Has lights or sound" stays ticked
    const keepImage = img => {
      const id = imageIdOf(img);
      if (replacedIds.current.has(id)) {
        return false;
      }
      return id !== lightsPhotoId || savedIds.has(id) || answers.lightsUp;
    };
    const finalImages = images.filter(keepImage);
    // Box Condition Map (1): a changed lit-up photo must not move the dots to other photos
    const remapped = remapPhotoNumbers(
      publicData,
      (listing?.images || []).map(img => img?.id?.uuid),
      finalImages.map(imageIdOf)
    );
    onSubmit({
      images: finalImages,
      publicData: {
        ...answers,
        imageLabels: withImageLabel(publicData, LIGHTS_TESTED, keepLabel ? lightsPhotoId : null),
        ...remapped,
      },
    });
  };

  const { updateListingError, publishListingError, showListingsError } = errors || {};
  const submitDisabled = disabled || upload === 'uploading';
  const photoInputId = 'care-lights-photo';
  const photoErrorId = 'care-lights-photo-error';

  return (
    <main className={classNames(css.stepPanel, className)}>
      <UpdatePageTitle panelHeading={intl.formatMessage({ id: 'HeroDrop.firsts.care.title' })} />
      <H3 as="h1">
        <FormattedMessage id="HeroDrop.firsts.care.title" />
      </H3>
      {/* Boost trust (fix #28): "Trust level 3 of 6" once the listing is live */}
      {trustLevel}

      <form className={css.panelForm} onSubmit={handleSubmit} noValidate>
        <fieldset className={css.group}>
          <legend className={css.groupTitle}>
            <FormattedMessage id="HeroDrop.firsts.care.legend" />
          </legend>
          <p className={css.hint}>
            <FormattedMessage id="HeroDrop.firsts.care.intro" />
          </p>
          {CARE_KEYS.map(key => (
            <label key={key} className={css.checkRow}>
              <input type="checkbox" checked={answers[key]} onChange={toggle(key)} />
              <span>
                <FormattedMessage id={`HeroDrop.firsts.care.label.${key}`} />
              </span>
            </label>
          ))}
        </fieldset>

        {answers.lightsUp ? (
          <div className={css.group}>
            <h2 className={css.groupTitle}>
              <FormattedMessage id="HeroDrop.firsts.care.photoTitle" />
            </h2>
            <p className={css.hint}>
              <FormattedMessage id="HeroDrop.firsts.care.photoHint" />
            </p>
            <div className={css.photoRow}>
              {lightsPhoto ? (
                <PhotoPreview
                  image={lightsPhoto}
                  variantPrefix={variantPrefix}
                  alt={intl.formatMessage({ id: 'HeroDrop.firsts.care.photoAlt' })}
                />
              ) : null}
              <div>
                <input
                  ref={fileInputRef}
                  id={photoInputId}
                  className={css.fileInput}
                  type="file"
                  accept="image/*"
                  onChange={onPickPhoto}
                  aria-describedby={showErrors && photoMissing ? photoErrorId : undefined}
                />
                <label htmlFor={photoInputId} className={css.photoButton}>
                  <FormattedMessage
                    id={
                      lightsPhoto
                        ? 'HeroDrop.firsts.care.photoChange'
                        : 'HeroDrop.firsts.care.photoAdd'
                    }
                  />
                </label>
                {upload === 'uploading' ? (
                  <p className={css.hint} role="status">
                    <FormattedMessage id="HeroDrop.firsts.care.photoUploading" />
                  </p>
                ) : null}
                {upload === 'failed' ? (
                  <p className={css.error} role="alert">
                    <FormattedMessage id="HeroDrop.firsts.care.photoFailed" />
                  </p>
                ) : null}
              </div>
            </div>
            {showErrors && photoMissing ? (
              <p id={photoErrorId} className={css.error} role="alert">
                <FormattedMessage id="HeroDrop.firsts.care.photoRequired" />
              </p>
            ) : null}
          </div>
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

export default EditListingCarePanel;
