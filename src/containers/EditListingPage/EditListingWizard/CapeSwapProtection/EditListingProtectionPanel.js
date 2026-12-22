import React, { useState } from 'react';
import classNames from 'classnames';
import { useDispatch, useSelector } from 'react-redux';

import configFirsts from '../../../../config/configFirsts';
import configProtection from '../../../../config/configProtectionSuite';
import configCapeSwapTrust from '../../../../config/configCapeSwapTrust';
import { useConfiguration } from '../../../../context/configurationContext';
import { FormattedMessage } from '../../../../util/reactIntl';
import { useAiFeatures } from '../../../../util/capeswapAi';
import { remapPhotoNumbers } from '../../../../util/capeswapFirstsFields';
import { cleanCertNumber } from '../../../../util/capeswapGradesCore';
import { checkEditionInput } from '../../../../util/capeswapProofCore';
import { protectionInputOf, useProtection } from '../../../../util/capeswapProtection';
import {
  MISSING_PARTS_KEY,
  NOT_NUMBERED_KEY,
  PHOTOS_KEY,
  cleanMissingParts,
  protectionNeedsOf,
  protectionPartsOf,
  protectionPhotoId,
} from '../../../../util/capeswapProtectionCore';

import { Button, H3 } from '../../../../components';
import PhotoProof from '../../../../components/CapeSwapPhotoProof/PhotoProof';
import { refreshOwnListing } from '../../EditListingPage.duck';

import ListingPhotoPick, { imageIdOf } from './ListingPhotoPick';
import css from './EditListingProtectionPanel.module.css';

/**
 * CapeSwap protection suite, Phase 1: the "Buyer protection" step of the sell form, the last one
 * before a listing goes live. It is there only for a listing that needs something:
 *
 * - a photo of the item next to a code handwritten on paper (the Photo proof card);
 * - a numbered statue's edition number, and a close-up of the number;
 * - for an opened 1/6 figure or LEGO set, "Complete" or "Missing parts", and one photo of
 *   everything laid out;
 * - a graded item's certificate number, and a close-up of the grading label.
 *
 * The rules are in src/util/capeswapProtectionCore.js, the amounts in
 * src/config/configProtectionSuite.js. The server checks the same rules after publishing
 * (server/api-util/capeswapProtection/listingGuard.js).
 */

const CONTENTS_ANSWERS = ['complete', 'missing'];
const numberText = value => (Number.isInteger(value) ? `${value}` : '');

/**
 * @component
 * @param {Object} props panel props from EditListingWizardTab, with images, onImageUpload and
 *   listingImageConfig
 * @returns {JSX.Element}
 */
const EditListingProtectionPanel = props => {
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
  } = props;
  const dispatch = useDispatch();
  const config = useConfiguration();
  const protection = useProtection();
  const aiFeatures = useAiFeatures();
  const currentUser = useSelector(state => state.user?.currentUser);

  const input = protectionInputOf(listing, currentUser);
  const publicData = input.publicData || {};
  const parts = protectionPartsOf(input, protection);
  const savedIds = input.imageIds;

  const [editionNumber, setEditionNumber] = useState(() => numberText(publicData.editionNumber));
  const [editionSize, setEditionSize] = useState(() => numberText(publicData.editionSize));
  const [notNumbered, setNotNumbered] = useState(() => publicData[NOT_NUMBERED_KEY] === true);
  const [contents, setContents] = useState(() =>
    CONTENTS_ANSWERS.includes(publicData.contents) ? publicData.contents : null
  );
  const [missingParts, setMissingParts] = useState(() =>
    cleanMissingParts(publicData[MISSING_PARTS_KEY])
  );
  const [certNumber, setCertNumber] = useState(() => publicData.certNumber || '');
  const [photos, setPhotos] = useState(() => ({
    edition: protectionPhotoId(publicData, savedIds, 'edition'),
    flatLay: protectionPhotoId(publicData, savedIds, 'flatLay'),
    certLabel: protectionPhotoId(publicData, savedIds, 'certLabel'),
  }));
  const [uploads, setUploads] = useState(0);
  const [showErrors, setShowErrors] = useState(false);

  const onBusy = busy => setUploads(n => Math.max(0, n + (busy ? 1 : -1)));
  const pickPhoto = slot => id => setPhotos(current => ({ ...current, [slot]: id }));

  const editionCheck =
    parts.edition && !notNumbered
      ? checkEditionInput(editionNumber, editionSize, configFirsts.editionMaxSize)
      : { ok: true, edition: null };
  const edition = editionCheck.ok ? editionCheck.edition : null;

  // The listing as this step would save it, only the parts it has
  const values = {
    ...(parts.edition
      ? {
          editionNumber: edition ? edition.number : null,
          editionSize: edition ? edition.size : null,
          [NOT_NUMBERED_KEY]: notNumbered && !edition ? true : null,
        }
      : {}),
    ...(parts.flatLay && contents
      ? {
          contents,
          [MISSING_PARTS_KEY]: contents === 'missing' ? cleanMissingParts(missingParts) : null,
        }
      : {}),
    ...(parts.cert ? { certNumber: cleanCertNumber(certNumber) } : {}),
    [PHOTOS_KEY]: {
      ...(publicData[PHOTOS_KEY] || {}),
      ...(parts.edition ? { edition: edition ? photos.edition : null } : {}),
      ...(parts.flatLay ? { flatLay: photos.flatLay } : {}),
      ...(parts.cert ? { certLabel: photos.certLabel } : {}),
    },
  };
  const imageIds = images.map(imageIdOf).filter(Boolean);
  const needs = protectionNeedsOf(
    { ...input, publicData: { ...publicData, ...values }, imageIds },
    protection
  );
  const open = needs.filter(need => need !== 'proof-waiting');
  const errorFor = need =>
    showErrors && open.includes(need)
      ? intl.formatMessage({ id: `HeroDrop.protection.need.${need}` })
      : null;

  const handleSubmit = e => {
    e.preventDefault();
    if (open.length > 0 || !editionCheck.ok || uploads > 0) {
      setShowErrors(true);
      return;
    }
    const remapped = remapPhotoNumbers(publicData, savedIds, images.map(imageIdOf));
    onSubmit({ images, publicData: { ...values, ...remapped } });
  };

  // The code photo was added to the listing by the Photo proof card: load the listing again, so
  // this step keeps the photo and sees the answer. Photos not saved yet stay in the form.
  const onProofDone = () => {
    if (listing?.id) {
      dispatch(refreshOwnListing(listing.id, config)).catch(() => null);
    }
  };

  const photoPick = (slot, name, error) => (
    <ListingPhotoPick
      id={`protection-${slot}`}
      label={intl.formatMessage({ id: `HeroDrop.protection.photo.${name}.label` })}
      hint={intl.formatMessage({ id: `HeroDrop.protection.photo.${name}.hint` })}
      images={images}
      value={photos[slot]}
      onChange={pickPhoto(slot)}
      onImageUpload={onImageUpload}
      listingImageConfig={listingImageConfig}
      onBusy={onBusy}
      error={error}
    />
  );

  const { updateListingError, publishListingError, showListingsError } = errors || {};
  const editionProblem = showErrors && !editionCheck.ok ? editionCheck.error : null;
  const proofPassed =
    !!input.metadata?.photoProof?.imageId && imageIds.includes(input.metadata.photoProof.imageId);

  return (
    <main className={classNames(css.panel, className)}>
      <UpdatePageTitle panelHeading={intl.formatMessage({ id: 'HeroDrop.protection.stepTitle' })} />
      <H3 as="h1">
        <FormattedMessage id="HeroDrop.protection.stepTitle" />
      </H3>
      <p className={css.intro}>
        <FormattedMessage id="HeroDrop.protection.stepIntro" />
      </p>

      {parts.proof ? (
        <div className={css.proof}>
          {proofPassed ? (
            <div className={css.group}>
              <p className={css.done}>
                <FormattedMessage id="HeroDrop.protection.proofDone" />
              </p>
            </div>
          ) : aiFeatures.photoProof ? (
            <PhotoProof listing={listing} onDone={onProofDone} />
          ) : null}
          {errorFor('proof') ? (
            <p className={css.error} role="alert">
              {errorFor('proof')}
            </p>
          ) : null}
        </div>
      ) : null}

      <form className={css.form} onSubmit={handleSubmit} noValidate>
        {parts.edition ? (
          <fieldset className={css.group}>
            <legend className={css.groupTitle}>
              <FormattedMessage id="HeroDrop.protection.edition.title" />
            </legend>
            <p className={css.hint}>
              <FormattedMessage id={`HeroDrop.protection.edition.hint.${parts.edition}`} />
            </p>
            {!notNumbered ? (
              <>
                <div className={css.editionRow}>
                  <label className={css.numberField}>
                    <span className={css.fieldLabel}>
                      <FormattedMessage id="HeroDrop.firsts.edition.numberLabel" />
                    </span>
                    <input
                      className={css.textInput}
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      value={editionNumber}
                      placeholder="142"
                      aria-invalid={editionProblem ? true : undefined}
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
                      className={css.textInput}
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      value={editionSize}
                      placeholder="500"
                      aria-invalid={editionProblem ? true : undefined}
                      onChange={e => setEditionSize(e.target.value)}
                    />
                  </label>
                </div>
                {editionProblem ? (
                  <p className={css.error} role="alert">
                    <FormattedMessage id={`HeroDrop.firsts.edition.error.${editionProblem}`} />
                  </p>
                ) : null}
              </>
            ) : null}
            {parts.edition === 'required' ? (
              <label className={css.checkRow}>
                <input
                  type="checkbox"
                  checked={notNumbered}
                  onChange={e => setNotNumbered(e.target.checked)}
                />
                <span>
                  <FormattedMessage id="HeroDrop.protection.edition.notNumbered" />
                </span>
              </label>
            ) : null}
            {errorFor('edition-number') && !editionProblem ? (
              <p className={css.error} role="alert">
                {errorFor('edition-number')}
              </p>
            ) : null}
            {!notNumbered && (parts.edition === 'required' || edition)
              ? photoPick('edition', 'edition', errorFor('edition-photo'))
              : null}
          </fieldset>
        ) : null}

        {parts.flatLay ? (
          <fieldset className={css.group}>
            <legend className={css.groupTitle}>
              <FormattedMessage id="HeroDrop.protection.parts.title" />
            </legend>
            <p className={css.hint}>
              <FormattedMessage id="HeroDrop.protection.parts.hint" />
            </p>
            <div className={css.choices}>
              {CONTENTS_ANSWERS.map(answer => (
                <label
                  key={answer}
                  className={classNames(css.choice, { [css.choiceOn]: contents === answer })}
                >
                  <input
                    className={css.hiddenInput}
                    type="radio"
                    name="protection-parts"
                    value={answer}
                    checked={contents === answer}
                    onChange={() => setContents(answer)}
                  />
                  <FormattedMessage id={`HeroDrop.protection.parts.${answer}`} />
                </label>
              ))}
            </div>
            {errorFor('parts-answer') ? (
              <p className={css.error} role="alert">
                {errorFor('parts-answer')}
              </p>
            ) : null}
            {contents === 'missing' ? (
              <label>
                <span className={css.fieldLabel}>
                  <FormattedMessage id="HeroDrop.protection.parts.missingLabel" />
                </span>
                <input
                  className={css.textInput}
                  type="text"
                  value={missingParts}
                  maxLength={configProtection.parts.missingMax}
                  placeholder={intl.formatMessage({
                    id: 'HeroDrop.protection.parts.missingPlaceholder',
                  })}
                  aria-invalid={errorFor('parts-note') ? true : undefined}
                  onChange={e => setMissingParts(e.target.value)}
                />
              </label>
            ) : null}
            {errorFor('parts-note') ? (
              <p className={css.error} role="alert">
                {errorFor('parts-note')}
              </p>
            ) : null}
            {photoPick('flatLay', 'flatLay', errorFor('flat-lay'))}
          </fieldset>
        ) : null}

        {parts.cert ? (
          <fieldset className={css.group}>
            <legend className={css.groupTitle}>
              <FormattedMessage id="HeroDrop.protection.cert.title" />
            </legend>
            <p className={css.hint}>
              <FormattedMessage id="HeroDrop.protection.cert.hint" />
            </p>
            <label>
              <span className={css.fieldLabel}>
                <FormattedMessage id="HeroDrop.protection.cert.numberLabel" />
              </span>
              <input
                className={css.textInput}
                type="text"
                autoComplete="off"
                value={certNumber}
                maxLength={configCapeSwapTrust.certNumberMaxLength}
                aria-invalid={errorFor('cert-number') ? true : undefined}
                onChange={e => setCertNumber(e.target.value)}
              />
            </label>
            {errorFor('cert-number') || errorFor('cert-company') ? (
              <p className={css.error} role="alert">
                {errorFor('cert-company') || errorFor('cert-number')}
              </p>
            ) : null}
            {photoPick('certLabel', 'certLabel', errorFor('cert-photo'))}
          </fieldset>
        ) : null}

        {needs.includes('proof-waiting') ? (
          <p className={css.hint} role="status">
            <FormattedMessage id="HeroDrop.protection.proofWaiting" />
          </p>
        ) : null}
        {showErrors && open.length > 0 ? (
          <p className={css.error} role="alert">
            <FormattedMessage id="HeroDrop.protection.notYet" values={{ count: open.length }} />
          </p>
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
          className={css.submit}
          type="submit"
          inProgress={updateInProgress}
          disabled={disabled || uploads > 0}
          ready={panelUpdated || ready}
        >
          {submitButtonText}
        </Button>
      </form>
    </main>
  );
};

export default EditListingProtectionPanel;
