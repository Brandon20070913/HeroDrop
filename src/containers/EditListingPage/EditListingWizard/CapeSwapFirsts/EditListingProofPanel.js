import React, { useRef, useState } from 'react';
import classNames from 'classnames';

import configFirsts from '../../../../config/configFirsts';
import { FormattedMessage } from '../../../../util/reactIntl';
import { firstsFetch, useFirsts } from '../../../../util/capeswapFirsts';
import { cleanPhotoForUpload } from '../../../../util/capeswapPhotos';
import {
  STICKER_SHOWN,
  brandNamesOf,
  labelledImageOf,
  remapPhotoNumbers,
  withImageLabel,
} from '../../../../util/capeswapFirstsFields';
import { checkEditionInput, stickerBrandOf } from '../../../../util/capeswapProofCore';
import { listingImageApiId, listingImageIdString } from '../../EditListingPage.shared';

import { Button, H3, ResponsiveImage } from '../../../../components';

import { proofPartsOf } from './firstsTabs';
import ReceiptProofPart, { planReceipt, receiptValuesOf } from './ReceiptProofPart';
import FingerprintProofPart, { fingerprintValuesOf, planFingerprint } from './FingerprintProofPart';
import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap 20 Firsts, Batch 2: the "Proof" step of the sell form.
 *
 * - Sticker & Seal Check (5): for a brand on the sticker list (configFirsts.js), a close-up of
 *   the sticker or seal, or "My item has no sticker". The close-up is cleaned of location
 *   details like every listing photo, joins the listing photos and carries the label "sticker"
 *   (publicData.imageLabels). "My item has no sticker" saves publicData.noSticker.
 * - Edition Number Guard (6): the optional edition number and size, like 123 of 1,000, saved as
 *   publicData.editionNumber and editionSize. The number can't be larger than the size.
 * - Receipt on File (7): the optional original receipt (ReceiptProofPart.js), sent to the
 *   server for the team's review before the rest of the step is saved.
 * - Return Fingerprint (16): 2 private close-ups with their spot names
 *   (FingerprintProofPart.js), saved in privateData.fingerprint. Required from $100.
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
 * @param {Object} props panel props from EditListingWizardTab, with images, onImageUpload,
 *   listingImageConfig and listingFields
 * @returns {JSX.Element}
 */
const EditListingProofPanel = props => {
  const {
    className,
    listing,
    images = [],
    onImageUpload,
    listingImageConfig,
    listingFields,
    disabled,
    ready,
    onSubmit,
    submitButtonText,
    panelUpdated,
    updateInProgress,
    errors = {},
    updatePageTitle: UpdatePageTitle,
    intl,
    quickList = false,
    trustLevel = null,
  } = props;

  const firsts = useFirsts();
  const publicData = listing?.attributes?.publicData || {};
  // Quick list (fix #28): a new listing gets only the parts it can't be published without
  const parts = proofPartsOf(firsts, listing, listingFields, { requiredOnly: quickList });
  const stickerBrand = stickerBrandOf(
    brandNamesOf(publicData, listingFields),
    configFirsts.stickerBrands
  );

  // Sticker & Seal Check (5)
  const [noSticker, setNoSticker] = useState(() => publicData.noSticker === true);
  const [stickerPhotoId, setStickerPhotoId] = useState(
    () => labelledImageOf(listing, STICKER_SHOWN)?.id?.uuid || null
  );
  // Photos uploaded here and then changed for another: they are not saved
  const replacedIds = useRef(new Set());
  const [upload, setUpload] = useState('idle');
  const [showErrors, setShowErrors] = useState(false);

  // Edition Number Guard (6)
  const [editionNumber, setEditionNumber] = useState(() =>
    Number.isInteger(publicData.editionNumber) ? `${publicData.editionNumber}` : ''
  );
  const [editionSize, setEditionSize] = useState(() =>
    Number.isInteger(publicData.editionSize) ? `${publicData.editionSize}` : ''
  );
  const editionCheck = parts.includes('edition')
    ? checkEditionInput(editionNumber, editionSize, configFirsts.editionMaxSize)
    : { ok: true, edition: null };

  // Receipt on File (7)
  const [receipt, setReceipt] = useState(() => receiptValuesOf(listing));
  const [receiptBusy, setReceiptBusy] = useState(false);
  const [receiptSaving, setReceiptSaving] = useState(false);
  const [receiptServerError, setReceiptServerError] = useState(null);
  const receiptPlan = parts.includes('receipt')
    ? planReceipt(receipt, listing)
    : { action: 'none' };

  // Return Fingerprint (16)
  const [spots, setSpots] = useState(() => fingerprintValuesOf(listing));
  const [spotsBusy, setSpotsBusy] = useState(false);
  const fingerprintPlan = parts.includes('fingerprint')
    ? planFingerprint(spots, listing)
    : { ok: true, fingerprint: undefined };

  const stickerPhoto = images.find(img => imageIdOf(img) === stickerPhotoId) || null;
  const stickerMissing = parts.includes('sticker') && !noSticker && !stickerPhoto;
  const variantPrefix = listingImageConfig?.variantPrefix || 'listing-card';

  const onPickStickerPhoto = async e => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file || typeof onImageUpload !== 'function') {
      return;
    }
    setUpload('uploading');
    try {
      const clean = await cleanPhotoForUpload(file, images.length + 1);
      const result = await onImageUpload(
        { id: `sticker_${Date.now()}`, file: clean },
        listingImageConfig
      );
      const newId = imageIdOf(result?.data);
      if (!newId) {
        throw new Error('no-image');
      }
      if (stickerPhotoId) {
        replacedIds.current.add(stickerPhotoId);
      }
      replacedIds.current.delete(newId);
      setStickerPhotoId(newId);
      setUpload('idle');
    } catch (err) {
      setUpload('failed');
    }
  };

  const handleSubmit = async e => {
    e.preventDefault();
    const partsInvalid = receiptPlan.action === 'invalid' || !fingerprintPlan.ok || spotsBusy;
    if (
      stickerMissing ||
      !editionCheck.ok ||
      upload === 'uploading' ||
      receiptBusy ||
      partsInvalid
    ) {
      setShowErrors(true);
      return;
    }
    // Receipt on File (7): the receipt is saved by the server first; the rest waits for it
    if (receiptPlan.action === 'save' || receiptPlan.action === 'remove') {
      setReceiptSaving(true);
      setReceiptServerError(null);
      const body = receiptPlan.action === 'remove' ? { remove: true } : receiptPlan.body;
      const answer = await firstsFetch('/api/firsts/receipt', {
        listingId: listing?.id?.uuid,
        ...body,
      });
      setReceiptSaving(false);
      if (!answer.ok) {
        const known = ['photo', 'store', 'month', 'future'];
        setReceiptServerError(known.includes(answer.reason) ? answer.reason : 'failed');
        return;
      }
      setReceipt(current => ({
        ...current,
        newKey: null,
        hasSavedPhoto: receiptPlan.action === 'save',
        remove: false,
      }));
    }
    const savedIds = new Set((listing?.images || []).map(img => img?.id?.uuid).filter(Boolean));
    const showsSticker = parts.includes('sticker') && !noSticker && !!stickerPhotoId;
    // A close-up uploaded here is saved only while it is still the sticker photo
    const keepImage = img => {
      const id = imageIdOf(img);
      if (replacedIds.current.has(id)) {
        return false;
      }
      return id !== stickerPhotoId || savedIds.has(id) || showsSticker;
    };
    const finalImages = images.filter(keepImage);
    // Box Condition Map (1): a changed photo must not move the dots to other photos
    const remapped = remapPhotoNumbers(
      publicData,
      (listing?.images || []).map(img => img?.id?.uuid),
      finalImages.map(imageIdOf)
    );
    const stickerValues = parts.includes('sticker')
      ? {
          noSticker,
          imageLabels: withImageLabel(
            publicData,
            STICKER_SHOWN,
            showsSticker ? stickerPhotoId : null
          ),
        }
      : {};
    const editionValues = parts.includes('edition')
      ? {
          editionNumber: editionCheck.edition ? editionCheck.edition.number : null,
          editionSize: editionCheck.edition ? editionCheck.edition.size : null,
        }
      : {};
    // Return Fingerprint (16): saved only when it changed
    const savedFingerprint = listing?.attributes?.privateData?.fingerprint || null;
    const fingerprintChanged =
      fingerprintPlan.fingerprint !== undefined &&
      JSON.stringify(fingerprintPlan.fingerprint) !== JSON.stringify(savedFingerprint);
    const fingerprintValues = fingerprintChanged
      ? { privateData: { fingerprint: fingerprintPlan.fingerprint } }
      : {};
    onSubmit({
      images: finalImages,
      publicData: { ...stickerValues, ...editionValues, ...remapped },
      ...fingerprintValues,
    });
  };

  const { updateListingError, publishListingError, showListingsError } = errors || {};
  const submitDisabled =
    disabled || upload === 'uploading' || receiptBusy || receiptSaving || spotsBusy;
  const fingerprintError = showErrors && !fingerprintPlan.ok ? fingerprintPlan.error : null;
  const receiptError =
    receiptServerError ||
    (showErrors && receiptPlan.action === 'invalid' ? receiptPlan.error : null);
  const stickerInputId = 'proof-sticker-photo';
  const stickerErrorId = 'proof-sticker-error';
  const editionErrorId = 'proof-edition-error';
  const editionError = showErrors && !editionCheck.ok ? editionCheck.error : null;

  return (
    <main className={classNames(css.stepPanel, className)}>
      <UpdatePageTitle panelHeading={intl.formatMessage({ id: 'HeroDrop.firsts.proof.title' })} />
      <H3 as="h1">
        <FormattedMessage id="HeroDrop.firsts.proof.title" />
      </H3>
      {trustLevel}
      <p className={css.hint}>
        <FormattedMessage
          id={quickList ? 'HeroDrop.quickList.proofIntro' : 'HeroDrop.firsts.proof.intro'}
        />
      </p>

      <form className={css.panelForm} onSubmit={handleSubmit} noValidate>
        {parts.includes('sticker') ? (
          <fieldset
            className={css.group}
            aria-describedby={showErrors && stickerMissing ? stickerErrorId : undefined}
          >
            <legend className={css.groupTitle}>
              <FormattedMessage id="HeroDrop.firsts.sticker.formTitle" />
            </legend>
            <p className={css.hint}>
              <FormattedMessage
                id="HeroDrop.firsts.sticker.formHint"
                values={{ brand: stickerBrand?.name }}
              />
            </p>
            {!noSticker ? (
              <div className={css.photoRow}>
                {stickerPhoto ? (
                  <PhotoPreview
                    image={stickerPhoto}
                    variantPrefix={variantPrefix}
                    alt={intl.formatMessage({ id: 'HeroDrop.firsts.sticker.photoAlt' })}
                  />
                ) : null}
                <div>
                  <input
                    id={stickerInputId}
                    className={css.fileInput}
                    type="file"
                    accept="image/*"
                    onChange={onPickStickerPhoto}
                  />
                  <label htmlFor={stickerInputId} className={css.photoButton}>
                    <FormattedMessage
                      id={
                        stickerPhoto
                          ? 'HeroDrop.firsts.sticker.photoChange'
                          : 'HeroDrop.firsts.sticker.photoAdd'
                      }
                    />
                  </label>
                  {upload === 'uploading' ? (
                    <p className={css.hint} role="status">
                      <FormattedMessage id="HeroDrop.firsts.sticker.photoUploading" />
                    </p>
                  ) : null}
                  {upload === 'failed' ? (
                    <p className={css.error} role="alert">
                      <FormattedMessage id="HeroDrop.firsts.sticker.photoFailed" />
                    </p>
                  ) : null}
                </div>
              </div>
            ) : null}
            <label className={css.checkRow}>
              <input
                type="checkbox"
                checked={noSticker}
                onChange={e => setNoSticker(e.target.checked)}
              />
              <span>
                <FormattedMessage id="HeroDrop.firsts.sticker.noSticker" />
              </span>
            </label>
            {showErrors && stickerMissing ? (
              <p id={stickerErrorId} className={css.error} role="alert">
                <FormattedMessage id="HeroDrop.firsts.sticker.required" />
              </p>
            ) : null}
          </fieldset>
        ) : null}

        {parts.includes('edition') ? (
          <fieldset
            className={css.group}
            aria-describedby={editionError ? editionErrorId : undefined}
          >
            <legend className={css.groupTitle}>
              <FormattedMessage id="HeroDrop.firsts.edition.formTitle" />
            </legend>
            <p className={css.hint}>
              <FormattedMessage id="HeroDrop.firsts.edition.formHint" />
            </p>
            <div className={css.editionRow}>
              <label className={css.numberField}>
                <span className={css.fieldLabel}>
                  <FormattedMessage id="HeroDrop.firsts.edition.numberLabel" />
                </span>
                <input
                  className={css.numberInput}
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={editionNumber}
                  placeholder="123"
                  aria-invalid={editionError ? true : undefined}
                  onChange={e => setEditionNumber(e.target.value)}
                />
              </label>
              <span className={css.editionOf} aria-hidden="true">
                <FormattedMessage id="HeroDrop.firsts.edition.of" />
              </span>
              <label className={css.numberField}>
                <span className={css.fieldLabel}>
                  <FormattedMessage id="HeroDrop.firsts.edition.sizeLabel" />
                </span>
                <input
                  className={css.numberInput}
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={editionSize}
                  placeholder="1,000"
                  aria-invalid={editionError ? true : undefined}
                  onChange={e => setEditionSize(e.target.value)}
                />
              </label>
            </div>
            {editionError ? (
              <p id={editionErrorId} className={css.error} role="alert">
                <FormattedMessage id={`HeroDrop.firsts.edition.error.${editionError}`} />
              </p>
            ) : null}
          </fieldset>
        ) : null}

        {parts.includes('receipt') ? (
          <ReceiptProofPart
            listing={listing}
            values={receipt}
            onChange={values => {
              setReceipt(values);
              setReceiptServerError(null);
            }}
            onBusy={setReceiptBusy}
            error={receiptError}
          />
        ) : null}

        {parts.includes('fingerprint') ? (
          <FingerprintProofPart
            listing={listing}
            spots={spots}
            onChange={setSpots}
            onBusy={setSpotsBusy}
            error={fingerprintError}
          />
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
          inProgress={updateInProgress || receiptSaving}
          disabled={submitDisabled}
          ready={panelUpdated || ready}
        >
          {submitButtonText}
        </Button>
      </form>
    </main>
  );
};

export default EditListingProofPanel;
