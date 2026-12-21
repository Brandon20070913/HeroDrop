import React, { useState } from 'react';
import classNames from 'classnames';
import { Form as FinalForm } from 'react-final-form';

import { useConfiguration } from '../../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { propTypes } from '../../../util/types';
import { required } from '../../../util/validators';
import { useNew12 } from '../../../util/capeswapNew12';

import configCapeSwapTrust from '../../../config/configCapeSwapTrust';
import configSealedProtection from '../../../config/configSealedProtection';
import { videoLinkOf, claimNeedsVideo } from '../../../util/capeswapSealedCore';
import { claimsRefusalOf, CLAIM_FORM_REFUSALS } from '../../../util/capeswapSealed';
import {
  FieldRadioButton,
  FieldTextInput,
  Form,
  IconDisputeOrder,
  Modal,
  Button,
} from '../../../components';
import { RepairLink } from '../../../components/CapeSwapFirsts/RepairLink';
import DisputePhotos, {
  OriginalPhotosNotice,
} from '../../../components/CapeSwapNew12/DisputePhotos';

import PhotosByEmail from './PhotosByEmail';
import css from './DisputeModal.module.css';

// Trust rebuild 3-3: the claim form asks what went wrong. Only "Not as described" counts
// against the seller's Truth Teller badge.
const isClaimReasonOn = () => configCapeSwapTrust.switches?.claimReason === true;
// 6-3 "Fake or bootleg" is offered only while its switch (fakeClaimReason) is on.
// Sealed item protection: "Missing parts" and "Wrong item" too, on orders on the claims
// process, before "Something else".
const claimReasons = (claimsOrder = false) => {
  const base = (configCapeSwapTrust.claimReasons || []).filter(
    reason =>
      reason !== configCapeSwapTrust.fakeReason ||
      configCapeSwapTrust.switches?.fakeClaimReason === true
  );
  if (!claimsOrder) {
    return base;
  }
  return [
    ...base.filter(r => r !== 'other'),
    ...configSealedProtection.extraClaimReasons,
    ...base.filter(r => r === 'other'),
  ];
};

// Sealed item protection: on a factory sealed item, every reason but "It didn't arrive" needs
// the unboxing video link. Anti-swap round 2: so does any order of $150 or more (valueVideo).
const validateForm = ({ claimsOrder, sealedItem, valueVideo }) => values => {
  const errors = {};
  if (isClaimReasonOn() && !claimReasons(claimsOrder).includes(values?.disputeReasonType)) {
    errors.disputeReasonType = 'required';
  }
  if (claimsOrder && (sealedItem || valueVideo)) {
    const link = values?.claimVideoUrl;
    if (link && !videoLinkOf(link)) {
      errors.claimVideoUrl = 'link';
    } else if (!link && claimNeedsVideo(values?.disputeReasonType || null)) {
      errors.claimVideoUrl = 'required';
    }
  }
  return errors;
};

const ClaimReasonMaybe = ({ formId, intl, claimsOrder }) =>
  isClaimReasonOn() ? (
    <fieldset className={css.reasonGroup}>
      <legend className={css.reasonTitle}>
        <FormattedMessage id="HeroDrop.claimReason.title" />
      </legend>
      <p className={css.reasonHint}>
        <FormattedMessage id="HeroDrop.claimReason.hint" />
      </p>
      {claimReasons(claimsOrder).map(reason => (
        <FieldRadioButton
          key={reason}
          className={css.reasonOption}
          id={`${formId || 'dispute'}.reason.${reason}`}
          name="disputeReasonType"
          value={reason}
          label={intl.formatMessage({ id: `HeroDrop.claimReason.${reason}` })}
        />
      ))}
    </fieldset>
  ) : null;

// Sealed item protection: the unboxing video link, on a factory sealed item (anti-swap round
// 2: and on any order of $150 or more, with its own note)
const VideoLinkMaybe = ({ formId, intl, show, sealedItem, values, errors, touched }) => {
  if (!show) {
    return null;
  }
  const needs = claimNeedsVideo(values?.disputeReasonType || null);
  const error = errors?.claimVideoUrl;
  return (
    <div className={css.reasonGroup}>
      <p className={css.reasonHint}>
        <FormattedMessage
          id={sealedItem ? 'CapeSwapSealed.claim.sealedNote' : 'CapeSwapAntiSwap.claim.valueNote'}
        />
      </p>
      <FieldTextInput
        className={css.disputeMessage}
        type="url"
        id={formId ? `${formId}.claimVideoUrl` : 'claimVideoUrl'}
        name="claimVideoUrl"
        label={intl.formatMessage({
          id: needs ? 'CapeSwapSealed.claim.videoLabel' : 'CapeSwapSealed.claim.videoLabelOptional',
        })}
        placeholder="https://"
      />
      <p className={css.reasonHint}>
        <FormattedMessage id="CapeSwapSealed.video.hint" />
      </p>
      {error && touched?.claimVideoUrl ? (
        <p className={css.errorPlaceholder} role="alert">
          <FormattedMessage
            id={
              error === 'link'
                ? 'CapeSwapSealed.error.video-link'
                : 'CapeSwapSealed.claim.videoRequired'
            }
          />
        </p>
      ) : null}
    </div>
  );
};

const DisputeForm = props => (
  <FinalForm
    {...props}
    validate={validateForm({
      claimsOrder: props.claimsOrder,
      sealedItem: props.sealedItem,
      valueVideo: props.valueVideo,
    })}
    render={fieldRenderProps => {
      const {
        className,
        rootClassName,
        disabled,
        handleSubmit,
        intl,
        formId,
        invalid,
        disputeSubmitted,
        disputeError,
        disputeInProgress,
        claimsOrder,
        sealedItem,
        valueVideo,
        values,
        errors,
        touched,
      } = fieldRenderProps;

      const refusal = claimsOrder ? claimsRefusalOf(disputeError) : null;
      // Anti-swap round 2: an open item of $150 or more has its own "video needed" words
      const refusalKey =
        refusal === 'video-needed' && valueVideo && !sealedItem
          ? 'CapeSwapAntiSwap.claim.refused.video-needed'
          : `CapeSwapSealed.claim.refused.${refusal}`;
      const errorMessageMaybe = !disputeError ? null : CLAIM_FORM_REFUSALS.includes(refusal) ? (
        <FormattedMessage id={refusalKey} />
      ) : (
        <FormattedMessage id="DisputeModal.disputeSubmitFailed" />
      );

      const classes = classNames(rootClassName || css.formRoot, className);
      const submitInProgress = disputeInProgress;
      const submitDisabled = invalid || disabled || submitInProgress || disputeSubmitted;

      return (
        <Form className={classes} onSubmit={handleSubmit}>
          <ClaimReasonMaybe formId={formId} intl={intl} claimsOrder={claimsOrder} />
          <VideoLinkMaybe
            formId={formId}
            intl={intl}
            show={claimsOrder && (sealedItem || valueVideo)}
            sealedItem={sealedItem}
            values={values}
            errors={errors}
            touched={touched}
          />
          <FieldTextInput
            className={css.disputeMessage}
            type="textarea"
            id={formId ? `${formId}.disputeReason` : 'disputeReason'}
            name="disputeReason"
            label={intl.formatMessage({ id: 'DisputeModal.label' })}
            placeholder={intl.formatMessage({ id: 'DisputeModal.disputePlaceholder' })}
            validate={required(intl.formatMessage({ id: 'DisputeModal.disputeReasonRequired' }))}
          />
          <p className={css.errorPlaceholder}>{errorMessageMaybe}</p>
          <Button
            className={css.submitButton}
            type="submit"
            inProgress={disputeInProgress}
            disabled={submitDisabled}
            ready={disputeSubmitted}
          >
            {intl.formatMessage({ id: 'DisputeModal.submit' })}
          </Button>
        </Form>
      );
    }}
  />
);

// Show dispute form
const DisputeInfo = props => {
  const config = useConfiguration();
  const marketplaceName = config.marketplaceName;
  // CapeSwap new 12 (9): the form takes photos, so the email is only the other way to send them
  const photosOn = useNew12('disputePhotos');

  return (
    <>
      <p className={css.modalTitle}>
        <FormattedMessage id="DisputeModal.title" />
      </p>
      <p className={css.modalMessage}>
        <FormattedMessage id="DisputeModal.description" values={{ marketplaceName }} />
      </p>
      <p className={css.modalMessage}>
        <PhotosByEmail
          messageId={
            photosOn ? 'HeroDrop.new12.disputePhotos.orEmail' : 'HeroDrop.dispute.photosByEmail'
          }
          orderId={props.orderId}
        />
      </p>
      {/* CapeSwap Repair Desk (20): an extra option, it doesn't change the claim or refund */}
      <RepairLink withRefundNote />
      {/* Anti-swap round 2, gap 3: original photos only. TODO: Brandon + lawyer review */}
      {props.antiSwap ? <OriginalPhotosNotice /> : null}
      {/* Loaded only while the form is open: the page keeps it mounted while closed */}
      {photosOn && props.isOpen ? (
        <DisputePhotos
          transactionId={props.orderId}
          idPrefix="disputeModal"
          onCountChange={props.onPhotoCount}
          showOriginalNotice={false}
        />
      ) : null}
      <DisputeForm
        onSubmit={props.onDisputeOrder}
        disputeSubmitted={props.disputeSubmitted}
        disputeInProgress={props.disputeInProgress}
        disputeError={props.disputeError}
        intl={props.intl}
        claimsOrder={props.claimsOrder}
        sealedItem={props.sealedItem}
        valueVideo={props.valueVideo}
      />
    </>
  );
};

// Show info that dispute form has been sent already.
const DisputeSentInfo = props => (
  <>
    <p className={css.modalTitle}>
      <FormattedMessage id="DisputeModal.sentTitle" />
    </p>
    <p className={css.modalMessage}>
      <FormattedMessage id="DisputeModal.sentMessage" />
    </p>
    {props.photoCount > 0 ? (
      // CapeSwap new 12 (9): says the photos went with it
      <p className={css.modalMessage}>
        <FormattedMessage
          id="HeroDrop.new12.disputePhotos.sentWith"
          values={{ count: props.photoCount }}
        />
      </p>
    ) : null}
    <p className={css.modalMessage}>
      <FormattedMessage id="DisputeModal.sentNextStep" />
    </p>
  </>
);

/**
 * Dispute modal
 *
 * @component
 * @param {Object} props - The props
 * @param {string} [props.className] - Custom class that extends the default class for the root element
 * @param {string} [props.rootClassName] - Custom class that extends the default class for the root element
 * @param {string} props.id - The id
 * @param {boolean} props.isOpen - Whether the modal is open
 * @param {Function} props.onCloseModal - The on close modal function
 * @param {Function} props.onManageDisableScrolling - The on manage disable scrolling function
 * @param {Function} props.onDisputeOrder - The on dispute order function
 * @param {boolean} props.disputeSubmitted - Whether the dispute is submitted
 * @param {boolean} props.disputeInProgress - Whether the dispute is in progress
 * @param {propTypes.error} props.disputeError - The dispute error
 * @returns {JSX.Element} The DisputeModal component
 */
const DisputeModal = props => {
  const intl = useIntl();
  const {
    className,
    rootClassName,
    id,
    isOpen = false,
    onCloseModal,
    onManageDisableScrolling,
    onDisputeOrder,
    focusElementId,
    disputeSubmitted = false,
    disputeInProgress = false,
    disputeError,
    orderId,
    // CapeSwap sealed item protection
    claimsOrder = false,
    sealedItem = false,
    // Anti-swap round 2: an order of $150 or more needs the video; original photos only
    valueVideo = false,
    antiSwap = false,
  } = props;
  const classes = classNames(rootClassName || css.root, className);
  // How many photos the buyer added in the form (CapeSwap new 12, 9)
  const [photoCount, setPhotoCount] = useState(0);

  return (
    <Modal
      id={id}
      containerClassName={classes}
      contentClassName={css.modalContent}
      isOpen={isOpen}
      onClose={onCloseModal}
      onManageDisableScrolling={onManageDisableScrolling}
      focusElementId={focusElementId}
      usePortal
      closeButtonMessage={intl.formatMessage({ id: 'DisputeModal.close' })}
    >
      <IconDisputeOrder className={css.modalIcon} />
      {disputeSubmitted ? (
        <DisputeSentInfo photoCount={photoCount} />
      ) : (
        <DisputeInfo
          orderId={orderId}
          isOpen={isOpen}
          onPhotoCount={setPhotoCount}
          onDisputeOrder={onDisputeOrder}
          disputeSubmitted={disputeSubmitted}
          disputeInProgress={disputeInProgress}
          disputeError={disputeError}
          intl={intl}
          claimsOrder={claimsOrder}
          sealedItem={sealedItem}
          valueVideo={valueVideo}
          antiSwap={antiSwap}
        />
      )}
    </Modal>
  );
};

export default DisputeModal;
